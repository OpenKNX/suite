import { ToolError } from '../../bridge/server-mcp.mjs';
import { encodeF16, F16_MIN, F16_MAX } from '../../bridge/editor-core.mjs';

export const SUPPORTED_DPTS = '1.x, 2.x, 3.x, 5.x, 6.x, 7.x (not 7.002-7.007), 8.x (not 8.002-8.010), 9.x, 12.x, 13.x, 14.x, 16.000, 16.001, 17.001, 20.x';
const RAW_MAX = 14;

const fail = (text) => { throw new ToolError(text); };
const unsupported = (dpt) => fail(`Datapoint type ${JSON.stringify(dpt)} is not supported (supported: ${SUPPORTED_DPTS}); use raw instead.`);

function number(value) {
  const n = Number(value.trim().replace(/^([+-]?\d+),(\d+)$/, '$1.$2'));
  if (value.trim() === '' || !Number.isFinite(n)) fail(`Invalid value ${JSON.stringify(value)}: expected a number.`);
  return n;
}
function inRange(n, min, max, whole = true) {
  if (n < min || n > max || (whole && !Number.isInteger(n))) fail(`Value ${n} is out of range (${min} to ${max}${whole ? ', whole numbers' : ''}).`);
  return n;
}
const bytes = (size, write) => { const b = Buffer.alloc(size); write(b); return { data: [...b], small: false }; };
const small = (v) => ({ data: [v], small: true });

function byDpt(dpt, value) {
  const m = /^(\d{1,3})(?:\.(\d{1,3}))?$/.exec(dpt.trim());
  if (!m) unsupported(dpt);
  const main = Number(m[1]);
  const sub = m[2] === undefined ? null : Number(m[2]);
  const int = (min, max) => inRange(number(value), min, max);
  switch (main) {
    case 1: {
      const v = { on: 1, off: 0, true: 1, false: 0, 1: 1, 0: 0 }[value.trim().toLowerCase()];
      if (v === undefined) fail('A 1 bit value is "on", "off", 1 or 0.');
      return small(v);
    }
    case 2: return small(int(0, 3));
    case 3: return small(int(0, 15));
    case 5: {
      const scale = sub === 1 ? 100 : sub === 3 ? 360 : null;
      const v = scale ? Math.round((inRange(number(value), 0, scale, false) * 255) / scale) : int(0, 255);
      return bytes(1, (b) => b.writeUInt8(v));
    }
    case 6: { const v = int(-128, 127); return bytes(1, (b) => b.writeInt8(v)); }
    case 7: { if (sub >= 2 && sub <= 7) unsupported(dpt); const v = int(0, 65535); return bytes(2, (b) => b.writeUInt16BE(v)); }
    case 8: { if (sub >= 2 && sub <= 10) unsupported(dpt); const v = int(-32768, 32767); return bytes(2, (b) => b.writeInt16BE(v)); }
    case 9: { const v = inRange(number(value), F16_MIN, F16_MAX, false); return bytes(2, (b) => b.writeUInt16BE(encodeF16(v))); }
    case 12: { const v = int(0, 4294967295); return bytes(4, (b) => b.writeUInt32BE(v)); }
    case 13: { const v = int(-2147483648, 2147483647); return bytes(4, (b) => b.writeInt32BE(v)); }
    case 14: { const v = number(value); return bytes(4, (b) => b.writeFloatBE(v)); }
    case 16: {
      if (sub !== 0 && sub !== 1) unsupported(dpt);
      const max = sub === 0 ? 0x7f : 0xff;
      if (value.length > RAW_MAX || [...value].some((c) => c.codePointAt(0) > max)) fail(`A ${dpt} text has at most ${RAW_MAX} ${sub === 0 ? 'ASCII' : 'Latin-1'} characters.`);
      return bytes(RAW_MAX, (b) => b.write(value, 'latin1'));
    }
    case 17: { const v = int(1, 64) - 1; return bytes(1, (b) => b.writeUInt8(v)); }
    case 20: { const v = int(0, 255); return bytes(1, (b) => b.writeUInt8(v)); }
    default: return unsupported(dpt);
  }
}

export function encodeGroupValue({ dpt, value, raw, short = false }) {
  if (raw !== undefined) {
    if (dpt !== undefined || value !== undefined) fail('Give either dpt and value, or raw.');
    const hex = raw.replace(/\s+/g, '');
    if (!/^(?:[0-9a-fA-F]{2}){1,14}$/.test(hex)) fail(`raw must be 1 to ${RAW_MAX} octets in hex, e.g. "0c 1a".`);
    const data = [...Buffer.from(hex, 'hex')];
    if (short && (data.length !== 1 || data[0] > 0x3f)) fail('short needs exactly one octet between 00 and 3f.');
    return { data, small: short };
  }
  if (dpt === undefined || value === undefined) fail('Give either dpt and value, or raw.');
  if (short) fail('short only applies to raw.');
  return byDpt(dpt, value);
}
