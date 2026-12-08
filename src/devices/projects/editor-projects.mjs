import fs from 'node:fs';
import path from 'node:path';
import { N_ } from '../../shared/core/i18n.js';
import { openVault, openVaultAsync, unseal, isSealed, sealedRawName, VaultError } from '../../shared/server/vault.js';
import { createAttemptLimiter } from '../../shared/server/access/attempt-limiter.js';
import { refusal } from '../../shared/server/access/password-gate.js';
import { parseProjectApp, applicationText } from '../../shared/core/line-scan-catalog.js';
import { decodeText } from '../../shared/core/knxproj-container.js';
import { parseRecords, planReplay } from '../../shared/server/xml-journal.js';
import { readKnxprojXml } from '../../shared/core/knxproj-read.js';
import { installationSettingsOf } from '../../shared/core/knxproj-rules.js';
import { isMulticastAddress } from '../../shared/core/backbone-security.js';
import { projectSecureAccess } from './project-secure-access.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';
import { listZip, readZipFile } from '../../shared/server/openknx-catalog/zip-reader.mjs';

export const OPENKNX_MANUFACTURER = 0x00FA;
const ID_RE = /^[A-Za-z0-9_-]{6,32}$/;

export class ProjectError extends Error {
  constructor(status, code, text, params = null) {
    super(text);
    this.status = status;
    this.code = code;
    this.text = text;
    this.params = params;
  }
}

const isDir = (fsImpl, p) => { try { return fsImpl.statSync(p).isDirectory(); } catch { return false; } };

const appIdOfHardware = (id) => { const m = /^(M-[0-9A-F]{4})_H-.*?_HP-(.+)$/i.exec(id ?? ''); return m ? `${m[1]}_A-${m[2]}` : null; };
const appIdOf = (D) => appIdOfHardware(D?.hardware2ProgramRefId) ?? (typeof D?.appId === 'string' && D.appId ? D.appId : null);

function isOpenKnxManufacturer(D) {
  const appId = appIdOf(D);
  if (!appId) return false;
  const app = parseProjectApp(appId);
  if (app) return app.manufacturer === OPENKNX_MANUFACTURER;
  const m = /^M-([0-9A-Fa-f]{4})$/.exec(String(D?.manufacturer ?? ''));
  return Boolean(m) && Number.parseInt(m[1], 16) === OPENKNX_MANUFACTURER;
}

const MARK = /openknx/i;
const APP_XML_MAX = 400 * 1024 * 1024;
const appMarks = new Map();

function appMark(fsImpl, file, appId) {
  let key;
  try { const st = fsImpl.statSync(file); key = `${file}:${st.size}:${st.mtimeMs}:${appId}`; } catch { return null; }
  if (appMarks.has(key)) return appMarks.get(key);
  let r = null;
  try {
    const buf = fsImpl.readFileSync(file);
    const want = `M-${appId.slice(2, 6)}/${appId}.xml`.toLowerCase();
    const entry = listZip(buf).find((e) => e.name.toLowerCase() === want);
    if (entry) r = MARK.test(readZipFile(buf, entry, { maxFileBytes: APP_XML_MAX }).toString('utf8'));
  } catch { r = null; }
  appMarks.set(key, r);
  return r;
}

function hasOpenKnxMark(fsImpl, D, cat, knxprodDir) {
  if (!cat) return false;
  const appId = appIdOf(D);
  const hp = typeof D?.hardware2ProgramRefId === 'string' ? D.hardware2ProgramRefId : null;
  const own = cat.entries.filter((e) => (Array.isArray(e.items) ? e.items : []).some((i) => i && (i.appId === appId || (hp && typeof i.id === 'string' && i.id.startsWith(`${hp}_CI-`))))
    || (Array.isArray(e.apps) ? e.apps : []).some((a) => a?.id === appId));
  const names = own.flatMap((e) => (Array.isArray(e.items) ? e.items : []).filter((i) => i && (i.appId === appId || (hp && typeof i.id === 'string' && i.id.startsWith(`${hp}_CI-`)))).flatMap((i) => [i.name, i.product?.text]));
  if (names.some((n) => typeof n === 'string' && MARK.test(n))) return true;
  return own.some((e) => appMark(fsImpl, path.join(knxprodDir, `${e.id}.knxprod`), appId) === true);
}

