
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { N_ } from '../../../../shared/core/i18n.js';
import { COVER_MAX } from '../../../../shared/core/image-type.js';
import { zipPasswordBytes as coreZipPasswordBytes, PASSWORD_SCHEMES } from '../../../../shared/core/knxproj-container.js';
import { idsFromSeed, PROJECT_ID_SEED } from '../../../../shared/core/knxproj-share-write.js';
import { createVault, openVault, VaultError } from '../../../../shared/server/vault.js';
import { renameAsync, renameSync } from '../../fs-retry.js';
import { nodeCodec } from '../../knxproj/codec.js';
import { skipRel } from '../snapshots.js';
import { NAME_MAX, newId, now, productId, REKEY, StoreError, workDir, clearWork } from './base.js';
import { checkName } from './checks.js';
import { late } from './ctx.js';
import { discardDeferred } from './deferred.js';
import { retitleXmlBytes } from '../../knxproj/retitle.js';
import { deriveStructure, deviceModifiedOf, dropDerived, dropMemory, flushDerived, flushDerivedAsync, primeDevices, primeLinks, projectIdOfFiles, readXmlFiles } from './derive.js';
import { metaOfImport, projectOf } from './xml-read.js';
import { primeColorsCheckedAt } from './prepare.js';
import { commitPlan, coverType, PLAIN, rawPath, readBytes, readJson, safeRel, sealFor, SECRET, stripKnxprojName, writeAtomic, writeJson } from './io.js';

