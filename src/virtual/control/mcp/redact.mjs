
const LOAD_STATE = 5;
const PROGRAM_VERSION = 13;
const PUBLIC_PIDS = new Map([
  [0, [14, 51, 52, 54, 56, 57, 58, 78]],
  [1, [LOAD_STATE]], [2, [LOAD_STATE]], [3, [LOAD_STATE, PROGRAM_VERSION]], [4, [LOAD_STATE, PROGRAM_VERSION]], [9, [LOAD_STATE]],
  [6, [LOAD_STATE, 52, 53, 54, 55, 56, 57, 59, 67]],
  [11, [51, 52, 53, 54, 55, 60, 61, 62, 66, 67]],
].map(([type, pids]) => [type, new Set(pids)]));
const dataPublic = (e) => !e.data || PUBLIC_PIDS.get(e.objectType)?.has(e.pid) === true;

const WRITE_FIELDS = ['nr', 'time', 'service', 'object', 'objectType', 'instance', 'pid', 'start', 'count', 'restartType', 'eraseCode', 'channel', 'src', 'way', 'secure', 'client', 'conf', 'ok', 'denied'];

export function redactWriteEntry(entry) {
  const out = Object.fromEntries(WRITE_FIELDS.filter((k) => entry[k] !== undefined).map((k) => [k, entry[k]]));
  if (dataPublic(entry)) out.data = entry.data ?? ''; else { out.data = null; out.data_redacted = true; }
  return out;
}

const GROUP_VALUE = new Set(['GroupValue_Read', 'GroupValue_Response', 'GroupValue_Write']);

export function publicTelegram(t) {
  const out = {
    seq: t.seq, time: new Date(t.time).toISOString(), line: t.line, frame: t.frame, src: t.src, dst: t.dst, dst_type: t.dstType, prio: t.prio, hops: t.hops, repeat: t.repeat,
    transport: t.transport, service: t.service ?? null,
  };
  if (t.secure) out.secure = { service: t.secure.service, tool: t.secure.tool, conf: t.secure.conf, known: t.secure.known, seq: t.secure.seq };
  const plain = t.secure?.plain;
  const group = t.dstType === 'group';
  if (group && plain && GROUP_VALUE.has(plain.service)) {
    out.service = plain.service;
    out.value = plain.value ?? null;
    if (plain.size !== undefined) out.size = plain.size;
  } else if (group && !t.secure && GROUP_VALUE.has(t.service)) {
    out.value = t.value ?? null;
    if (t.size !== undefined) out.size = t.size;
  } else if (!t.secure) {
    const prop = /\bObj (\d+) PID (\d+)\b/.exec(t.summary ?? '');
    const address = /\s(0x[0-9A-F]{4,6})\b/.exec(t.summary ?? '');
    if (prop) { out.object = Number(prop[1]); out.pid = Number(prop[2]); }
    if (address) out.address = address[1];
  }
  return out;
}

const serialPattern = (hex12) => new RegExp(hex12.match(/../g).join('[\\s:.\\-]?'), 'gi');

const seen = new WeakMap();

const SECRET_LIKE = /\b(?:[0-9a-f]{32}|[0-9a-f]{4}[:\-]?[0-9a-f]{8}|[0-9a-f]{2}(?:[:\-][0-9a-f]{2}){5})\b/gi;
export const redactSecretLike = (text) => String(text).replace(SECRET_LIKE, '(redacted)');

export function serialScrubber(control) {
  if (!seen.has(control)) seen.set(control, new Map());
  const names = seen.get(control);
  const add = (serial, name) => { const s = String(serial ?? '').toUpperCase(); if (/^[0-9A-F]{12}$/.test(s)) names.set(s, name); };
  for (const d of control.devices()) add(d.serial, d.id);
  for (const t of control.tunnels()) add(t.serial, t.kind === 'rfInterface' ? 'rf-interface' : 'interface');
  for (const p of control.products().products) add(p.serial, '(serial)');
  const rules = [...names].map(([serial, name]) => [serialPattern(serial), String(name).toUpperCase().includes(serial) ? '(serial)' : String(name)]);
  const text = (s) => rules.reduce((out, [re, name]) => out.replace(re, () => name), s);
  const scrub = (v) => {
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map(scrub);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'serial' && k !== 'serialText').map(([k, x]) => [text(k), scrub(x)]));
    return v;
  };
  return scrub;
}

const SECRET_NAME = /pass(wor[dt]|phrase)|kennwort|secret|\bpsk\b|schlüssel|(api|wifi|wlan|tool|backbone|group|net)[ _-]?key/i;
export const isSecretParam = (p) => [p?.name, p?.text].some((s) => typeof s === 'string' && SECRET_NAME.test(s));

export function redactParamValues(values, model) {
  if (!model?.params) return {};
  return Object.fromEntries(Object.entries(values ?? {}).filter(([ref]) => model.params[ref] && !isSecretParam(model.params[ref])));
}
