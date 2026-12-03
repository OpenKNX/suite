
import fs from 'node:fs';
import path from 'node:path';
import { emptyBuildings } from '../../../../shared/core/buildings.js';
import { DEFAULT_CHARSET } from '../../../../shared/core/charset.js';
import { emptyTrades, walkFunctions } from '../../../../shared/core/functions.js';
import { emptyGroupAddresses } from '../../../../shared/core/group-addresses.js';
import { N_ } from '../../../../shared/core/i18n.js';
import { countsOfRow, isProjectType, PROJECT_TYPE_DEFAULT } from '../../../../shared/core/project-info.js';
import { checkTagList, namespaceOfSchema } from '../../../../shared/core/project-tags.js';
import { moveAccomplishedTodo } from '../../../../shared/core/todo-edit.js';
import { ETS6_SCHEMA, etsCaps, SCHEMA_CHAIN } from '../../../../shared/core/schema-caps.js';
import { defaultTopology } from '../../../../shared/core/topology.js';
import { BACKBONE_SECURITY, backboneSecurityOf, isMulticastAddress } from '../../../../shared/core/backbone-security.js';
import { LATENCY_IDS, LATENCY_NEW_MS, SYNC_FRACTION_DEFAULT, latencyChoiceOfProject, latencySettingsOfChoice } from '../../../../shared/core/backbone-latency.js';
import { IP_MULTICAST_DEFAULT } from '../../../../shared/core/ip-config.js';
import { BUS_ACCESS_MIN_SCHEMA, busAccessSchemaOk, tunnelBusAccess } from '../../../../shared/core/bus-access.js';
import { isId, newId, now, StoreError } from './base.js';
import { checkDescription, checkName, checkProjectEnd, checkProjectName, checkProjectNumber, checkProjectStart, checkStatus, checkTodoAfterId, checkTodoDescription, checkTodoObjectPath, checkTodoStatus, checkXmlCharset, PROJECT_SCHEMA, resetMediumConfig } from './checks.js';
import { late } from './ctx.js';
import { discardDeferred } from './deferred.js';
import { discardJournalState, journalConflictFiles } from './journal.js';
import { dropDerived, dropMemory } from './derive.js';
import { damageOf, isDamage } from './xml-doc.js';
import { RETRY_CODES, renameSync, writeFileDurable } from '../../fs-retry.js';
import { rawPath, readBytes, readJson, writeAtomic, writeJson } from './io.js';
import { isMissing, unreadableError } from '../read-safe.js';
import { scaffoldXmlProject } from './new-xml.js';