export function createImportCopy(ctx) {
  const { kdf, ROOT, cache, copying, factsChecked, infoCache, keys, rawCache, rekeying, reservedNames, snapshots, xmlFiles, xmlMeta } = ctx;
  const { acquireWork, adjustImportInfo, boxOf, busyHeavy, checkPid, dirOf, exists, exportBusy, filesIn, finishRekey, finishRestore, finishUpgrade, isStateRel, listProjects, lockState, lockedError, makeCheckpoint, openBox, passwordMismatch, plainFacts, pruneEmptyDirs, readProject, relOf, tick, writeSummary } = late(ctx, 'acquireWork', 'adjustImportInfo', 'boxOf', 'busyHeavy', 'checkPid', 'dirOf', 'exists', 'exportBusy', 'filesIn', 'finishRekey', 'finishRestore', 'finishUpgrade', 'isStateRel', 'listProjects', 'lockState', 'lockedError', 'makeCheckpoint', 'openBox', 'passwordMismatch', 'plainFacts', 'pruneEmptyDirs', 'readProject', 'relOf', 'tick', 'writeSummary');

  const plainOf = (pw) => (pw ? Buffer.from(coreZipPasswordBytes(pw, 'ets5', nodeCodec)) : null);
  async function replaceFromStage(prj, st) {
    busyHeavy(prj);
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    const dir = dirOf(prj);
    finishRekey(dir); finishRestore(dir); finishUpgrade(dir);
    const oldBox = openBox(prj);
    flushDerived(dir);
    if (readJson(path.join(dir, 'manage.json'))?.archived === true) throw new StoreError(409, N_('Ein Projekt im Archiv lässt sich nicht überschreiben – bitte zuerst aus dem Archiv holen.'), { code: 'archived' });
    exportBusy(prj);
    assertOverwriteAllowed(prj, !!st.box.cipher);
    if (oldBox.cipher && st.box.cipher.key !== oldBox.cipher.key && !Buffer.from(st.box.cipher.key).equals(Buffer.from(oldBox.cipher.key))) throw passwordMismatch();
    const toBox = { dir, cipher: st.box.cipher };
    let late = null;
    const lock = acquireWork(dir, REKEY);
    rekeying.add(prj);
    try {
      makeCheckpoint(prj, oldBox, 'importOverwrite', { prune: false, force: true });
      const root = workDir(dir, REKEY);
      clearWork(root);
      const sub = lock.nonce;
      fs.mkdirSync(path.join(root, sub, 'files'), { recursive: true });
      const fresh = path.join(root, sub, 'new');
      const moves = [];
      let committed = false;
      try {
        await renameAsync(st.dir, fresh);
        const newFiles = filesIn(fresh).filter((r) => r !== 'vault.json');
        const keep = new Set(newFiles);
        for (const rel of filesIn(dir)) if (!isStateRel(rel) && rel !== 'vault.json' && !keep.has(rel)) moves.push({ from: rel, to: null, stage: null });
        for (const rel of newFiles) moves.push({ from: null, to: rel, stage: `${sub}/new/${rel}` });
        if (!oldBox.cipher && toBox.cipher) {
          const targetOf = (rel) => {
            const raw = /^knxproj\/project\/(.+)$/.exec(rel)?.[1];
            return raw ? relOf(dir, rawPath(toBox, `project/${raw}`)) : rel;
          };
          let n = 0;
          const put = (bytes) => {
            const name = `${sub}/files/${n++}`;
            fs.writeFileSync(path.join(root, ...name.split('/')), bytes, { mode: SECRET });
            return name;
          };
          const transform = (rel, buf) => (rel.startsWith('knxproj/encrypted/') ? null
            : { path: targetOf(rel), plain: rel === 'knxproj/import.json' ? adjustImportInfo(buf, true) : buf });
          moves.push(...await snapshots.planRekey(prj, null, toBox.cipher, { put, transform, tick, newZip: st.pw ? Buffer.from(coreZipPasswordBytes(st.pw, 'ets6', nodeCodec)) : null, newPlain: plainOf(st.pw) }));
        }
        await commitPlan(root, { moves, vault: toBox.cipher ? { stage: `${sub}/new/vault.json` } : { remove: true } }, { tick, check: () => lock.check() });
        committed = true;
      } catch (e) {
        if (!committed && !lock.discard(root)) throw lock.lost();
        throw e;
      }
      try { finishRekey(dir); } catch (e) { late = e; }
    } finally {
      rekeying.delete(prj);
      lock.release();
    }
    if (!late) {
      try {
        pruneEmptyDirs(dir);
        fs.mkdirSync(path.join(dir, 'catalog'), { recursive: true });
      } catch (e) { late = e; }
    }
    for (const k of cache.keys()) if (k.startsWith(prj + '/')) cache.delete(k);
    for (const c of [rawCache, infoCache, xmlFiles, xmlMeta]) c.delete(prj);
    dropDerived(dir);
    discardDeferred(dir, 'facts');
    dropMemory(prj, 'overwrite');
    snapshots.forget(prj);
    factsChecked.delete(prj);
    if (toBox.cipher) keys.set(prj, { cipher: toBox.cipher, zip: st.zip, password: st.pw, plain: plainOf(st.pw) }); else keys.delete(prj);
    try { snapshots.prune(prj); } catch { }
    if (late) throw new StoreError(500, N_('Das Überschreiben wurde übernommen und wird beim nächsten Zugriff auf das Projekt abgeschlossen: {detail}'), { code: 'overwriteCommitted', committed: true }, { detail: String(late?.message ?? late) });
  }

  const STAGE_RE = /^import\.[A-Za-z0-9_-]+$/;
  const STAGE_MAX_AGE = 24 * 3600 * 1000;
  function removeStaleStages({ all = false, log } = {}) {
    let list = [];
    try { list = fs.readdirSync(ROOT); } catch { return; }
    for (const d of list) {
      if (!STAGE_RE.test(d)) continue;
      try {
        if (all || Date.now() - fs.statSync(path.join(ROOT, d)).mtimeMs > STAGE_MAX_AGE) {
          fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
          if (all) log?.(`Unfertiger Vorgang (Import, Kopie oder Löschen) beim Start entfernt: Zwischenordner ${d}`);
        }
      } catch { }
    }
  }
  function stageImport() {
    removeStaleStages();
    let name;
    do name = `import.${newId()}`; while (fs.existsSync(path.join(ROOT, name)));
    const dir = path.join(ROOT, name);
    fs.mkdirSync(path.join(dir, 'catalog'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'knxproj'), { recursive: true });
    let done = false;
    let box = { dir, cipher: null };
    let zip = null;
    let pw = null;
    let pwScheme = null;
    const takeAside = (name) => {
      const file = path.join(dir, 'cache', `aside-${name}`);
      try { return readBytes(box, file).toString('utf8'); } catch { return null; } finally { fs.rmSync(file, { force: true }); }
    };
    const primeFacts = (id, facts) => { if (facts?.length) { try { ctx.primeComFacts(id, (function* () { for (const j of facts) yield JSON.parse(j); })()); } catch { } } };
    const primeProduct = (id) => { try { ctx.primeProductFacts(id); } catch { } };
    async function commitStage(index, { log, replace, catalog: cat, links, primed, facts } = {}) {
      let id;
      if (replace) {
        if (!exists(replace)) throw new StoreError(404, 'Projekt nicht gefunden.');
        openBox(replace);
        id = replace;
      } else {
        do id = newId(); while (fs.existsSync(path.join(ROOT, id)));
      }
      writeJson(path.join(dir, 'catalog.json'), box.cipher ? index.map(stripKnxprojName) : index, { backup: false });
      const files = readXmlFiles(box);
      const structure = deriveStructure({ files, catalog: cat, box });
      if (links) primeLinks({ structure, links, box, files });
      if (primed?.length) {
        const byId = new Map(structure.devices.map((x) => [x.id, x]));
        primeDevices({ files, structure, box, items: (function* () { for (const x of primed) { const json = takeAside(`p-${x.id}`); if (json && byId.has(x.id)) yield { device: byId.get(x.id), value: JSON.parse(json), stamp: x.stamp }; } })() });
      }
      const factsJson = (facts ?? []).map((x) => takeAside(`f-${x.id}`)).filter(Boolean);
      for (const n of fs.existsSync(path.join(dir, 'cache')) ? fs.readdirSync(path.join(dir, 'cache')) : []) if (n.startsWith('aside-')) fs.rmSync(path.join(dir, 'cache', n), { force: true });
      const meta = metaOfImport(readJson(rawPath(box, 'import.json'), box));
      try { ctx.primeDeviceAppsAt({ dir, box, index, meta, files, structure }); } catch { }
      const stageStamp = (pid) => { try { const st = fs.statSync(path.join(dir, 'catalog', `${pid}.knxprod`)); return `${st.size}/${st.mtimeMs}`; } catch { return null; } };
      try { primeColorsCheckedAt({ files, box, devices: structure.devices, stampOf: stageStamp }); } catch { }
      writeSummary(dir, projectOf({ id, s: structure, meta, links: links ?? {}, projectId: projectIdOfFiles(files), modified: deviceModifiedOf(files) }), !!box.cipher);
      await flushDerivedAsync(dir, { tick });
      dropDerived(dir);
      if (replace) {
        await replaceFromStage(replace, { dir, box, zip, pw, scheme: pwScheme });
        done = true;
        const p = readProject(replace);
        primeFacts(replace, factsJson);
        primeProduct(replace);
        return p;
      }
      await renameAsync(dir, path.join(ROOT, id), log ? { log } : {});
      done = true;
      if (box.cipher) keys.set(id, { cipher: box.cipher, zip, password: pw, plain: plainOf(pw) });
      const p = readProject(id);
      primeFacts(id, factsJson);
      primeProduct(id);
      return p;
    }
    return {
      dir,
      rawDir: path.join(dir, 'knxproj'),
      newId,
      productId,
      productWriter() {
        const tmp = path.join(dir, 'catalog', `neu-${newId()}.knxprod.tmp`);
        const fd = fs.openSync(tmp, 'w');
        const hash = crypto.createHash('sha1');
        let size = 0;
        let open = true;
        return {
          write(buf) { hash.update(buf); size += buf.length; fs.writeSync(fd, buf); },
          end() {
            fs.closeSync(fd); open = false;
            const pid = hash.digest('hex').slice(0, 16);
            renameSync(tmp, path.join(dir, 'catalog', `${pid}.knxprod`));
            return { pid, size };
          },
          abort() { if (open) { try { fs.closeSync(fd); } catch { } open = false; } fs.rmSync(tmp, { force: true }); },
        };
      },
      productFile: (pid) => path.join(dir, 'catalog', checkPid(pid) + '.knxprod'),
      aside(name, text) {
        const file = path.join(dir, 'cache', `aside-${name}`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, sealFor(box, Buffer.from(text)), { mode: SECRET });
      },
      takeAside: (name) => takeAside(name),
      get encrypted() { return !!box.cipher; },
      encrypt(password, scheme, { like } = {}) {
        if (box.cipher) return;
        let v;
        if (like) {
          let meta = null;
          try { meta = JSON.parse(fs.readFileSync(path.join(dirOf(like), 'vault.json'), 'utf8')); } catch { }
          let cipher = null;
          try { cipher = openVault(meta, password); } catch (e) {
            if (e instanceof VaultError) throw new StoreError(409, 'Die Schlüsseldatei des Projekts (vault.json) ist nicht lesbar.', { code: 'vault' });
            throw e;
          }
          if (!cipher) throw passwordMismatch();
          v = { meta, cipher };
        } else v = createVault(password, { kdf });
        writeAtomic(path.join(dir, 'vault.json'), JSON.stringify(v.meta, null, 2), PLAIN, SECRET);
        box = { dir, cipher: v.cipher };
        pwScheme = PASSWORD_SCHEMES.includes(scheme) ? scheme : 'ets6';
        zip = Buffer.from(coreZipPasswordBytes(password, pwScheme, nodeCodec));
        pw = password;
      },
      writeRaw(rel, data) {
        if (!safeRel(rel)) return false;
        const file = rawPath(box, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, sealFor(box, data), { mode: SECRET });
        return true;
      },
      writeCover(data) {
        const ct = coverType(data);
        if (!ct || data.length > COVER_MAX) return false;
        writeAtomic(path.join(dir, `cover.${ct.ext}`), data);
        return true;
      },
      async commit(index, opts = {}) {
        if (done) throw new Error('stageImport: bereits abgeschlossen');
        return commitStage(index, opts);
      },
      abort() {
        if (done) return;
        done = true;
        try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
        catch (e) { console.warn(`Import: Zwischenordner ${name} nicht entfernt: ${e?.message ?? e}`); }
      },
    };
  }

  const COPY_SUFFIX_RE = /^(.*\S) \((\d+)\)$/;
  const ETS_NAME_MAX = 50;
  function copyName(name, taken, max = NAME_MAX) {
    const used = new Set(taken.map((n) => String(n).trim().toLowerCase()));
    const m = COPY_SUFFIX_RE.exec(name);
    const base = m && used.has(m[1].trim().toLowerCase()) ? m[1] : name;
    for (let n = 2; ; n++) {
      const suffix = ` (${n})`;
      const chars = Array.from(base);
      while (chars.join('').length + suffix.length > max) chars.pop();
      const cand = chars.join('').trimEnd() + suffix;
      if (!used.has(cand.toLowerCase())) return cand;
    }
  }
  function takenEtsIds() {
    const out = new Set();
    try { for (const x of listProjects()) if (typeof x.etsProjectId === 'string') out.add(x.etsProjectId.toUpperCase()); } catch { }
    return out;
  }
  function newEtsProjectId(original) {
    const taken = takenEtsIds();
    for (const id of [original.etsProjectId, original.imported?.projectId, idsFromSeed(`${PROJECT_ID_SEED}${original.id}`).projectId]) if (typeof id === 'string') taken.add(id.toUpperCase());
    let id;
    do id = `P-${crypto.randomInt(0x1000, 0x10000).toString(16).toUpperCase().padStart(4, '0')}`; while (taken.has(id));
    return id;
  }
  function findByEtsId(etsId) {
    const want = typeof etsId === 'string' ? etsId.trim().toUpperCase() : '';
    if (!want) return [];
    return listProjects().filter((x) => x.etsProjectId === want)
      .sort((a, b) => String(b.modified).localeCompare(String(a.modified)) || a.id.localeCompare(b.id))
      .map((x) => ({ id: x.id, name: x.name, etsProjectId: x.etsProjectId, modified: x.modified ?? '', archived: !!x.archived, encrypted: !!x.encrypted, locked: !!x.locked }));
  }
  const uniqueCopyName = (name) => copyName(String(name), [...listProjects().map((x) => x.name), ...reservedNames], ETS_NAME_MAX);
  function importPlan({ etsId, mode, target } = {}) {
    if (mode !== undefined && mode !== null && mode !== '' && mode !== 'copy' && mode !== 'overwrite') throw new StoreError(400, N_('Unbekannte Wahl beim Import (erlaubt: copy, overwrite).'));
    const matches = findByEtsId(etsId);
    if (!matches.length) {
      if (mode === 'overwrite') throw new StoreError(409, N_('Das zu überschreibende Projekt gibt es nicht mehr oder es hat nicht die Projekt-Id der Datei.'), { code: 'projectExists', matches: [] });
      return { kind: 'new', matches };
    }
    const exists409 = () => new StoreError(409, N_('Ein Projekt mit der Projekt-Id {id} existiert bereits: „{name}“.'),
      { code: 'projectExists', matches: matches.map((m) => ({ id: m.id, name: m.name })) }, { id: matches[0].etsProjectId, name: matches[0].name });
    if (mode === 'copy') return { kind: 'copy', matches };
    if (mode === 'overwrite') {
      const hit = matches.find((m) => m.id === target);
      if (!hit) throw exists409();
      if (hit.archived) throw new StoreError(409, N_('Ein Projekt im Archiv lässt sich nicht überschreiben – bitte zuerst aus dem Archiv holen.'), { code: 'archived' });
      if (hit.locked) throw lockedError(hit.id);
      return { kind: 'overwrite', target: hit.id, matches };
    }
    throw exists409();
  }
  function assertOverwriteAllowed(prj, fileEncrypted) {
    if (lockState(prj).encrypted && !fileEncrypted) {
      throw new StoreError(409, N_('Das vorhandene Projekt ist verschlüsselt, die Datei nicht – das Überschreiben würde seine Sicherungen entschlüsseln. Bitte als Kopie importieren oder zuerst das Passwort des Projekts entfernen.'), { code: 'encryptionDowngrade' });
    }
  }
  async function duplicateProject(prj, { name } = {}) {
    busyHeavy(prj);
    const p = readProject(prj);
    if (p.archived) throw new StoreError(409, N_('Ein Projekt im Archiv lässt sich nicht duplizieren – bitte zuerst aus dem Archiv holen.'), { code: 'archived' });
    const box = boxOf(prj);
    removeStaleStages();
    const clip = (s) => Array.from(s).slice(0, ETS_NAME_MAX).join('').trimEnd();
    const title = name === undefined || name === null
      ? copyName(p.name, [...listProjects().map((x) => x.name), ...reservedNames], ETS_NAME_MAX)
      : clip(checkName(name, true));
    let id;
    do id = newId(); while (fs.existsSync(dirOf(id)));
    let stageName;
    do stageName = `import.${newId()}`; while (fs.existsSync(path.join(ROOT, stageName)));
    const stage = path.join(ROOT, stageName);
    const at = now();
    const reserved = title.trim().toLowerCase();
    copying.add(prj);
    reservedNames.add(reserved);
    try {
      const walkCopy = (rel) => {
        for (const d of fs.readdirSync(path.join(dirOf(prj), ...(rel ? rel.split('/') : [])), { withFileTypes: true })) {
          const r = rel ? `${rel}/${d.name}` : d.name;
          if (r === 'manage.json' || r === 'view' || r.startsWith('view/')) continue;
          if ((skipRel(r) && r !== 'vault.json') || /\.bak\.json$/.test(r)) continue;
          const to = path.join(stage, ...r.split('/'));
          if (d.isDirectory()) { fs.mkdirSync(to, { recursive: true }); walkCopy(r); } else if (d.isFile()) fs.copyFileSync(path.join(dirOf(prj), ...r.split('/')), to);
        }
      };
      fs.mkdirSync(stage, { recursive: true });
      walkCopy('');
      fs.mkdirSync(path.join(stage, 'catalog'), { recursive: true });
      const newEts = newEtsProjectId(p);
      const sbox = { dir: stage, cipher: box.cipher };
      const guid = crypto.randomUUID();
      const fromId = projectIdOfFiles(readXmlFiles(box)) ?? p.imported?.projectId;
      for (const nm of ['project.xml', ...Array.from({ length: 32 }, (_, i) => `${i}.xml`)]) {
        const file = rawPath(sbox, `project/${nm}`);
        if (!fs.existsSync(file)) continue;
        writeAtomic(file, retitleXmlBytes(readBytes(sbox, file), { from: fromId, to: newEts, name: title, guid, at }), sbox, SECRET);
      }
      const next = { ...p, id, name: title, modified: at, etsProjectId: newEts, ...(p.imported && { imported: { ...p.imported, projectId: newEts } }) };
      delete next.archived;
      writeSummary(stage, next, !!box.cipher);
      await renameAsync(stage, dirOf(id));
    } catch (e) {
      try { fs.rmSync(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { }
      throw e;
    } finally {
      copying.delete(prj);
      reservedNames.delete(reserved);
    }
    factsChecked.add(id);
    return listProjects().find((x) => x.id === id) ?? plainFacts({ ...p, id, name: title, modified: at });
  }

  return { assertOverwriteAllowed, duplicateProject, findByEtsId, importPlan, newEtsProjectId, removeStaleStages, stageImport, uniqueCopyName };
}
