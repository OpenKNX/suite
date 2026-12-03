
import fs from 'node:fs';
import path from 'node:path';
import { N_ } from '../../../../shared/core/i18n.js';
import { zipPasswordBytes as coreZipPasswordBytes, PASSWORD_SCHEMES, readZipDirectory, isZipCrypto } from '../../../../shared/core/knxproj-container.js';
import { isSealed, openVault, seal, unseal, VaultError } from '../../../../shared/server/vault.js';
import { renameSync, writeFileDurable } from '../../fs-retry.js';
import { nodeCodec } from '../../knxproj/codec.js';
import { migrateBackupsDir, STATE_DIRS } from '../snapshots.js';
import { APP_RE, isId, PID_RE, StoreError } from './base.js';
import { late } from './ctx.js';
import { discardDeferred, flushDeferred } from './deferred.js';
import { dropDerived, dropMemory } from './derive.js';
import { clearIn, rawPath, readBytes, readJson, SECRET } from './io.js';
import { discardJournalState, recoverRaw } from './journal.js';

export function createAccess(ctx) {
  const backupsChecked = (ctx.backupsChecked ??= new Set());
  const rawSettled = (ctx.rawSettled ??= new Map());
  const { ROOT, factsChecked, infoCache, keys, rawCache, xmlFiles, xmlMeta } = ctx;
  const { busyCheck, closeCheckpoint, refreshSummary, resume, dropEdit } = late(ctx, 'busyCheck', 'closeCheckpoint', 'refreshSummary', 'resume', 'dropEdit');

  function dirOf(prj) {
    if (!isId(prj)) throw new StoreError(400, 'Ungültige Projektkennung.');
    const dir = path.join(ROOT, prj);
    if (!backupsChecked.has(dir) && fs.existsSync(dir) && migrateBackupsDir(dir)) backupsChecked.add(dir);
    return dir;
  }
  const isProjectDir = (dir) => !fs.existsSync(path.join(dir, 'project.json')) && fs.existsSync(path.join(dir, 'knxproj', 'import.json'));
  const indexFile = (prj) => path.join(dirOf(prj), 'catalog.json');
  const productFile = (prj, pid) => path.join(dirOf(prj), 'catalog', pid + '.knxprod');
  function stateFile(prj, dev) {
    if (!isId(dev)) throw new StoreError(400, 'Ungültige Gerätekennung.');
    return path.join(dirOf(prj), 'view', dev + '.json');
  }
  function checkPid(pid) {
    if (typeof pid !== 'string' || !PID_RE.test(pid)) throw new StoreError(400, 'Ungültige Produktkennung.');
    return pid;
  }
  function checkAppId(appId) {
    if (typeof appId !== 'string' || !APP_RE.test(appId)) throw new StoreError(400, 'Ungültige Applikationskennung.');
    return appId;
  }

  function exists(prj) {
    return isId(prj) && isProjectDir(dirOf(prj));
  }
  const isSealedDir = (dir) => fs.existsSync(path.join(dir, 'vault.json'));

  function lockState(prj) {
    resume(prj);
    return isSealedDir(dirOf(prj)) ? { encrypted: true, locked: !keys.has(prj) } : { encrypted: false, locked: false };
  }
  function lockedError() {
    return new StoreError(423, 'Das Projekt ist verschlüsselt und gesperrt – bitte mit dem Projektpasswort öffnen.', { code: 'locked' });
  }
  function boxOf(prj) {
    resume(prj);
    busyCheck(prj);
    return openBox(prj);
  }
  function openBox(prj) {
    const dir = dirOf(prj);
    let box;
    if (isSealedDir(dir)) {
      const k = keys.get(prj);
      if (!k) throw lockedError(prj);
      box = { dir, cipher: k.cipher };
    } else {
      box = { dir, cipher: null };
    }
    recoverRaw(box, rawSettled);
    return box;
  }
  const wrongPassword = () => new StoreError(400, 'Falsches Passwort.', { code: 'wrongPassword' });
  const passwordMismatch = () => new StoreError(409, N_('Das Passwort der Datei weicht vom Passwort des vorhandenen Projekts ab – das Überschreiben ist nicht möglich. Bitte als Kopie importieren.'), { code: 'passwordMismatch' });

  function zipMaterial(box, password) {
    const info = readJson(rawPath(box, 'import.json'), box);
    let scheme = PASSWORD_SCHEMES.includes(info?.passwordScheme) ? info.passwordScheme : 'ets6';
    if (scheme === 'ets5' && typeof info?.passwordCheck === 'string') {
      try {
        const enc = readZipDirectory(readBytes(box, rawPath(box, info.passwordCheck))).find((e) => !e.dir && (e.encrypted || e.method === 99));
        if (enc && !isZipCrypto(enc)) scheme = 'direct';
      } catch { }
    }
    return { password, scheme, zip: Buffer.from(coreZipPasswordBytes(password, scheme, nodeCodec)), plain: Buffer.from(coreZipPasswordBytes(password, 'ets5', nodeCodec)) };
  }

  function unlockProject(prj, { password } = {}) {
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    if (password !== undefined && password !== null && typeof password !== 'string') throw new StoreError(400, 'Ungültiges Passwort.');
    const dir = dirOf(prj);
    resume(prj);
    busyCheck(prj);
    if (!isSealedDir(dir)) return lockState(prj);
    if (!password) throw new StoreError(400, 'Das Projekt ist verschlüsselt – bitte das Projektpasswort angeben.', { code: 'passwordRequired' });
    let meta = null;
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'vault.json'), 'utf8')); } catch { }
    let cipher;
    try { cipher = openVault(meta, password); } catch (e) {
      if (e instanceof VaultError) throw new StoreError(409, 'Die Schlüsseldatei des Projekts (vault.json) ist nicht lesbar.', { code: 'vault' });
      throw e;
    }
    if (!cipher) throw wrongPassword();
    const box = { dir, cipher };
    recoverRaw(box, rawSettled);
    sealRemaining(prj, box);
    keys.set(prj, { cipher, ...zipMaterial(box, password) });
    ctx.openProjects?.add(prj);
    if (typeof readJson(path.join(dir, 'summary.json'))?.etsProjectId !== 'string') refreshSummary(prj);
    factsChecked.delete(prj);
    ctx.healZipNames?.(prj);
    return lockState(prj);
  }

  function lockProject(prj, { keepKey = false } = {}) {
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    busyCheck(prj);
    try { flushDeferred(dirOf(prj)); closeCheckpoint(prj); } catch (e) {
      if (e?.extra?.code !== 'journalIo') throw e;
      console.warn(`Projekt ${prj}: Zusammenschreiben beim Sperren fehlgeschlagen (${e.cause?.message ?? e.message}) – gesperrt, das Änderungsprotokoll bleibt erhalten.`);
      discardJournalState(dirOf(prj));
      discardDeferred(dirOf(prj));
      rawSettled.delete(dirOf(prj));
    }
    if (!keepKey) keys.delete(prj);
    factsChecked.delete(prj);
    for (const c of [rawCache, infoCache, xmlFiles, xmlMeta]) c.delete(prj);
    dropDerived(dirOf(prj));
    dropEdit(prj);
    dropMemory(prj, 'lock');
    return lockState(prj);
  }
  const zipPassword = (prj) => keys.get(prj)?.zip ?? null;

  const isStateRel = (rel) => STATE_DIRS.some((d) => rel === d || rel.startsWith(d + '/'));
  function filesIn(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => fs.statSync(path.join(dir, f)).isFile());
  }
  function sealFile(box, src, dst) {
    const buf = fs.readFileSync(src);
    if (isSealed(buf)) return false;
    const tmp = dst + '.seal-tmp';
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    writeFileDurable(tmp, seal(box.cipher, buf), { mode: SECRET });
    let same = false;
    try { same = unseal(box.cipher, fs.readFileSync(tmp)).equals(buf); } catch { same = false; }
    if (!same) {
      fs.rmSync(tmp, { force: true });
      throw new StoreError(500, 'Verschlüsseln fehlgeschlagen – die Datei bleibt unverändert.');
    }
    renameSync(tmp, dst);
    if (dst !== src) fs.rmSync(src);
    return true;
  }
  function sealTree(box, isClear) {
    for (const rel of filesIn(box.dir)) {
      if (isStateRel(rel)) continue;
      const file = path.join(box.dir, ...rel.split('/'));
      if (rel.endsWith('.seal-tmp')) { fs.rmSync(file, { force: true }); continue; }
      if (rel === 'knxproj/journal') continue;
      if (isClear(rel) || isSealedFile(file)) continue;
      const raw = /^knxproj\/project\/(.+)$/.exec(rel)?.[1];
      if (raw && /^[0-9a-f]{40}(\.(bak|tmp))?$/.test(raw)) continue;
      sealFile(box, file, raw ? rawPath(box, `project/${raw}`) : file);
    }
    const projDir = path.join(box.dir, 'knxproj', 'project');
    if (fs.existsSync(projDir)) {
      const dirs = fs.readdirSync(projDir, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(projDir, f)).isDirectory());
      for (const d of dirs.sort((a, b) => b.length - a.length)) { try { fs.rmdirSync(path.join(projDir, d)); } catch { } }
    }
  }
  function isSealedFile(file) {
    const fd = fs.openSync(file, 'r');
    try {
      const head = Buffer.alloc(8);
      return fs.readSync(fd, head, 0, 8, 0) === 8 && head.equals(Buffer.from('OKNXENC1', 'latin1'));
    } finally { fs.closeSync(fd); }
  }
  function sealRemaining(prj, box) {
    sealTree(box, (rel) => clearIn(box.dir, rel));
  }

  return { isProjectDir, boxOf, checkAppId, checkPid, dirOf, exists, filesIn, indexFile, isSealedDir, isStateRel, lockProject, lockState, lockedError, openBox, passwordMismatch, productFile, sealRemaining, stateFile, unlockProject, wrongPassword, zipMaterial, zipPassword };
}