export function createLifecycle(ctx) {
  const { ROOT, cache, exporting, factsChecked, xmlEnds, keys, masterSource, openProjects, snapshots, xmlFiles, xmlMeta } = ctx;
  const { channelsOfDevice, deviceModels, isProjectDir, boxOf, busyHeavy, checkPid, coverRemoved, coverTag, dirOf, exists, filesIn, getCover, indexFile, listFacts, lockState, plainFacts, productFile, publicIndex, readProject, saveProject, topUpSummary, withCertificates, writeSummary, zipPassword, applyBackboneSecurity, renewBackboneKey, requireSchemaFeature, ipCapable } = late(ctx, 'channelsOfDevice', 'deviceModels', 'isProjectDir', 'boxOf', 'busyHeavy', 'checkPid', 'coverRemoved', 'coverTag', 'dirOf', 'exists', 'filesIn', 'getCover', 'indexFile', 'listFacts', 'lockState', 'plainFacts', 'productFile', 'publicIndex', 'readProject', 'saveProject', 'topUpSummary', 'withCertificates', 'writeSummary', 'zipPassword', 'applyBackboneSecurity', 'renewBackboneKey', 'requireSchemaFeature', 'ipCapable');

  function rawNewestMs(dir) {
    let newest = fs.statSync(path.join(dir, 'knxproj', 'import.json')).mtimeMs;
    let names = [];
    try { names = fs.readdirSync(path.join(dir, 'knxproj', 'project')); } catch { }
    for (const n of names) {
      if (!/^(project|\d+)\.xml$/.test(n)) continue;
      try { newest = Math.max(newest, fs.statSync(path.join(dir, 'knxproj', 'project', n)).mtimeMs); } catch { }
    }
    return newest;
  }
  function xmlEndsBad(dir) {
    const base = path.join(dir, 'knxproj', 'project');
    let names = [];
    try { names = fs.readdirSync(base); } catch { return []; }
    const accepted = xmlEnds.get(dir);
    const bad = [];
    for (const n of names) {
      if (!/^(project|\d+)\.xml$/.test(n)) continue;
      let fd;
      try {
        fd = fs.openSync(path.join(base, n), 'r');
        const st = fs.fstatSync(fd);
        const key = `${n}/${st.size}/${st.mtimeMs}/${st.ctimeMs}`;
        if (accepted?.has(key)) continue;
        const buf = Buffer.alloc(Math.min(st.size, 64));
        fs.readSync(fd, buf, 0, buf.length, st.size - buf.length);
        if (!/<\/KNX>[\s\0]*$/.test(buf.toString('latin1')) && !/<\/KNX>[\s\0]*$/.test(buf.toString('utf16le'))) bad.push(key);
      } catch { } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { } }
    }
    return bad;
  }
  function listProjects() {
    const out = [];
    for (const d of fs.readdirSync(ROOT)) {
      if (!isId(d)) continue;
      const dir = path.join(ROOT, d);
      if (!isProjectDir(dir)) continue;
      const upgradeLocked = !!ctx.upgradeLockError?.(d);
      if (upgradeLocked || ctx.foreignWork?.(d)) {
        try {
          const s = readJson(path.join(dir, 'summary.json')) ?? {};
          const sealed = fs.existsSync(path.join(dir, 'vault.json'));
          const cv = coverTag(d, dir);
          const base = !sealed && typeof s.name === 'string' && typeof s.devices === 'number' ? plainFacts({ ...s, id: d }) : listFacts({ ...s, id: d, name: typeof s.name === 'string' ? s.name : d });
          out.push({ ...base, ...(sealed ? { encrypted: true, locked: !keys.has(d) } : {}), ...(cv ? { cover: true, coverTag: cv } : {}), ...(upgradeLocked ? { upgrading: true } : {}) });
        } catch { }
        continue;
      }
      try {
        const st = lockState(d);
        const flags = st.encrypted ? { encrypted: true, locked: st.locked } : {};
        const tag = coverTag(d, dir);
        const cover = tag ? { cover: true, coverTag: tag } : {};
        if (st.encrypted && st.locked) {
          const s = readJson(path.join(dir, 'summary.json')) ?? {};
          const row = listFacts({ ...s, id: d, name: typeof s.name === 'string' ? s.name : d });
          if (typeof s.etsProjectId !== 'string' || !s.etsProjectId) delete row.etsProjectId;
          out.push({ ...row, ...flags, ...cover });
          continue;
        }
        let badEnds = [];
        if (!st.encrypted) {
          let projectXmlSize = -1;
          try { projectXmlSize = fs.statSync(path.join(dir, 'knxproj', 'project', 'project.xml')).size; } catch { }
          if (projectXmlSize <= 0 || damageOf({ dir, cipher: null })) {
            const s = readJson(path.join(dir, 'summary.json')) ?? {};
            const imp = readJson(path.join(dir, 'knxproj', 'import.json')) ?? {};
            const name = [s.name, imp.info?.Name, imp.info?.name].find((x) => typeof x === 'string' && x) ?? d;
            out.push({ ...listFacts({ ...s, id: d, name }), ...flags, ...cover, damaged: true });
            continue;
          }
          let stale = true;
          try { stale = rawNewestMs(dir) > fs.statSync(path.join(dir, 'summary.json')).mtimeMs; } catch { }
          const s = stale ? null : readJson(path.join(dir, 'summary.json'));
          if (s && typeof s.name === 'string' && typeof s.description === 'string' && typeof s.devices === 'number' && typeof s.etsProjectId === 'string' && s.etsProjectId && countsOfRow(s) && !(badEnds = xmlEndsBad(dir)).length) {
            out.push({ ...plainFacts({ ...s, id: d }), ...flags, ...cover });
            continue;
          }
        }
        let full = null;
        try {
          full = readProject(d);
          if (badEnds.length) xmlEnds.set(dir, new Set([...(xmlEnds.get(dir) ?? []), ...badEnds]));
        } catch (e) {
          if (isDamage(e)) {
            const s = readJson(path.join(dir, 'summary.json')) ?? {};
            const imp = st.encrypted ? {} : readJson(path.join(dir, 'knxproj', 'import.json')) ?? {};
            const name = [s.name, imp.info?.Name, imp.info?.name].find((x) => typeof x === 'string' && x) ?? d;
            out.push({ ...listFacts({ ...s, id: d, name }), ...flags, ...cover, damaged: true });
            continue;
          }
          if (!st.encrypted) throw e;
        }
        if (!full) {
          const s = readJson(path.join(dir, 'summary.json')) ?? {};
          out.push({ ...listFacts({ ...s, id: d, name: typeof s.name === 'string' ? s.name : d }), ...flags, ...cover });
          continue;
        }
        if (!st.encrypted) { try { writeSummary(dir, { ...full, id: d }, false); factsChecked.add(d); } catch { } }
        out.push({ ...plainFacts(full), ...flags, ...cover });
      } catch { }
    }
    for (const row of out) { const f = journalConflictFiles(path.join(ROOT, row.id)); if (f.length) row.journalConflict = f[f.length - 1]; }
    return out.sort((a, b) => String(a.created ?? a.projectStart ?? '').localeCompare(String(b.created ?? b.projectStart ?? '')) || a.id.localeCompare(b.id));
  }

  function createProject({ name, description = '', charset } = {}, { etsSchema = ETS6_SCHEMA, t } = {}) {
    const p = { id: '', schema: PROJECT_SCHEMA, etsSchema: SCHEMA_CHAIN.includes(etsSchema) ? etsSchema : ETS6_SCHEMA, name: checkProjectName(name, true), description: checkDescription(description) ?? '', charset: checkXmlCharset(charset) ?? DEFAULT_CHARSET, created: now(), modified: '', topology: defaultTopology(), buildings: emptyBuildings(), trades: emptyTrades(), todos: [], tags: [], groupAddresses: emptyGroupAddresses(), devices: [] };
    p.namespace = namespaceOfSchema(p.etsSchema);
    p.projectStart = p.created;
    p.status = 'Editing';
    if (etsCaps(p.etsSchema).routingLatency) { p.routingLatency = LATENCY_NEW_MS; p.syncLatencyFraction = SYNC_FRACTION_DEFAULT; }
    do p.id = newId(); while (fs.existsSync(dirOf(p.id)));
    const dir = dirOf(p.id);
    fs.mkdirSync(path.join(dir, 'catalog'), { recursive: true });
    return createXmlProject(p, dir, t);
  }
  function createXmlProject(p, dir, t) {
    const scaffold = scaffoldXmlProject(p, { t });
    const box = { dir, cipher: null };
    for (const f of scaffold.files) {
      const file = rawPath(box, `project/${f.name}`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeFileDurable(file, Buffer.from(f.text, 'utf8'));
    }
    let cachedMaster = null;
    try { cachedMaster = masterSource?.cached?.(p.etsSchema) ?? null; } catch (e) { if (!(e instanceof StoreError)) throw e; }
    if (cachedMaster) writeMasterFile(box, cachedMaster.data);
    writeJson(indexFile(p.id), [], { backup: false });
    writeJson(rawPath(box, 'import.json'), scaffold.importInfo, { backup: false });
    openProjects.add(p.id); ctx.writtenProjects?.add(p.id);
    const full = readProject(p.id);
    writeSummary(dir, full, false);
    factsChecked.add(p.id);
    return full;
  }
  function writeMasterFile(box, data) {
    const file = rawPath(box, 'outer/knx_master.xml');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomic(file, Buffer.from(data), box);
  }
  async function ensureMaster(prj) {
    const p = readProject(prj);
    const box = boxOf(prj);
    if (fs.existsSync(rawPath(box, 'outer/knx_master.xml'))) return true;
    if (!readJson(rawPath(box, 'import.json'), box)) return false;
    let r;
    try { r = await masterSource.official(p.etsSchema); } catch { return false; }
    if (!r?.master?.data) return false;
    let box2;
    try { readProject(prj); box2 = boxOf(prj); } catch (e) { if (e instanceof StoreError) return false; throw e; }
    if (!fs.existsSync(box2.dir)) return false;
    if (fs.existsSync(rawPath(box2, 'outer/knx_master.xml'))) return true;
    writeMasterFile(box2, r.master.data);
    return true;
  }
  function titleChannels(prj, p) {
    let models = null;
    const infos = new Map();
    walkFunctions(p.buildings, (f) => {
      for (const c of f.channels ?? []) {
        if (c.title) continue;
        if (!infos.has(c.device)) {
          let l = null;
          try { models ??= deviceModels(prj, p); l = channelsOfDevice(prj, p.devices.find((x) => x.id === c.device), models); } catch { }
          infos.set(c.device, l);
        }
        const t = infos.get(c.device)?.find((x) => x.channel === c.channel)?.title;
        if (t) c.title = t;
      }
    });
  }
  function getProject(prj) {
    const p = withCertificates(prj, readProject(prj));
    titleChannels(prj, p);
    if (!factsChecked.has(prj)) {
      try { topUpSummary(prj, p, !!lockState(prj).encrypted); } catch { }
    }
    return p;
  }

  function exportPaths(prj) {
    readProject(prj);
    const box = boxOf(prj);
    const readRaw = (rel) => {
      try { return readBytes(box, rawPath(box, rel)); } catch (e) {
        if (e instanceof StoreError) throw e;
        if (isMissing(e)) return null;
        throw unreadableError('rawUnreadable', N_('Eine Rohdatei des Projekts ist gerade nicht lesbar – es wurde nichts exportiert. Bitte später erneut versuchen.'));
      }
    };
    return {
      rawDir: path.join(dirOf(prj), 'knxproj'), encrypted: !!box.cipher, zipPassword: zipPassword(prj), zipPlain: keys.get(prj)?.plain ?? null, zipPasswordText: keys.get(prj)?.password ?? null, readRaw,
      listRaw: (sub) => filesIn(path.join(dirOf(prj), 'knxproj', sub)).filter((f) => !f.endsWith('.tmp')),
      cover: () => getCover(prj), coverRemoved: () => coverRemoved(dirOf(prj)),
      productFile: (pid) => productFile(prj, checkPid(pid)), pidOfApp: (appId, pid) => pidOfApp(prj, appId, pid),
    };
  }

  function pidOfApp(prj, appId, pid = null) {
    if (!appId) return null;
    const has = (e) => (e.apps ?? []).some((a) => a.id === appId);
    const idx = publicIndex(prj);
    return (idx.find((e) => e.id === pid && has(e)) ?? idx.find(has))?.id ?? null;
  }

  function updateProject(prj, { name, description, charset, projectNumber, contractNumber, projectType, status, projectStart, projectEnd, archived, tags, backboneSecurity, ipMulticast, networkLatency, backboneBusAccess } = {}) {
    const p = readProject(prj);
    const n = (name !== p.name ? checkProjectName : checkName)(name, false);
    const d = checkDescription(description);
    const cs = checkXmlCharset(charset);
    const pn = checkProjectNumber(projectNumber);
    const cn = checkProjectNumber(contractNumber);
    if (projectType !== undefined && projectType !== '' && projectType !== null && !isProjectType(projectType)) throw new StoreError(400, 'Ungültiger Projekttyp.');
    if (projectType && p.etsSchema !== undefined && !etsCaps(p.etsSchema).projectType && projectType !== (p.projectType || PROJECT_TYPE_DEFAULT)) {
      throw new StoreError(409, N_('Der Projekt-Typ gibt es nur in ETS6-Projekten. Projekt auf ETS6 anheben, um ihn zu setzen.'), { code: 'projectTypeSchema' });
    }
    const st = checkStatus(status);
    const ps = checkProjectStart(projectStart);
    const pe = checkProjectEnd(projectEnd);
    let tg;
    if (tags !== undefined) {
      const c = checkTagList(tags, Array.isArray(p.tags) ? p.tags.length : 0);
      if (c.error) throw new StoreError(400, c.error, { code: 'invalidTags' }, c.params);
      tg = c.tags;
      if (tg.length && p.etsSchema !== undefined && !etsCaps(p.etsSchema).tags) {
        throw new StoreError(409, N_('Projekt-Tags gibt es nur in ETS6-Projekten. Projekt auf ETS6 anheben, um sie zu setzen.'), { code: 'tagsSchema' });
      }
    }
    if (n !== undefined) p.name = n;
    if (d !== undefined) p.description = d;
    if (cs !== undefined) p.charset = cs;
    if (pn !== undefined) p.projectNumber = pn;
    if (cn !== undefined) p.contractNumber = cn;
    if (projectType !== undefined) p.projectType = projectType || '';
    if (st !== undefined) p.status = st;
    if (ps !== undefined) p.projectStart = ps;
    if (pe !== undefined) p.projectEnd = pe;
    if (tg !== undefined) p.tags = tg;
    const backbone = updateBackbone(prj, p, { backboneSecurity, ipMulticast, networkLatency, backboneBusAccess });
    if (archived !== undefined) {
      if (typeof archived !== 'boolean') throw new StoreError(400, 'Ungültiger Archiv-Zustand.');
      if (archived) p.archived = true; else delete p.archived;
    }
    const onlyArchive = archived !== undefined && !backbone && [n, d, cs, pn, cn, projectType, st, ps, pe, tags].every((v) => v === undefined);
    const saved = saveProject(p, { touch: !onlyArchive });
    if (archived === true) ctx.historyClear?.(prj, 'archive');
    if (d !== undefined) return { ...saved, description: readProject(prj).description };
    return saved;
  }

  function tunnelInput(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    for (const k of ['ip', 'serial', 'mac', 'name']) if (typeof v[k] !== 'string') return false;
    if (v.port !== undefined && !Number.isInteger(v.port)) return false;
    return tunnelBusAccess({ ip: v.ip, port: v.port ?? 3671, serial: v.serial, mac: v.mac, name: v.name }) ?? false;
  }
  function updateBackbone(prj, p, { backboneSecurity, ipMulticast, networkLatency, backboneBusAccess }) {
    if (backboneSecurity === undefined && ipMulticast === undefined && networkLatency === undefined && backboneBusAccess === undefined) return false;
    if (networkLatency !== undefined && !LATENCY_IDS.includes(networkLatency)) throw new StoreError(400, N_('Ungültiger Wert für die Netzwerklatenz des Backbones.'));
    if (backboneSecurity !== undefined && !BACKBONE_SECURITY.includes(backboneSecurity)) throw new StoreError(400, N_('Ungültiger Wert für die Sicherheit des Backbones.'));
    if (ipMulticast !== undefined && !isMulticastAddress(ipMulticast)) {
      throw new StoreError(400, N_('Ungültige Multicast-Adresse – erlaubt sind IPv4-Multicast-Adressen von 224.0.0.0 bis 239.255.255.255.'), { code: 'invalidMulticast' });
    }
    const wanted = backboneBusAccess === undefined || backboneBusAccess === null ? backboneBusAccess : tunnelInput(backboneBusAccess);
    if (wanted === false) {
      throw new StoreError(400, N_('Ungültige Verbindung für den Backbone – erlaubt ist nur ein KNXnet/IP-Tunnel mit IP-Adresse.'), { code: 'invalidBusAccess' });
    }
    if (backboneBusAccess !== undefined && p.etsSchema !== undefined && p.etsSchema !== null && !busAccessSchemaOk(p.etsSchema)) {
      throw new StoreError(409, N_('Die feste Verbindung des Backbones gibt es erst ab Schema {schema}. Projekt mit „Schema anheben …“ anheben, um sie zu setzen.'), { code: 'busAccessSchema', schema: BUS_ACCESS_MIN_SCHEMA }, { schema: BUS_ACCESS_MIN_SCHEMA });
    }
    const modeChange = backboneSecurity !== undefined && backboneSecurity !== backboneSecurityOf(p);
    if (networkLatency !== undefined && networkLatency !== latencyChoiceOfProject(p)) requireSchemaFeature(p, 'routingLatency');
    if (modeChange) requireSchemaFeature(p, 'secure');
    if (modeChange) {
      p.backboneSecurity = backboneSecurity;
      applyBackboneSecurity(prj, p);
    }
    if (networkLatency !== undefined && networkLatency !== latencyChoiceOfProject(p)) Object.assign(p, latencySettingsOfChoice(networkLatency));
    if (backboneBusAccess !== undefined) {
      const cur = p.backboneBusAccess ?? null;
      const want = wanted;
      if (JSON.stringify(cur) !== JSON.stringify(want)) p.backboneBusAccess = want;
    }
    if (ipMulticast !== undefined && ipMulticast !== (p.ipMulticast || IP_MULTICAST_DEFAULT)) {
      p.ipMulticast = ipMulticast;
      for (const d of p.devices) if (ipCapable(prj, d)) resetMediumConfig(d, 'multicast');
      renewBackboneKey(prj, p);
    }
    return true;
  }

  function addTodo(prj, { description, status, after } = {}) {
    const p = readProject(prj);
    const todo = { id: '', description: checkTodoDescription(description, true), status: checkTodoStatus(status, 'Open') };
    const afterId = checkTodoAfterId(after);
    const at = afterId === undefined ? p.todos.length : p.todos.findIndex((x) => x.id === afterId) + 1;
    if (afterId !== undefined && at === 0) throw new StoreError(404, N_('Aufgabe nicht gefunden.'));
    p.todos.splice(at, 0, todo);
    saveProject(p);
    return todo;
  }
  function updateTodo(prj, id, { description, status, objectPath } = {}) {
    const p = readProject(prj);
    const todo = p.todos.find((x) => x.id === id);
    if (!todo) throw new StoreError(404, N_('Aufgabe nicht gefunden.'));
    const d = checkTodoDescription(description, false);
    const st = checkTodoStatus(status, undefined);
    const op = checkTodoObjectPath(objectPath);
    if (d !== undefined) todo.description = d;
    const wasOpen = todo.status !== 'Accomplished';
    if (st !== undefined) todo.status = st;
    if (wasOpen && todo.status === 'Accomplished') moveAccomplishedTodo(p.todos, id);
    if (op === null) delete todo.objectPath; else if (op !== undefined) todo.objectPath = op;
    saveProject(p);
    return todo;
  }
  function removeTodo(prj, id) {
    const p = readProject(prj);
    const i = p.todos.findIndex((x) => x.id === id);
    if (i < 0) throw new StoreError(404, N_('Aufgabe nicht gefunden.'));
    p.todos.splice(i, 1);
    saveProject(p);
    return { removed: id };
  }
  function beginExport(prj) {
    exporting.set(prj, (exporting.get(prj) ?? 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const left = (exporting.get(prj) ?? 1) - 1;
      if (left > 0) exporting.set(prj, left); else exporting.delete(prj);
    };
  }

  function removeProject(prj) {
    busyHeavy(prj, { flush: false });
    if (!exists(prj)) throw new StoreError(404, 'Projekt nicht gefunden.');
    const gone = path.join(ROOT, `import.del-${prj}-${newId()}`);
    try { renameSync(dirOf(prj), gone); } catch (e) {
      if (RETRY_CODES.has(e?.code)) throw new StoreError(409, N_('Das Projekt wird gerade von einem anderen Programm verwendet und lässt sich nicht löschen – es bleibt unverändert.'), { code: 'deleteBlocked' });
      throw e;
    }
    for (const k of cache.keys()) if (k.startsWith(prj + '/')) cache.delete(k);
    keys.delete(prj);
    snapshots.forget(prj);
    xmlFiles.delete(prj);
    xmlMeta.delete(prj);
    discardJournalState(dirOf(prj));
    discardDeferred(dirOf(prj));
    dropDerived(dirOf(prj));
    ctx.dropEdit(prj);
    dropMemory(prj, 'delete');
    try { fs.rmSync(gone, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { }
    return {};
  }

  return { addTodo, beginExport, createProject, ensureMaster, exportPaths, getProject, listProjects, pidOfApp, removeProject, removeTodo, updateProject, updateTodo };
}
