import { ConvertError } from './errors.js';
import { decode } from './xml.js';
import { write7BitString, base64Encode, base64Decode, concatBytes, deriveApplicationProgramFingerprint } from './hash.js';
import { APP_TABLE_TEXT, NLS_WEIGHTS_TEXT } from './apphash-data.js';

const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);

export function md5(data) {
  const n = data.length;
  const padLen = Math.ceil((n + 9) / 64) * 64;
  const msg = new Uint8Array(padLen);
  msg.set(data);
  msg[n] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(padLen - 8, (n * 8) >>> 0, true);
  dv.setUint32(padLen - 4, Math.floor(n / 0x20000000), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476;
  const m = new Int32Array(16);
  for (let o = 0; o < padLen; o += 64) {
    for (let i = 0; i < 16; i++) m[i] = dv.getInt32(o + i * 4, true);
    let a = a0; let b = b0; let c = c0; let d = d0;
    for (let i = 0; i < 64; i++) {
      let f; let g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
      else { f = c ^ (b | ~d); g = (7 * i) & 15; }
      const t = (a + f + MD5_K[i] + m[g]) | 0;
      const s = MD5_S[(i >> 4) * 4 + (i & 3)];
      a = d; d = c; c = b;
      b = (b + ((t << s) | (t >>> (32 - s)))) | 0;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setInt32(0, a0, true); ov.setInt32(4, b0, true); ov.setInt32(8, c0, true); ov.setInt32(12, d0, true);
  return out;
}

const cache = { table: null, weights: null };
function appTable() {
  if (cache.table) return cache.table;
  const t = new Map();
  let cur = null;
  for (const line of APP_TABLE_TEXT.split('\n')) {
    if (!line.trim()) continue;
    const p = line.trim().split(' ');
    if (line[0] !== ' ') {
      cur = { kind: p[1], ordered: p[2] === '1', tag: p[3] === '-' ? '' : p[3], attrs: [] };
      t.set(p[0], cur);
    } else {
      cur.attrs.push({ name: p[0], short: p[1], type: p[2], def: p[3] === '-' ? undefined : p[3], sort: p[4] === '*' });
    }
  }
  for (const info of t.values()) info.sortAttr = info.attrs.find((a) => a.sort);
  cache.table = t;
  return t;
}

const NULL_STRING = '$<null>$';
const APPL_ID_HASH_PART = /(M-[0-9A-F]{4}_A-[0-9A-F]{4}-[0-9A-F]{2})-[0-9A-F]{4}/gi;
export const normalizeApplicationProgramId = (id) => String(id).replace(APPL_ID_HASH_PART, '$1');

function num(v, what) {
  const x = Number(String(v).trim());
  if (!Number.isFinite(x)) throw new ConvertError('hashUnsupported', `Nicht lesbarer Zahlwert „${v}“ (${what}).`, { value: v });
  return x;
}

export function encodeAttr(type, v) {
  if (v === undefined) return write7BitString(NULL_STRING);
  switch (type) {
    case 'Bool': return Uint8Array.of(v === 'true' || v === '1' ? 1 : 0);
    case 'Byte': return Uint8Array.of(num(v, type) & 0xff);
    case 'UInt16': { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, num(v, type) & 0xffff, true); return b; }
    case 'UInt32': { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, num(v, type) >>> 0, true); return b; }
    case 'Int32': { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, num(v, type) | 0, true); return b; }
    case 'Int64': {
      const b = new Uint8Array(8);
      try { new DataView(b.buffer).setBigInt64(0, BigInt(String(v).trim()), true); } catch { throw new ConvertError('hashUnsupported', `Nicht lesbarer Zahlwert „${v}“ (Int64).`, { value: v }); }
      return b;
    }
    case 'Double': { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, num(v, type), true); return b; }
    case 'ApplProgId': return write7BitString(normalizeApplicationProgramId(v));
    default: return write7BitString(String(v));
  }
}

export function encodeDynamic(typeKind, v) {
  if (v === undefined) return write7BitString(NULL_STRING);
  if (typeKind === 'TypeFloat') return encodeAttr('Double', v);
  return write7BitString(String(v));
}

function nlsWeights() {
  if (cache.weights) return cache.weights;
  const w = new Map();
  for (const tok of NLS_WEIGHTS_TEXT.split(/\s+/)) {
    if (!tok) continue;
    const [cp, hex] = tok.split(':');
    const b = Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
    let i = 0;
    const prim = [];
    while (b[i] !== 1) { prim.push([b[i], b[i + 1]]); i += 2; }
    i++; const acc = []; while (b[i] !== 1) acc.push(b[i++]);
    i++; const cas = []; while (b[i] !== 1) cas.push(b[i++]);
    i++;
    i++;
    const special = b[i] === 0xff && b[i + 1] === 0xff ? [...b.subarray(i + 2, b.length - 1)] : null;
    w.set(String.fromCodePoint(parseInt(cp, 16)), { units: prim.map((p, k) => ({ p, d: acc[k] ?? 2, c: cas[k] ?? 2 })), special });
  }
  cache.weights = w;
  return w;
}

export function nlsSortKey(s) {
  const W = nlsWeights();
  const prim = []; const acc = []; const cas = []; const spec = [];
  let n = 0;
  for (const ch of s) {
    const w = W.get(ch);
    if (!w) throw new ConvertError('hashUnsupported', `Zeichen U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')} hat kein belegtes Sortiergewicht.`, { char: ch });
    if (w.special) { const p = 0xffff - n; spec.push(p >> 8, p & 0xff, ...w.special); continue; }
    for (const u of w.units) { prim.push(...u.p); acc.push(u.d); cas.push(u.c); n++; }
  }
  while (acc.length && acc[acc.length - 1] === 2) acc.pop();
  while (cas.length && cas[cas.length - 1] === 2) cas.pop();
  return Uint8Array.from([...prim, 1, ...acc, 1, ...cas, 1, 1, ...spec, 0]);
}

