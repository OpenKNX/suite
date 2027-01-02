import { aesCtrLe, zipCryptoEncrypt, KnxprojFileError, cp437Encode } from './knxproj-container.js';
import { N_ } from './i18n.js';

const DOS_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1;
const DOS_TIME = 0;
function dosStamp(date) {
  const y = date instanceof Date ? date.getFullYear() : NaN;
  if (!(y >= 1980 && y <= 2107)) return [DOS_DATE, DOS_TIME];
  return [((y - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(), (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)];
}
const UTF8 = 0x800;
const ENCRYPTED = 0x1;
const MAX32 = 0xffffffff;
const AES_EXTRA = 0x9901;
const MAX_ENTRIES = 0xffff;
const ZIP64_EXTRA = 0x0001;

const tooLargeEntry = (name) => new KnxprojFileError('exportTooLarge', N_('Der Export ist zu groß für das ZIP-Format (höchstens 4 GiB; ZIP64 wird nicht unterstützt) – Eintrag „{name}“.'), { name });
const tooLargeArchive = () => new KnxprojFileError('exportTooLarge', N_('Der Export hat zu viele Dateien oder ist zu groß für das ZIP-Format (höchstens 65 535 Einträge und 4 GiB; ZIP64 wird nicht unterstützt).'));

export function withFolderEntries(entries) {
  const have = new Set(entries.filter((e) => e.name.endsWith('/')).map((e) => e.name));
  const out = [];
  for (const e of entries) {
    const parts = e.name.split('/');
    for (let i = 1; i < parts.length; i++) {
      const d = `${parts.slice(0, i).join('/')}/`;
      if (!have.has(d)) { have.add(d); out.push({ name: d, ...(e.cp437 && { cp437: true }) }); }
    }
    out.push(e);
  }
  return out;
}

const toU8 = (x) => (x instanceof Uint8Array ? x : typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x ?? 0));

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function encryptAes(codec, compressed, password, salt) {
  const d = codec.pbkdf2(password, salt, 1000, 66, 'sha1');
  const cipher = aesCtrLe(codec, d.subarray(0, 32), compressed);
  const mac = codec.hmacSha1(d.subarray(32, 64), cipher).subarray(0, 10);
  return concat([salt, d.subarray(64, 66), cipher, mac]);
}

function aesExtra(method) {
  const x = new Uint8Array(11);
  const v = new DataView(x.buffer);
  v.setUint16(0, AES_EXTRA, true);
  v.setUint16(2, 7, true);
  v.setUint16(4, 1, true);
  x[6] = 0x41; x[7] = 0x45;
  x[8] = 3;
  v.setUint16(9, method, true);
  return x;
}

function zip64Extra(offset) {
  const x = new Uint8Array(12);
  const v = new DataView(x.buffer);
  v.setUint16(0, ZIP64_EXTRA, true);
  v.setUint16(2, 8, true);
  v.setBigUint64(4, BigInt(offset), true);
  return x;
}

export function zipEndRecords({ count, cdSize, cdOffset, noteLength = 0, zip64 = false }) {
  const bigCount = zip64 && count >= MAX_ENTRIES;
  const bigSize = zip64 && cdSize >= MAX32;
  const bigOffset = zip64 && cdOffset >= MAX32;
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, bigCount ? MAX_ENTRIES : count, true);
  ev.setUint16(10, bigCount ? MAX_ENTRIES : count, true);
  ev.setUint32(12, bigSize ? MAX32 : cdSize, true);
  ev.setUint32(16, bigOffset ? MAX32 : cdOffset, true);
  ev.setUint16(20, noteLength, true);
  if (!bigCount && !bigSize && !bigOffset) return [end];
  const rec = new Uint8Array(56);
  const rv = new DataView(rec.buffer);
  rv.setUint32(0, 0x06064b50, true);
  rv.setBigUint64(4, 44n, true);
  rv.setUint16(12, 45, true);
  rv.setUint16(14, 45, true);
  rv.setBigUint64(24, BigInt(count), true);
  rv.setBigUint64(32, BigInt(count), true);
  rv.setBigUint64(40, BigInt(cdSize), true);
  rv.setBigUint64(48, BigInt(cdOffset), true);
  const loc = new Uint8Array(20);
  const lv = new DataView(loc.buffer);
  lv.setUint32(0, 0x07064b50, true);
  lv.setBigUint64(8, BigInt(cdOffset + cdSize), true);
  lv.setUint32(16, 1, true);
  return [rec, loc, end];
}