const text = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function validAddress(address) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{1,3})$/.exec(address ?? '');
  if (!m) return null;
  const [a, l, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a > 15 || l > 15 || d > 255 || (a === 0 && l === 0 && d === 0) || (a === 15 && l === 15 && d === 255)) return null;
  return address;
}

function serialOf(D) {
  const hex = typeof D?.serialHex === 'string' ? D.serialHex : '';
  return /^00FA[0-9A-F]{8}$/i.test(hex) ? normalizeKnxSerial(`00FA:${hex.slice(4)}`) : null;
}

function locationsOf(buildings) {
  const out = new Map();
  const walk = (spaces, trail) => {
    for (const S of spaces ?? []) {
      const here = S.name ? [...trail, { type: typeof S.type === 'string' ? S.type : '', name: S.name }] : trail;
      for (const id of S.devices ?? []) {
        if (!id || !here.length) continue;
        const list = out.get(id) ?? [];
        const key = JSON.stringify(here);
        if (!list.some((l) => JSON.stringify(l) === key)) list.push(here.map((l) => ({ ...l })));
        out.set(id, list);
      }
      walk(S.spaces, here);
    }
  };
  walk(buildings?.spaces, []);
  return out;
}

function productOf(D, cat) {
  const none = { product: null, productTr: null };
  if (!cat) return none;
  const hp = typeof D?.hardware2ProgramRefId === 'string' ? D.hardware2ProgramRefId : null;
  const appId = appIdOf(D);
  const all = cat.entries.flatMap((e) => (Array.isArray(e.items) ? e.items : []).filter((i) => i && typeof i === 'object').map((i) => ({ i, e })));
  let hits = hp ? all.filter(({ i }) => typeof i.id === 'string' && i.id.startsWith(`${hp}_CI-`) && text(i.product?.text, 300)) : [];
  if (!hits.length && appId) {
    const byApp = all.filter(({ i }) => i.appId === appId && text(i.product?.text, 300));
    if (new Set(byApp.map(({ i }) => i.product.text)).size === 1) hits = byApp;
  }
  if (!hits.length) return none;
  const { i, e } = hits[0];
  const tr = e.i18n?.items?.[i.id]?.product?.tr;
  const productTr = {};
  if (tr && typeof tr === 'object') {
    for (const [tag, v] of Object.entries(tr)) {
      const lang = String(tag).split('-')[0].toLowerCase();
      if (/^[a-z]{2,3}$/.test(lang) && !(lang in productTr) && text(v, 300)) productTr[lang] = text(v, 300);
    }
  }
  return { product: text(i.product.text, 300), productTr: Object.keys(productTr).length ? productTr : null };
}

function lineNamesOf(topology) {
  const out = new Map();
  for (const A of topology?.areas ?? []) for (const L of A.lines ?? []) if (Number.isInteger(A.address) && Number.isInteger(L.address) && text(L.name)) out.set(`${A.address}.${L.address}`, text(L.name));
  return out;
}

function deviceOf(D, index, locations = [], cat = null, lineNames = new Map()) {
  const appId = appIdOf(D);
  const app = parseProjectApp(appId);
  const address = text(D.individualAddress, 16);
  return {
    id: text(D.id, 80) ?? `device-${index}`, name: text(D.name), description: text(D.description), address: validAddress(address),
    appId: text(appId, 120), app: app ? applicationText(app) : null, ...productOf(D, cat), manufacturer: '00FA',
    serial: serialOf(D), locations, lineName: lineNames.get(String(validAddress(address) ?? '').split('.').slice(0, 2).join('.')) ?? null,
  };
}

