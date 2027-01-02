import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomicDurable } from '../durable-write.js';

export const CALL_LOG_MAX = 20000;
export const RETENTION_DAYS = Object.freeze([7, 30, 90]);
export const RETENTION_DEFAULT = 7;
const DAY_MS = 86_400_000;
const SWEEP_MS = 3_600_000;
const REWRITE_AFTER_DROPPED = 1000;
const WRITE_DELAY_MS = 2000;
const VALUE_MAX = 200;
const RESULT_MAX = 300;
const WHAT_MAX = 120;
const ARGS_MAX = 30;
const STATES = new Set(['run', 'ok', 'ask', 'warn', 'error', 'aborted']);

const SECRET_NAME = /pass|kennwort|pwd|^pw$|_pw$|(^|_)pin($|_)|psk|secret|token|credential|authori[sz]|cert|fdsk|bcu|key|force|content|base64|^data$|^command$|guide_hash/i;
const PATTERNS = [
  [/-----BEGIN [^-]*-----[\s\S]*?(-----END [^-]*-----|$)/g, '•••'],
  [/okx_mcp_[A-Za-z0-9_-]+/g, 'okx_mcp_•••'],
  [/\S*\/mcp\/tempfile\/\S+/g, '•••'],
  [/\bbearer\s+\S+/gi, 'Bearer •••'],
  [/\b(pass(?:word|wort|phrase)?|kennwort|pwd|psk)(\s*[:=]\s*)\S+/gi, '$1$2•••'],
  [/\b[A-Z2-7]{6}(?:-?[A-Z2-7]{6}){5}\b/gi, '•••'],
  [/\b(?:[0-9a-f]{2}[ :-]?){15,}[0-9a-f]{2}\b/gi, '•••'],
  [/[A-Za-z0-9+/]{22}==/g, '•••'],
];
const SECRET_MIN = 3;
const WHAT_NAMES = ['device', 'devices', 'address', 'ia', 'group_address', 'ga', 'addresses', 'space', 'function', 'trade', 'task', 'file_name', 'name', 'line', 'parameter', 'product_id', 'application', 'query', 'search', 'connection'];

const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const entries = (n) => count(n, 'Eintrag', 'Einträge');