export function* writeZipSteps(entries, { password = null, salt = null, codec = null, date = null, zipCrypto = false, comment = null, onPart = null, zip64 = false, startOffset = 0 } = {}) {
  const [dosDate, dosTime] = dosStamp(date);
  if (!zip64 && entries.length > MAX_ENTRIES) throw tooLargeArchive();
  if (password !== null && !(password instanceof Uint8Array)) throw new Error('writeZip: Passwort muss als Bytes übergeben werden');
  const parts = [];
  const central = [];
  const seen = new Set();
  let offset = startOffset;
  for (const e of entries) {
    if (!e?.name || seen.has(e.name)) throw new Error(`ZIP-Eintrag fehlt oder doppelt: ${e?.name}`);
    seen.add(e.name);
    const isDir = e.name.endsWith('/');
    let method, crc, size, data;
    if (isDir) {
      method = 0; crc = 0; size = 0; data = new Uint8Array(0);
    } else if (e.raw) {
      ({ method, crc, size, data } = typeof e.raw === 'function' ? e.raw() : e.raw);
      if (method !== 0 && method !== 8) throw new Error(`Rohdaten mit Methode ${method} nicht übernehmbar: ${e.name}`);
    } else {
      const plain = toU8(e.data ?? '');
      method = 8;
      crc = codec.crc32(plain) >>> 0;
      size = plain.length;
      data = codec.deflateRaw(plain);
    }
    const legacy = e.cp437 ? cp437Encode(e.name) : null;
    let flags = legacy ? 0 : UTF8;
    let extra = new Uint8Array(0);
    if (password && !isDir && zipCrypto) {
      data = zipCryptoEncrypt(data, password, salt ? toU8(salt(e.name)) : codec.randomBytes(16), crc);
      flags |= ENCRYPTED;
    } else if (password && !isDir) {
      data = encryptAes(codec, data, password, salt ? toU8(salt(e.name)) : codec.randomBytes(16));
      extra = aesExtra(method);
      method = 99;
      flags |= ENCRYPTED;
    }
    if (zip64 ? size >= MAX32 || data.length >= MAX32 : size > MAX32 || data.length > MAX32 || offset > MAX32) throw tooLargeEntry(e.name);
    const farAway = zip64 && offset >= MAX32;
    const version = method === 99 ? 51 : farAway ? 45 : 20;
    const cenExtra = farAway ? concat([zip64Extra(offset), extra]) : extra;
    const name = legacy ?? new TextEncoder().encode(e.name);
    const local = new Uint8Array(30);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, version, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc >>> 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, extra.length, true);
    if (onPart) { onPart(local); onPart(name); onPart(extra); onPart(data); } else parts.push(local, name, extra, data);

    const cen = new Uint8Array(46);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, version, true);
    cv.setUint16(6, version, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc >>> 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, cenExtra.length, true);
    cv.setUint32(38, isDir ? 0x10 : 0, true);
    cv.setUint32(42, farAway ? MAX32 : offset, true);
    central.push(cen, name, cenExtra);
    offset += 30 + name.length + extra.length + data.length;
    yield;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0);
  if (!zip64 && (offset > MAX32 || entries.length > MAX_ENTRIES)) throw tooLargeArchive();
  const note = comment === null || comment === undefined || comment === '' ? new Uint8Array(0) : toU8(typeof comment === 'string' ? new TextEncoder().encode(comment) : comment);
  if (note.length > 0xffff) throw new Error('ZIP-Kommentar zu lang');
  const end = zipEndRecords({ count: entries.length, cdSize, cdOffset: offset, noteLength: note.length, zip64 });
  if (onPart) { for (const c of central) onPart(c); for (const c of end) onPart(c); onPart(note); return null; }
  return concat([...parts, ...central, ...end, note]);
}

export function writeZip(entries, opts = {}) {
  const it = writeZipSteps(entries, opts);
  let r;
  while (!(r = it.next()).done);
  return r.value;
}