export function createEditorProjects({ projectsDir: projectsRoot = null, settingsFile = null, settingsBak = null, fsImpl = fs, rename = (a, b) => fs.renameSync(a, b), log = () => {}, now } = {}) {
  const limit = createAttemptLimiter({ now });
  const checking = new Set();
  let chosen = null;
  let rememberedId = null;

  const location = () => (projectsRoot && isDir(fsImpl, projectsRoot) ? { dir: projectsRoot } : null);
  const projectsDir = () => (location() ? projectsRoot : null);
  const readJson = (file) => { try { return JSON.parse(fsImpl.readFileSync(file, 'utf8')); } catch { return null; } };
  const isProjectDir = (dir) => { try { return !fsImpl.existsSync(path.join(dir, 'project.json')) && fsImpl.existsSync(path.join(dir, 'knxproj', 'import.json')); } catch { return false; } };
  const encryptedAt = (dir) => { try { return fsImpl.existsSync(path.join(dir, 'vault.json')); } catch { return false; } };

  if (settingsFile) {
    const c = readJson(settingsFile);
    if (typeof c?.editorProject === 'string' && ID_RE.test(c.editorProject)) rememberedId = c.editorProject;
  }
  function remember(id) {
    rememberedId = id;
    if (!settingsFile) return;
    try {
      const current = readJson(settingsFile);
      if (current === null && fsImpl.existsSync(settingsFile)) {
        const dir = path.dirname(settingsFile);
        let aside = path.join(dir, 'settings.defekt.json');
        for (let n = 2; fsImpl.existsSync(aside) && n < 100; n += 1) aside = path.join(dir, `settings.defekt-${n}.json`);
        rename(settingsFile, aside);
        log(`Note: unreadable settings file moved aside to ${aside}`);
      }
      const next = { ...(current && typeof current === 'object' && !Array.isArray(current) ? current : {}), editorProject: id };
      fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
      if (settingsBak && current !== null) fs.copyFileSync(settingsFile, settingsBak);
      fs.writeFileSync(`${settingsFile}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
      rename(`${settingsFile}.tmp`, settingsFile);
    } catch (e) { log(`Note: project choice could not be saved: ${e?.message ?? e}`); }
  }

  function list() {
    const loc = location();
    if (!loc) return { available: false, reason: 'noFolder', projects: [] };
    const root = loc.dir;
    let names;
    try { names = fsImpl.readdirSync(root); } catch { return { available: false, reason: 'unreadable', projects: [] }; }
    const projects = [];
    for (const id of names) {
      if (!ID_RE.test(id)) continue;
      try {
        const dir = path.join(root, id);
        if (!isProjectDir(dir)) continue;
        const s = readJson(path.join(dir, 'summary.json'));
        if (!s || typeof s !== 'object') continue;
        const manage = readJson(path.join(dir, 'manage.json'));
        const encrypted = encryptedAt(dir);
        const archived = (manage && typeof manage === 'object' ? manage.archived : s.archived) === true;
        const openknx = archived ? { has: false, count: null } : openKnxOf(id, encrypted);
        projects.push({ id, name: text(s.name) ?? id, devices: Number.isInteger(s.devices) ? s.devices : null, encrypted, archived, openknx: openknx.has, openknxDevices: openknx.count });
      } catch { }
    }
    projects.sort((a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id));
    return { available: true, reason: projects.length ? null : 'noProjects', projects };
  }

  const afs = () => fsImpl.promises ?? fs.promises;
  const stampA = async (file) => { try { const st = await afs().stat(file); return `${st.size}:${st.mtimeMs}`; } catch { return '-'; } };
  async function fingerprints() {
    const root = projectsDir();
    if (!root) return new Map();
    let names;
    try { names = await afs().readdir(root); } catch { return null; }
    const out = new Map();
    await Promise.all(names.filter((id) => ID_RE.test(id)).map(async (id) => {
      const dir = path.join(root, id);
      if (!isProjectDir(dir)) return;
      const rawDir = path.join(dir, 'knxproj', 'project');
      const [parts, raw] = await Promise.all([
        Promise.all(['summary.json', 'manage.json', 'vault.json', 'catalog.json', path.join('knxproj', 'import.json'), path.join('knxproj', 'journal')].map((f) => stampA(path.join(dir, f)))),
        afs().readdir(rawDir).then(async (list) => Promise.all(list.sort().map(async (n) => `${n}=${await stampA(path.join(rawDir, n))}`))).catch(() => []),
      ]);
      out.set(id, [...parts, ...raw].join('|'));
    }));
    return new Map([...out.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)));
  }

  const parsed = new Map();
  function readProject(id, cipher) {
    const root = projectsDir();
    if (!root) throw new ProjectError(404, 'noFolder', N_('Der Datenordner des Editors wurde nicht gefunden'));
    const unreadable = () => new ProjectError(409, 'unreadable', N_('Das Projekt lässt sich nicht lesen'));
    const projDir = path.join(root, id, 'knxproj', 'project');
    const nameOf = (n) => (cipher ? sealedRawName(cipher, n) : n);
    const file = path.join(projDir, nameOf('0.xml'));
    const journal = path.join(root, id, 'knxproj', 'journal');
    let buf;
    let key;
    try {
      const st = fsImpl.statSync(file);
      let jk = '-';
      try { const js = fsImpl.statSync(journal); jk = `${js.size}:${js.mtimeMs}`; } catch { }
      key = `${st.size}:${st.mtimeMs}:${cipher ? 1 : 0}:${jk}`;
      buf = null;
    } catch { throw unreadable(); }
    const hit = parsed.get(id);
    if (hit && hit.key === key) return hit.value;
    try { buf = fsImpl.readFileSync(file); } catch { throw unreadable(); }
    let replayed = null;
    try {
      const jbuf = fsImpl.readFileSync(journal);
      const { records, damaged } = parseRecords(jbuf, cipher);
      if (!damaged) {
        const readDisk = (n) => {
          const b = fsImpl.readFileSync(path.join(projDir, nameOf(n)));
          return cipher ? unseal(cipher, b) : b;
        };
        const plan = planReplay(records, readDisk, { only: ['0.xml'] });
        if (plan.ok) replayed = plan.writes.find((w) => w.name === '0.xml')?.data ?? null;
      }
    } catch { }
    try {
      if (cipher) {
        if (!isSealed(buf)) throw unreadable();
        buf = unseal(cipher, buf);
      } else if (isSealed(buf)) throw unreadable();
      if (replayed) buf = replayed;
      const model = readKnxprojXml({ installations: [{ file: '0.xml', text: decodeText(buf) }] }, { rejectBcuKey: false });
      const mc = installationSettingsOf(model.installations[0]?.attrs ?? {}).ipMulticast;
      const value = { devices: model.installations[0]?.devices ?? [], locations: locationsOf(model.installations[0]?.buildings), lineNames: lineNamesOf(model.installations[0]?.topology), derived: null, ipMulticast: isMulticastAddress(mc) ? mc : null, xml: decodeText(buf), secure: null };
      parsed.set(id, { key, value });
      return value;
    } catch (e) {
      if (e instanceof ProjectError) throw e;
      throw unreadable();
    }
  }

  function select(id, password) {
    if (id === null || id === undefined || id === '') { chosen = null; parsed.clear(); remember(null); return null; }
    if (typeof id !== 'string' || !ID_RE.test(id)) throw new ProjectError(404, 'unknownProject', N_('Unbekanntes Projekt'));
    const root = projectsDir();
    const dir = root ? path.join(root, id) : null;
    if (!dir || !isDir(fsImpl, dir) || !isProjectDir(dir)) throw new ProjectError(404, 'unknownProject', N_('Unbekanntes Projekt'));
    let cipher = null;
    if (encryptedAt(dir)) {
      if (typeof password !== 'string' || password === '') throw new ProjectError(400, 'passwordRequired', N_('Das Projekt ist verschlüsselt – bitte das Projektpasswort angeben'));
      const meta = readJson(path.join(dir, 'vault.json'));
      try { cipher = openVault(meta, password); } catch (e) {
        if (e instanceof VaultError) throw new ProjectError(409, 'vault', N_('Die Schlüsseldatei des Projekts (vault.json) ist nicht lesbar'));
        throw e;
      }
      if (!cipher) throw new ProjectError(400, 'wrongPassword', N_('Falsches Passwort'));
    }
    readProject(id, cipher);
    chosen = { id, cipher };
    remember(id);
    return selection();
  }

  const throttled = (ms) => { const f = refusal({ state: 'blocked', retryMs: ms }); return new ProjectError(429, f.code, f.text, f.params); };

  async function selectChecked(id, password) {
    const root = typeof id === 'string' && ID_RE.test(id) && typeof password === 'string' && password !== '' ? projectsDir() : null;
    const dir = root ? path.join(root, id) : null;
    if (!dir || !isProjectDir(dir) || !encryptedAt(dir)) return select(id, password);
    const wait = limit.retryMs(id);
    if (wait > 0) throw throttled(wait);
    if (checking.has(id)) throw throttled(1000);
    checking.add(id);
    try {
      let cipher = null;
      try { cipher = await openVaultAsync(readJson(path.join(dir, 'vault.json')), password); } catch (e) {
        if (e instanceof VaultError) return select(id, password);
        throw e;
      }
      if (!cipher) { limit.fail(id); throw new ProjectError(400, 'wrongPassword', N_('Falsches Passwort')); }
      limit.reset(id);
    } finally { checking.delete(id); }
    return select(id, password);
  }

  const catalogCache = new Map();
  function catalogOf(id, cipher) {
    const root = projectsDir();
    if (!root) return null;
    const file = path.join(root, id, 'catalog.json');
    let key;
    try { const st = fsImpl.statSync(file); key = `${st.size}:${st.mtimeMs}`; } catch { return null; }
    const hit = catalogCache.get(id);
    if (hit?.key === key) return hit.value;
    let value = null;
    try {
      let buf = fsImpl.readFileSync(file);
      if (isSealed(buf)) buf = cipher ? unseal(cipher, buf) : null;
      const list = buf ? JSON.parse(buf.toString('utf8')) : null;
      if (Array.isArray(list)) value = { key, entries: list.filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(e.id)) };
    } catch { value = null; }
    catalogCache.set(id, { key, value });
    return value;
  }

  function openKnxDevicesOf(id, cipher, p) {
    const cat = catalogOf(id, cipher);
    const ckey = cat ? cat.key : '-';
    if (p.derived?.key !== ckey) {
      const root2 = projectsDir() ?? '';
      const devices = p.devices.filter((D) => D && typeof D === 'object' && isOpenKnxManufacturer(D) && hasOpenKnxMark(fsImpl, D, cat, path.join(root2, id, 'catalog')))
        .map((D, i) => deviceOf(D, i, p.locations.get(D.id) ?? [], cat, p.lineNames)).filter((d) => d.address !== null);
      p.derived = { key: ckey, devices };
    }
    return p.derived.devices;
  }

  function openKnxOf(id, encrypted) {
    if (encrypted) {
      const cat = catalogOf(id, null);
      if (!cat) return { has: false, count: null };
      const dir = path.join(projectsDir() ?? '', id, 'catalog');
      const has = cat.entries.some((e) => (Array.isArray(e.items) ? e.items : []).some((i) => {
        if (!i || typeof i.appId !== 'string' || !isOpenKnxManufacturer({ appId: i.appId })) return false;
        if ([i.name, i.product?.text].some((n) => typeof n === 'string' && MARK.test(n))) return true;
        return appMark(fsImpl, path.join(dir, `${e.id}.knxprod`), i.appId) === true;
      }));
      return { has, count: null };
    }
    try {
      const n = openKnxDevicesOf(id, null, readProject(id, null)).length;
      return { has: n > 0, count: n };
    } catch { return { has: false, count: null }; }
  }

  function selection() {
    if (!chosen) return null;
    const root = projectsDir();
    if (root && !isProjectDir(path.join(root, chosen.id))) {
      const gone = chosen.id;
      chosen = null;
      parsed.clear();
      if (rememberedId === gone) remember(null);
      return null;
    }
    const summary = readJson(path.join(projectsDir() ?? '', chosen.id, 'summary.json'));
    const name = text(summary?.name) ?? chosen.id;
    let p;
    try { p = readProject(chosen.id, chosen.cipher); } catch (e) {
      return { id: chosen.id, name, encrypted: Boolean(chosen.cipher), devices: [], total: 0, error: { code: e.code, text: e.text } };
    }
    const devices = openKnxDevicesOf(chosen.id, chosen.cipher, p);
    return { id: chosen.id, name, encrypted: Boolean(chosen.cipher), devices, total: p.devices.length, ipMulticast: p.ipMulticast ?? null };
  }

  function deviceAt(address) {
    if (!chosen || typeof address !== 'string') return null;
    try {
      const p = readProject(chosen.id, chosen.cipher);
      p.addresses ??= new Set(p.devices.map((D) => (D && typeof D === 'object' ? text(D.individualAddress, 16) : null)).filter(Boolean));
      return p.addresses.has(address);
    } catch { return null; }
  }

  function secureOf() {
    if (!chosen) return null;
    try {
      const p = readProject(chosen.id, chosen.cipher);
      p.secure ??= projectSecureAccess(p.xml);
      return p.secure;
    } catch { return null; }
  }

  function restore() {
    if (!rememberedId) return null;
    const root = projectsDir();
    const dir = root ? path.join(root, rememberedId) : null;
    if (!dir || !isProjectDir(dir)) return null;
    if (encryptedAt(dir)) return { id: rememberedId, encrypted: true };
    try { select(rememberedId); return { id: rememberedId, encrypted: false }; } catch { return null; }
  }

  return { location, list, fingerprints, select, selectChecked, selection, deviceAt, interfaceAccess: (serial, opts) => secureOf()?.access(serial, opts) ?? null, backbone: () => secureOf()?.backbone ?? null, restore, remembered: () => rememberedId, close: () => { chosen = null; parsed.clear(); } };
}