function secretsOf(value, secret, out = new Set(), depth = 0) {
  if (depth > 6 || value === null || value === undefined) return out;
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) secretsOf(v, secret || (!Array.isArray(value) && SECRET_NAME.test(k)), out, depth + 1);
  } else if (secret) addSecret(out, value);
  return out;
}
function addSecret(out, value) {
  const raw = String(value);
  for (const s of [raw, raw.trim(), JSON.stringify(raw).slice(1, -1), raw.slice(0, 32)]) if (s.length >= SECRET_MIN) out.add(s);
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function clean(value, max = VALUE_MAX, secrets = null) {
  let s = String(value);
  if (secrets?.size) s = s.replace(new RegExp([...secrets].sort((a, b) => b.length - a.length).map(escape).join('|'), 'gi'), '•••');
  for (const [pattern, by] of PATTERNS) s = s.replace(pattern, by);
  s = s
    .replace(/[A-Za-z0-9+/_=-]{120,}/g, (m) => `(Daten, ${m.length} Zeichen)`)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim();
  return clip(s, max);
}

function valueText(v, secrets) {
  if (Array.isArray(v)) return entries(v.length);
  if (v !== null && typeof v === 'object') return count(Object.keys(v).length, 'Feld', 'Felder');
  return clean(v, VALUE_MAX, secrets);
}

const argsOf = (args, secret, secrets) => Object.entries(args)
  .filter(([k]) => k !== 'guide_hash')
  .slice(0, ARGS_MAX)
  .map(([k, v]) => [clean(k, 60), secret(k) ? '•••' : valueText(v, secrets)]);

function whatOf(args, secrets) {
  const text = (k) => {
    const v = args[k];
    if (typeof v === 'string' || typeof v === 'number') return clean(v, 60, secrets);
    if (Array.isArray(v) && v.length) return v.every((x) => typeof x === 'string' || typeof x === 'number') ? clean(`${v.slice(0, 3).join(', ')}${v.length > 3 ? ' …' : ''}`, 60, secrets) : entries(v.length);
    return '';
  };
  const parts = WHAT_NAMES.map(text).filter(Boolean).slice(0, 2);
  const value = typeof args.value === 'string' || typeof args.value === 'number' || typeof args.value === 'boolean' ? clean(args.value, 30, secrets) : '';
  if (parts.length && value) parts[0] = `${parts[0]} = ${value}`;
  const project = text('project');
  if (project) parts.push(project);
  return clip(parts.join(' · '), WHAT_MAX);
}

const failState = (e) => {
  if (e?.ask === true) return 'ask';
  return e?.name === 'McpError' || (e?.name === 'ToolError' && e.failed !== true) ? 'warn' : 'error';
};

const appOf = (tool) => /^(editor|devices|virtual)_/.exec(tool)?.[1] ?? 'basics';

function outcomeOf(tool, data, secrets) {
  if (data?.preview_only) {
    if (typeof data.force === 'string') addSecret(secrets, data.force);
    const w = data.warning ?? data.consequences ?? data.note ?? '';
    return { state: 'ask', result: clean(Array.isArray(w) ? w.join(' ') : typeof w === 'object' ? JSON.stringify(w) : w, RESULT_MAX, secrets) };
  }
  if (tool === 'about' || tool === 'guide' || data === null || typeof data !== 'object') return { state: 'ok', result: '' };
  const n = Number.isFinite(data.total) ? data.total : (Array.isArray(data) ? data : Object.values(data).find(Array.isArray))?.length;
  return { state: 'ok', result: n === undefined ? '' : entries(n) };
}

const validEntry = (e) => e !== null && typeof e === 'object' && Number.isSafeInteger(e.id) && Number.isFinite(e.at) && STATES.has(e.state) && typeof e.tool === 'string' && Array.isArray(e.args);

export function createCallLog({ file = null, oldFile = null, settingsFile = null, settingsBak = null, rename = null, log = () => {}, now = () => Date.now(), delayMs = WRITE_DELAY_MS, max = CALL_LOG_MAX, sweepMs = SWEEP_MS } = {}) {
  let list = [];
  const listeners = new Set();
  let timer = null;
  const pending = new Set();
  let rewrite = false;
  let dropped = 0;
  let days = readDays();
  function readDays() {
    let broken = false;
    for (const f of [settingsFile, settingsBak]) {
      if (!f) continue;
      try {
        const value = JSON.parse(fs.readFileSync(f, 'utf8'))?.days;
        if (RETENTION_DAYS.includes(value)) return value;
        broken = true;
      } catch (e) { if (e?.code !== 'ENOENT') broken = true; }
    }
    if (!broken) return RETENTION_DEFAULT;
    log('Warning: mcp log: could not read the retention setting, keeping the longest period');
    return Math.max(...RETENTION_DAYS);
  }

  function readEntries(source) {
    let text;
    try { text = fs.readFileSync(source, 'utf8'); } catch (e) {
      if (e?.code !== 'ENOENT') log(`Warning: mcp log: could not read the log (${e?.code ?? e?.name})`);
      return null;
    }
    const found = [];
    let damaged = text !== '' && !text.endsWith('\n');
    for (const row of text.split('\n')) {
      if (!row.trim()) continue;
      let data;
      try { data = JSON.parse(row); } catch { damaged = true; continue; }
      if (Array.isArray(data?.entries)) { found.push(...data.entries); damaged = true; } else found.push(data);
    }
    return { found: found.filter(validEntry), damaged };
  }

  function load() {
    if (!file) return false;
    const byId = new Map();
    const old = oldFile ? readEntries(oldFile) : null;
    const current = readEntries(file);
    for (const e of [...(old?.found ?? []), ...(current?.found ?? [])]) byId.set(e.id, e);
    list = [...byId.values()].sort((a, b) => a.id - b.id);
    for (const e of list) {
      delete e.project;
      delete e.hidden;
      if (e.state === 'run') { e.state = 'aborted'; pending.add(e); }
    }
    if (current?.damaged || old) rewrite = true;
    return Boolean(old);
  }

  const line = (e) => `${JSON.stringify(e)}\n`;
  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!file || (!rewrite && !pending.size)) return true;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (rewrite) {
        writeFileAtomicDurable(file, list.map(line).join(''), rename ? { rename } : {});
        rewrite = false;
        dropped = 0;
      } else fs.appendFileSync(file, [...pending].map(line).join(''));
      pending.clear();
      return true;
    } catch (e) {
      rewrite = true;
      log(`Warning: mcp log: could not write: ${e?.code ?? e?.message ?? e}`);
      return false;
    }
  }
  function schedule() {
    if (file && !timer) { timer = setTimeout(flush, delayMs); timer.unref?.(); }
  }
  function changed(entry) {
    pending.add(entry);
    schedule();
  }
  const emit = (event) => { for (const fn of listeners) { try { fn(event); } catch { } } };
  const update = (entry, patch) => {
    Object.assign(entry, patch, { ms: now() - entry.at });
    if (!list.includes(entry)) return;
    changed(entry);
    emit({ kind: 'entry', entry: { ...entry } });
  };
  const guard = (fn) => { try { fn(); } catch (e) { log(`Warning: mcp log: ${e?.message ?? e}`); } };

  function prune() {
    const before = now() - days * DAY_MS;
    const gone = list.filter((e) => e.state !== 'run' && e.at < before);
    if (!gone.length) return;
    const out = new Set(gone);
    list = list.filter((e) => !out.has(e));
    for (const e of gone) pending.delete(e);
    rewrite = true;
    if (!flush()) schedule();
    emit({ kind: 'removed', ids: gone.map((e) => e.id) });
  }

  function cap() {
    const ids = [];
    while (list.length > max) {
      const i = list.findIndex((e) => e.state !== 'run');
      const [e] = list.splice(Math.max(0, i), 1);
      pending.delete(e);
      ids.push(e.id);
    }
    if (!ids.length) return;
    dropped += ids.length;
    if (dropped >= Math.min(REWRITE_AFTER_DROPPED, max)) rewrite = true;
    emit({ kind: 'removed', ids });
  }

  const settings = () => ({ days, options: [...RETENTION_DAYS], default: RETENTION_DEFAULT });
  function setDays(value) {
    if (!RETENTION_DAYS.includes(value)) throw Object.assign(new Error('mcp log: invalid retention'), { code: 'invalid' });
    if (settingsFile) {
      try {
        writeFileAtomicDurable(settingsFile, `${JSON.stringify({ version: 1, days: value })}\n`, { backup: settingsBak, ...(rename && { rename }) });
      } catch (e) {
        log(`Warning: mcp log: could not save the retention setting: ${e?.code ?? e?.message ?? e}`);
        throw Object.assign(new Error('mcp log: retention not saved'), { code: 'unsaved' });
      }
    }
    days = value;
    guard(prune);
    return settings();
  }

  const migrated = load();
  cap();
  let lastId = list.reduce((m, e) => Math.max(m, e.id), 0);
  prune();
  if (flush() && migrated) {
    try { fs.rmSync(oldFile, { force: true }); } catch (e) { log(`Warning: mcp log: could not remove the old log: ${e?.code ?? e?.name}`); }
  }
  const sweep = setInterval(() => guard(() => { prune(); flush(); }), sweepMs);
  sweep.unref?.();

  return {
    begin({ tool, args = {}, token = null, known = null } = {}) {
      let entry = null;
      let secrets = new Set();
      guard(() => {
        const secret = (k) => SECRET_NAME.test(k) || (known !== null && k !== 'guide_hash' && !known.includes(k));
        const given = Object.entries(args ?? {});
        for (const [k, v] of given) secretsOf(v, secret(k), secrets);
        const open = Object.fromEntries(given.filter(([k]) => !secret(k)));
        entry = { id: ++lastId, at: now(), state: 'run', tool: String(tool), app: appOf(String(tool)), what: whatOf(open, secrets), token: clean(token?.name ?? '', 60), ms: null, args: argsOf(args ?? {}, secret, secrets), result: '' };
        list.push(entry);
        changed(entry);
        cap();
        emit({ kind: 'entry', entry: { ...entry } });
      });
      return {
        ok: (result) => guard(() => { if (entry) update(entry, outcomeOf(entry.tool, result?.data, secrets)); }),
        fail: (e) => guard(() => { if (entry) update(entry, { state: failState(e), result: e?.name === 'ToolError' || e?.name === 'McpError' ? clean(e.message, RESULT_MAX, secrets) : 'Internal error (see the server log)' }); }),
      };
    },
    list: () => list.map((e) => ({ ...e })).reverse(),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    settings,
    setDays,
    flush,
    close() {
      clearInterval(sweep);
      for (const e of list) if (e.state === 'run') update(e, { state: 'aborted' });
      flush();
    },
  };
}
