
import fs from 'node:fs';
import path from 'node:path';
import { N_ } from '../../../../shared/core/i18n.js';
import { createVault, isSealed, openVault, seal, unseal, VaultError } from '../../../../shared/server/vault.js';
import { zipPasswordBytes as coreZipPasswordBytes } from '../../../../shared/core/knxproj-container.js';
import { renameSync } from '../../fs-retry.js';
import { nodeCodec } from '../../knxproj/codec.js';
import { REKEY, RESTORE, StoreError, UPGRADE, workDir, clearWork } from './base.js';
import { late } from './ctx.js';
import { discardDeferred, flushDeferred } from './deferred.js';
import { dropMemory } from './derive.js';
import { clearIn, commitPlan, isEntry, rawPath, readJson, safeRel, SECRET, stripKnxprojName, tamperedError } from './io.js';
import { journalFile, recoverRaw, settleJournal } from './journal.js';

export function createPassword(ctx) {
  const rawSettled = (ctx.rawSettled ??= new Map());
  const { kdf, cache, copying, exporting, infoCache, keys, rawCache, rekeying, restoring, snapshots, upgradeRun, upgrading, xmlFiles, xmlMeta } = ctx;
  const { dirOf, exists, filesIn, isSealedDir, isStateRel, lockState, makeCheckpoint, refreshSummary, sealRemaining, wrongPassword, zipMaterial } = late(ctx, 'dirOf', 'exists', 'filesIn', 'isSealedDir', 'isStateRel', 'lockState', 'makeCheckpoint', 'refreshSummary', 'sealRemaining', 'wrongPassword', 'zipMaterial');

  const relOf = (dir, file) => path.relative(dir, file).split(path.sep).join('/');
  const absOf = (dir, rel) => path.join(dir, ...rel.split('/'));

  function finishPlan(dir, name) {
    const root = workDir(dir, name);
    if (!fs.existsSync(root)) return false;
    let plan = null;
    try { plan = JSON.parse(fs.readFileSync(path.join(root, 'COMMIT'), 'utf8')); } catch { }
    if (!plan || !Array.isArray(plan.moves)) { clearWork(root); return false; }
    const fix = (rel) => (typeof rel === 'string' && rel.startsWith('archive/') && !fs.existsSync(path.join(dir, 'archive')) ? `backups/${rel.slice(8)}` : rel);
    for (const m0 of plan.moves) {
      const m = { ...m0, from: fix(m0.from), to: fix(m0.to) };
      if (m.stage) {
        const s = path.join(root, ...m.stage.split('/'));
        if (fs.existsSync(s)) {
          fs.mkdirSync(path.dirname(absOf(dir, m.to)), { recursive: true });
          renameSync(s, absOf(dir, m.to));
        }
      }
      if (m.from && m.from !== m.to) fs.rmSync(absOf(dir, m.from), { force: true });
    }
    const v = plan.vault;
    if (v?.stage) {
      const s = path.join(root, ...v.stage.split('/'));
      if (fs.existsSync(s)) renameSync(s, path.join(dir, 'vault.json'));
    } else if (v?.remove) {
      fs.rmSync(path.join(dir, 'vault.json'), { force: true });
    }
    clearWork(root);
    return true;
  }
  const finishRekey = (dir) => finishPlan(dir, REKEY);
  const finishRestore = (dir) => finishPlan(dir, RESTORE);
  const finishUpgrade = (dir) => finishPlan(dir, UPGRADE);

  function adjustImportInfo(buf, next) {
    let info;
    try { info = JSON.parse(buf.toString('utf8')); } catch { return buf; }
    if (!info || typeof info !== 'object') return buf;
    delete info.passwordCheck;
    if (!next) { info.encrypted = false; delete info.passwordScheme; }
    return Buffer.from(JSON.stringify(info, null, 2), 'utf8');
  }
  const resume = (prj) => { if (!rekeying.has(prj) && !restoring.has(prj) && !upgrading.has(prj)) { const dir = dirOf(prj); finishRekey(dir); finishRestore(dir); finishUpgrade(dir); } };
  const busyCheck = (prj) => {
    if (rekeying.has(prj)) throw new StoreError(409, 'Das Passwort des Projekts wird gerade geändert – bitte warten.', { code: 'rekeyBusy' });
    if (restoring.has(prj)) throw new StoreError(409, 'Das Projekt wird gerade zurückgesetzt – bitte warten.', { code: 'restoreBusy' });
    if (upgrading.has(prj) && upgradeRun.prj !== prj) throw new StoreError(409, N_('Das Schema des Projekts wird gerade angehoben – bitte warten.'), { code: 'upgradeBusy' });
  };
  const busyHeavy = (prj, { flush = true } = {}) => {
    busyCheck(prj);
    if (copying.has(prj)) throw new StoreError(409, N_('Das Projekt wird gerade dupliziert – bitte warten.'), { code: 'duplicateBusy' });
    if (flush) flushDeferred(dirOf(prj));
  };
  const exportBusy = (prj) => {
    if ((exporting.get(prj) ?? 0) > 0) throw new StoreError(409, N_('Das Projekt wird gerade exportiert – bitte warten, bis der Export fertig ist.'), { code: 'exportBusy' });
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  async function setPassword(prj, args = {}, opts = {}) {
    busyHeavy(prj, { flush: false });
    exportBusy(prj);
    rekeying.add(prj);
    let r;
    try { r = await rekeyProject(prj, args, opts); } finally { rekeying.delete(prj); }
    refreshSummary(prj);
    return r;
  }
  async function rekeyProject(prj, { password, newPassword } = {}, { progress = () => {}, signal } = {}) {
    const aborted = () => {
      if (signal?.aborted) throw new StoreError(409, 'Abgebrochen – das Passwort wurde nicht geändert.', { code: 'cancelled' });
    };
    progress({ step: 'check' });
    await tick();
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    for (const v of [password, newPassword]) if (v !== undefined && v !== null && typeof v !== 'string') throw new StoreError(400, 'Ungültiges Passwort.');
    const next = newPassword || null;
    const dir = dirOf(prj);
    finishRekey(dir);
    if (!restoring.has(prj) && !upgrading.has(prj)) { finishRestore(dir); finishUpgrade(dir); }
    const sealed = isSealedDir(dir);
    const oldBox = { dir, cipher: null };
    if (sealed) {
      if (!password) throw new StoreError(400, 'Das Projekt ist verschlüsselt – bitte das Projektpasswort angeben.', { code: 'passwordRequired' });
      let meta = null;
      try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'vault.json'), 'utf8')); } catch { }
      try { oldBox.cipher = openVault(meta, password); } catch (e) {
        if (e instanceof VaultError) throw new StoreError(409, 'Die Schlüsseldatei des Projekts (vault.json) ist nicht lesbar.', { code: 'vault' });
        throw e;
      }
      if (!oldBox.cipher) throw wrongPassword();
      recoverRaw(oldBox, rawSettled);
      sealRemaining(prj, oldBox);
    } else {
      if (!next) throw new StoreError(409, 'Das Projekt hat kein Passwort.', { code: 'notEncrypted' });
      recoverRaw(oldBox, rawSettled);
    }
    makeCheckpoint(prj, oldBox, 'password', { prune: false });
    const vault = next ? createVault(next, { kdf }) : null;
    const toBox = { dir, cipher: vault?.cipher ?? null };

    const info = readJson(rawPath(oldBox, 'import.json'), oldBox);
    const renamed = new Map();
    for (const m of info?.manifest ?? []) {
      if (m?.in === 'project' && m.of && safeRel(m.name)) renamed.set(relOf(dir, rawPath(oldBox, `project/${m.name}`)), relOf(dir, rawPath(toBox, `project/${m.name}`)));
    }
    settleJournal(oldBox, rawSettled);
    if (fs.existsSync(journalFile(oldBox))) throw new StoreError(409, N_('Das Änderungsprotokoll des Projekts lässt sich nicht zusammenschreiben – das Passwort wird nicht geändert.'), { code: 'journalBusy' });
    flushDeferred(dir);
    const files = filesIn(dir).filter((r) => !isStateRel(r) && r !== 'knxproj/journal');
    const snapWork = snapshots.rekeyWork(prj);
    const targetOf = (rel) => {
      let to = renamed.get(rel) ?? rel;
      if (!oldBox.cipher && next && to === rel) {
        const raw = /^knxproj\/project\/(.+)$/.exec(rel)?.[1];
        if (raw) to = relOf(dir, rawPath(toBox, `project/${raw}`));
      }
      return to;
    };

    const root = workDir(dir, REKEY);
    fs.mkdirSync(path.join(root, 'files'), { recursive: true });
    const moves = [];
    let n = 0;
    const stage = (from, to, data) => {
      const name = `files/${n++}`;
      const f = path.join(root, ...name.split('/'));
      fs.writeFileSync(f, toBox.cipher ? seal(toBox.cipher, data) : data, { mode: SECRET });
      let ok = false;
      try { const back = fs.readFileSync(f); ok = (toBox.cipher ? unseal(toBox.cipher, back) : back).equals(data); } catch { ok = false; }
      if (!ok) throw new StoreError(500, 'Umschlüsseln fehlgeschlagen – das Projekt bleibt unverändert.');
      moves.push({ from, to, stage: name });
    };
    const put = (bytes) => {
      const name = `files/${n++}`;
      fs.writeFileSync(path.join(root, ...name.split('/')), bytes, { mode: SECRET });
      return name;
    };
    try {
      const total = files.length + snapWork;
      progress({ step: 'files', done: 0, total });
      let done = 0;
      for (const rel of files) {
        aborted();
        progress({ step: 'files', done: done++ });
        if (done % 4 === 0) await tick();
        if (rel === 'vault.json') continue;
        if (rel.endsWith('.seal-tmp') || rel.startsWith('knxproj/encrypted/')) { moves.push({ from: rel, to: null, stage: null }); continue; }
        if (rel === 'summary.json') { if (!next) moves.push({ from: rel, to: null, stage: null }); continue; }
        let buf = fs.readFileSync(absOf(dir, rel));
        if (rel === 'catalog.json' && next && !oldBox.cipher) {
          try {
            const idx = JSON.parse(buf.toString('utf8'));
            if (Array.isArray(idx) && idx.every(isEntry)) {
              fs.writeFileSync(path.join(root, 'catalog.clear'), JSON.stringify(idx.map(stripKnxprojName), null, 2));
              moves.push({ from: rel, to: rel, stage: 'catalog.clear' });
              continue;
            }
          } catch { }
        }
        if (clearIn(dir, rel)) continue;
        const derived = rel.startsWith('cache/');
        if (isSealed(buf)) {
          if (!oldBox.cipher) { if (derived) { moves.push({ from: rel, to: null, stage: null }); continue; } throw tamperedError(); }
          try { buf = unseal(oldBox.cipher, buf); } catch (e) {
            if (!(e instanceof VaultError)) throw e;
            if (derived) { moves.push({ from: rel, to: null, stage: null }); continue; }
            throw tamperedError();
          }
        }
        const to = targetOf(rel);
        if (rel === 'knxproj/import.json') buf = adjustImportInfo(buf, next);
        stage(rel, to, buf);
      }
      if (next && !oldBox.cipher) moves.push({ from: 'summary.json', to: null, stage: null });
      const transform = (rel, buf) => {
        if (rel.startsWith('knxproj/encrypted/')) return null;
        const to = targetOf(rel);
        return { path: to, plain: rel === 'knxproj/import.json' ? adjustImportInfo(buf, next) : buf };
      };
      const pwBytes = (pw, scheme) => (pw ? Buffer.from(coreZipPasswordBytes(pw, scheme, nodeCodec)) : null);
      const oldZip = oldBox.cipher ? pwBytes(password, 'ets6') : null;
      const oldPlain = oldBox.cipher ? pwBytes(password, 'ets5') : null;
      const newZip = pwBytes(next, 'ets6');
      const newPlain = pwBytes(next, 'ets5');
      moves.push(...await snapshots.planRekey(prj, oldBox.cipher, toBox.cipher, { put, transform, oldZip, newZip, oldPlain, newPlain, progress: (x) => progress({ step: 'files', done: files.length + x.done }), aborted, tick }));
      aborted();
      progress({ step: 'files', done: total, total });
      progress({ step: 'finish', cancellable: false });
      await tick();
      if (vault) fs.writeFileSync(path.join(root, 'vault.new'), JSON.stringify(vault.meta, null, 2), { mode: SECRET });
      await commitPlan(root, { moves, vault: vault ? { stage: 'vault.new' } : { remove: true } }, { tick });
    } catch (e) {
      clearWork(root);
      throw e;
    }
    let lateError = null;
    try { finishRekey(dir); } catch (e) { lateError = e; }
    for (const k of cache.keys()) if (k.startsWith(prj + '/')) cache.delete(k);
    for (const c of [rawCache, infoCache, xmlFiles, xmlMeta]) c.delete(prj);
    discardDeferred(dir);
    dropMemory(prj, 'password');
    snapshots.forget(prj);
    if (vault) {
      try { keys.set(prj, { cipher: vault.cipher, ...zipMaterial(toBox, next) }); } catch (e) { if (!lateError) throw e; keys.delete(prj); }
    } else keys.delete(prj);
    if (lateError) throw new StoreError(500, N_('Die Passwortänderung wurde übernommen und wird beim nächsten Zugriff auf das Projekt abgeschlossen: {detail}'), { code: 'rekeyCommitted', committed: true }, { detail: String(lateError?.message ?? lateError) });
    return lockState(prj);
  }

  return { adjustImportInfo, busyCheck, busyHeavy, exportBusy, finishRekey, finishRestore, finishUpgrade, relOf, resume, setPassword, tick };
}
