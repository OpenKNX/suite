import { encodeDpt, decodeDpt, dptCodable } from '../../core/dpt-codec.js';
import { telegramValue } from '../../core/group-monitor.js';
import { dptInfo, dptRange, fitsApci, specDpts } from '../../../shared/core/dpt-spec.js';
import { ToolError, dptOut } from './ids.js';

const ONOFF = new Map([['on', 1], ['off', 0], ['true', 1], ['false', 0]]);
const SCENE_MAINS = new Set([17, 18, 26]);
const hex = (bytes) => [...bytes].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const firstId = (dpt) => String(dpt ?? '').trim().split(/\s+/)[0] || null;
const isObj = (v) => v !== null && typeof v === 'object';

function shiftScene(dpt, value, by) {
  if (!SCENE_MAINS.has(dptInfo(firstId(dpt))?.main)) return value;
  if (typeof value === 'number') return value + by;
  return isObj(value) && typeof value.scene === 'number' ? { ...value, scene: value.scene + by } : value;
}
export const sceneIn = (dpt, value) => shiftScene(dpt, value, -1);
export const sceneOut = (dpt, value) => shiftScene(dpt, value, 1);

export function dptExample(dpt) {
  const id = firstId(dpt);
  if (!id || !dptCodable(id)) return null;
  for (let n = 1; n <= 16; n++) {
    for (const last of [15, 7, 3, 1, 0]) for (const before of n > 1 ? [1, 0] : [1]) {
      const data = Array(n).fill(1);
      if (n > 1) data[n - 2] = before;
      data[n - 1] = last;
      const d = decodeDpt(id, data);
      if (!d || d.error || !isObj(d.value)) continue;
      const e = encodeDpt(id, d.value);
      if (e && !e.error && hex(e.bytes) === hex(data)) return JSON.stringify(sceneOut(id, d.value));
    }
  }
  return null;
}

export function dptExampleList() {
  const mains = new Map();
  for (const { number } of specDpts()) {
    const main = number.split('.')[0];
    if (mains.has(main)) continue;
    const json = dptExample(number);
    if (json) mains.set(main, `${number} ${json}`);
  }
  return [...mains.values()].join(', ');
}

const exampleHint = (id) => { const json = dptExample(id); return json ? `; example: ${json}` : ''; };

function parseInput(id, info, text, names) {
  const s = text.trim();
  if (/^A/.test(info.format)) return text;
  if (s.startsWith('{')) {
    try { return sceneIn(id, JSON.parse(s)); } catch { throw new ToolError(`Invalid value: ${JSON.stringify(s)} is not a JSON object${exampleHint(id)}.`); }
  }
  const low = s.toLowerCase();
  const named = names?.find((v) => String(v.text ?? '').toLowerCase() === low);
  if (named) return named.value;
  if (info.bits === 1 && ONOFF.has(low)) return ONOFF.get(low);
  if (info.main === 10) {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
    if (m) return { day: 0, hour: Number(m[1]), minute: Number(m[2]), second: Number(m[3] ?? 0) };
  }
  if (info.main === 11) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }
  const unit = (info.unit && low.endsWith(info.unit.toLowerCase()) ? s.slice(0, -info.unit.length) : s).trim();
  if (info.format === 'V64' && /^[+-]?\d+$/.test(unit)) return BigInt(unit);
  const n = Number(unit.replace(/^([+-]?\d+),(\d+)$/, '$1.$2'));
  if (unit === '' || !Number.isFinite(n)) {
    const example = exampleHint(id);
    throw new ToolError(`Invalid value ${JSON.stringify(s)} for datapoint type ${info.number}: expected ${info.bits === 1 ? '"on", "off", 1 or 0' : example ? 'a JSON object' : 'a number'}${example}${names?.length ? `; named values: ${names.slice(0, 20).map((v) => JSON.stringify(v.text)).join(', ')}` : ''}.`);
  }
  return sceneIn(id, n);
}

function writable(dpt) {
  const id = firstId(dpt);
  if (!id) throw new ToolError('The group address has no datapoint type, so no value can be written. Set the datapoint type in the editor first.');
  const info = dptInfo(id);
  if (!info || !dptCodable(id)) throw new ToolError(`Datapoint type ${dptOut(id)} is not supported for writing.`);
  return { id, info };
}

function parseAndEncode(dpt, text, names) {
  const { id, info } = writable(dpt);
  const value = parseInput(id, info, text, names);
  const r = encodeDpt(id, value);
  if (!r || r.error) {
    const range = dptRange(id);
    const span = SCENE_MAINS.has(info.main) ? 'scene 1 to 64' : range && range.min !== null ? `${range.min} to ${range.max}${range.unit ? ` ${range.unit}` : ''}` : null;
    throw new ToolError(`Invalid value ${JSON.stringify(text)} for datapoint type ${info.number}${r?.error === 'range' ? ': out of range' : ''}${span ? ` (allowed: ${span})` : ''}${exampleHint(id)}.`);
  }
  return { value, r };
}

export const parseValue = (dpt, text, names = null) => parseAndEncode(dpt, text, names).value;

export function encodeValue(dpt, text, names = null) {
  const { r } = parseAndEncode(dpt, text, names);
  return { data: [...r.bytes], small: fitsApci(r.bits) };
}

const two = (n) => String(n).padStart(2, '0');
const jsonOf = (id, value) => { const v = sceneOut(id, value); return isObj(v) ? JSON.stringify(v) : String(v); };

export function valueOut(dpt, data, names = null) {
  const id = firstId(dpt);
  const d = id ? decodeDpt(id, data) : null;
  if (!d || d.error) return {};
  if (typeof d.value === 'string') return { value: d.value };
  const info = dptInfo(id);
  const text = info.main === 17 ? d.text : telegramValue({ service: 'response', data }, id, names, 'en').text;
  const candidates = [text];
  if (info.main === 10) candidates.push(`${two(d.value.hour)}:${two(d.value.minute)}:${two(d.value.second)}`);
  if (info.main === 11) candidates.push(`${d.value.year}-${two(d.value.month)}-${two(d.value.day)}`);
  const same = (s) => { try { return hex(encodeValue(id, s, names).data) === hex(data); } catch { return false; } };
  const value = candidates.find(same) ?? jsonOf(id, d.value);
  return { value, ...(text && text !== value && { display: text }) };
}

export const readValue = (dpt, value, names = null) => ({ ...valueOut(dpt, value.data, names), raw: hex(value.data) });