function compareBytes(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

export const nlsCompare = (a, b) => compareBytes(nlsSortKey(a), nlsSortKey(b));

const TOKEN_RE = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTR_RE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const HAS_CONTENT = /[^ \t\r\n]/;

export function tokenize(xml) {
  let s = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
  s = s.replace(/\r\n?/g, '\n');
  const T = [];
  let txt = null;
  const flush = () => { if (txt !== null && HAS_CONTENT.test(txt)) T.push({ t: 'X', text: txt }); txt = null; };
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(s))) {
    if (m[1] !== undefined) { txt = (txt ?? '') + m[1]; continue; }
    if (m[6] !== undefined) { txt = (txt ?? '') + decode(m[6]); continue; }
    if (!m[3]) continue;
    flush();
    if (m[2]) { T.push({ t: 'E', name: m[3] }); continue; }
    const attrs = {};
    if (m[4]) {
      ATTR_RE.lastIndex = 0;
      let a;
      while ((a = ATTR_RE.exec(m[4]))) attrs[a[1]] = decode((a[2] ?? a[3]).replace(/[\t\n]/g, ' '));
    }
    T.push({ t: 'S', name: m[3], attrs, empty: m[5] === '/' });
  }
  flush();
  return T;
}

function typeMaps(T, from) {
  const ptKind = new Map();
  const pType = new Map();
  const stack = [];
  for (let i = from; i < T.length; i++) {
    const k = T[i];
    if (k.t === 'E') { stack.pop(); continue; }
    if (k.t !== 'S') continue;
    const parent = stack[stack.length - 1];
    if (parent && parent.name === 'ParameterType' && !parent.done && k.name.startsWith('Type')) {
      parent.done = true;
      if (parent.id !== undefined) ptKind.set(parent.id, k.name);
    }
    if (k.name === 'Parameter' && k.attrs.Id !== undefined) pType.set(k.attrs.Id, k.attrs.ParameterType);
    if (!k.empty) stack.push({ name: k.name, id: k.attrs.Id, done: false });
  }
  return { ptKind, pType };
}

const md5b64 = (b) => base64Encode(md5(b));

function innerContent(info, text) {
  const parts = [Uint8Array.of(info.tag.charCodeAt(0) & 0xff)];
  if (text === '') return parts;
  if (info.kind === 'B') parts.push(base64Decode(text.trim()));
  else if (info.kind === 'U') parts.push(encodeAttr('UInt32', text));
  else parts.push(write7BitString(text));
  return parts;
}

function procTok(T, i, table, maps) {
  const tok = T[i];
  const info = table.get(tok.name);
  if (info && info.kind !== 'E') {
    let k = i + 1;
    while (k < T.length && T[k].t !== 'X') k++;
    const text = k < T.length ? T[k].text : '';
    let pos = k < T.length ? k + 1 : T.length;
    if (pos < T.length && T[pos].t === 'E' && T[pos].name === tok.name) pos++;
    return { bytes: concatBytes(innerContent(info, text)), next: pos };
  }
  const parts = [];
  if (info) {
    for (const a of info.attrs) {
      const raw = tok.attrs[a.name];
      const v = raw === undefined || raw === '' ? a.def : raw;
      parts.push(write7BitString(a.short));
      if (a.type === 'DynamicValue') {
        const pid = tok.name === 'ParameterRef' ? tok.attrs.RefId : tok.attrs.Id;
        parts.push(encodeDynamic(maps.ptKind.get(maps.pType.get(pid)), v));
      } else parts.push(encodeAttr(a.type, v));
    }
  }
  if (tok.empty) return { bytes: concatBytes(parts), next: i + 1 };
  const kids = [];
  let pos = i + 1;
  while (pos < T.length) {
    const c = T[pos];
    if (c.t === 'E') { pos++; break; }
    if (c.t === 'X') { pos++; continue; }
    const r = procTok(T, pos, table, maps);
    pos = r.next;
    if (!r.bytes.length) continue;
    const ci = table.get(c.name);
    const ordered = ci?.ordered && !(c.name === 'ParameterRefRef' && (tok.name === 'LParameters' || tok.name === 'RParameters'));
    let key = null;
    if (!ordered) {
      const sv = ci?.sortAttr ? c.attrs[ci.sortAttr.name] : undefined;
      key = sv !== undefined && sv !== '' ? (ci.sortAttr.type === 'ApplProgId' ? normalizeApplicationProgramId(sv) : sv) : md5b64(r.bytes);
    }
    kids.push({ b: r.bytes, key, ordered });
  }
  if (kids.length > 1 && !kids.some((k) => k.ordered)) {
    for (const k of kids) k.sk = nlsSortKey(k.key);
    kids.sort((x, y) => compareBytes(x.sk, y.sk));
  }
  for (const k of kids) parts.push(k.b);
  return { bytes: concatBytes(parts), next: pos };
}

export function computeApplicationProgramHash(xmlText) {
  const T = tokenize(String(xmlText));
  const start = T.findIndex((t) => t.t === 'S' && t.name === 'ApplicationProgram');
  if (start < 0) throw new ConvertError('xmlInvalid', 'Kein ApplicationProgram-Element gefunden.');
  const bytes = procTok(T, start, appTable(), typeMaps(T, start)).bytes;
  const raw = md5(bytes);
  return { hash: base64Encode(raw), fingerprint: deriveApplicationProgramFingerprint(raw) };
}
