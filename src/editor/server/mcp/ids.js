import { walkGa, gaNumber, gaStyleOf } from '../../../shared/core/group-addresses.js';
import { gaText } from '../../../shared/core/knxproj-read.js';
import { dptParts, dptNumber } from '../../../shared/core/dpt.js';
import { ToolError } from '../../../shared/server/mcp/protocol.js';

export const LOCKED = 'The project is locked. Ask the user to open it in the editor.';
export const LOCKED_CAN = 'The project is locked. Open it with editor_project_open and the password from the user, or ask the user to open it in the editor.';
export const NOT_OPEN = 'The project is not open. Ask the user to open it in the editor.';
export const NOT_OPEN_CAN = 'The project is not open. Open it with editor_project_open (encrypted projects need the password from the user), or ask the user to open it in the editor.';

export { ToolError };
const UNTRUSTED = { untrusted: true };

const CANDIDATES_MAX = 20;
const quote = (s) => JSON.stringify(String(s ?? ''));

export function parsePa(text) {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{1,3})\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  const [area, line, device] = m.slice(1).map(Number);
  return area <= 15 && line <= 15 && device <= 255 ? { area, line, device } : null;
}
export function parseLine(text) {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  const [area, line] = m.slice(1).map(Number);
  return area <= 15 && line <= 15 ? { area, line } : null;
}
export function parseArea(text) {
  const m = /^\s*(\d{1,2})\s*$/.exec(String(text ?? ''));
  return m && Number(m[1]) <= 15 ? Number(m[1]) : null;
}
export function paParts(address) {
  const p = parsePa(address);
  return p ? [p.area, p.line, p.device] : null;
}

export function gaEntries(tree) {
  const style = gaStyleOf(tree);
  const out = [];
  const add = (node, number, path) => out.push({
    id: node.id, number, text: gaText(number, style), name: node.name ?? '', dpt: node.dpt ?? '', description: node.description ?? '', central: node.central === true, path,
  });
  walkGa(tree, (node, level, main, middle, chain) => {
    if (level !== 'ga') return;
    if (style === 'Free') add(node, Number(node.address), (chain ?? []).map((r) => r?.name ?? ''));
    else add(node, gaNumber(main, middle, node), [main?.name ?? '', ...(middle ? [middle.name ?? ''] : [])]);
  });
  return out;
}

export const NOTATIONS = 'any of the three notations of the same address: "1/2/3" (three-level), "1/515" (two-level) or "2563" (free)';
export function gaNumberOf(text) {
  const s = String(text ?? '').trim();
  let m = /^(\d{1,2})\/(\d)\/(\d{1,3})$/.exec(s);
  if (m) { const [a, b, c] = m.slice(1).map(Number); return a <= 31 && b <= 7 && c <= 255 ? (a << 11) | (b << 8) | c : null; }
  m = /^(\d{1,2})\/(\d{1,4})$/.exec(s);
  if (m) { const [a, b] = m.slice(1).map(Number); return a <= 31 && b <= 2047 ? (a << 11) | b : null; }
  m = /^(\d{1,5})$/.exec(s);
  if (m) { const n = Number(m[1]); return n <= 65535 ? n : null; }
  return null;
}

export function gaRange(tree, text, instead = 'search') {
  const style = gaStyleOf(tree);
  if (style === 'Free') throw new ToolError(`The project uses the free group address style; the range filter is not available. Use ${instead} instead.`);
  const m = /^\s*(\d{1,2})(?:\/(\d{1,4}))?\s*$/.exec(String(text ?? ''));
  const main = m ? Number(m[1]) : null;
  const mid = m?.[2] === undefined ? null : Number(m[2]);
  if (!m || main > 31 || (mid !== null && (style !== 'ThreeLevel' || mid > 7))) throw new ToolError(`Invalid range ${quote(text)}: use a main group ("1")${style === 'ThreeLevel' ? ' or a middle group ("1/2")' : ''}.`);
  return (n) => (n >> 11) === main && (mid === null || ((n >> 8) & 7) === mid);
}

const gaCandidate = (e) => `${e.text} ${quote(e.name)}`;
export function resolveGa(entries, text) {
  const n = gaNumberOf(text);
  if (n === null) throw new ToolError(`Invalid group address ${quote(text)}: use ${NOTATIONS}.`);
  const hits = entries.filter((e) => e.number === n);
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new ToolError(`Group address ${quote(text)} not found in the project. Use editor_ga_list to find group addresses.`);
  throw new ToolError(`Group address ${quote(text)} exists ${hits.length} times in the project; candidates: ${hits.slice(0, CANDIDATES_MAX).map(gaCandidate).join(', ')}.`, UNTRUSTED);
}

const deviceCandidate = (d) => `${d.address || '(no address)'} ${quote(d.name)}`;
export function resolveDevice(devices, text) {
  const s = String(text ?? '').trim();
  if (!s) throw new ToolError('A device is required: individual address like "1.1.5" or the device name.');
  const many = (hits, how) => new ToolError(`Device ${quote(s)} is ambiguous (${hits.length} devices with this ${how}); candidates: ${hits.slice(0, CANDIDATES_MAX).map(deviceCandidate).join(', ')}. Use the individual address of the device.`, UNTRUSTED);
  const pa = parsePa(s);
  if (pa) {
    const hits = devices.filter((d) => { const p = parsePa(d.address); return p && p.area === pa.area && p.line === pa.line && p.device === pa.device; });
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw many(hits, 'individual address');
    throw new ToolError(`No device with the individual address ${quote(s)} in the project. Use editor_device_list to find devices.`);
  }
  for (const same of [(d) => d.name === s, (d) => String(d.name ?? '').toLowerCase() === s.toLowerCase()]) {
    const hits = devices.filter(same);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw many(hits, 'name');
  }
  const byId = devices.find((d) => d.id === s);
  if (byId) return byId;
  throw new ToolError(`Device ${quote(s)} not found: use the individual address (e.g. "1.1.5") or the exact device name. Use editor_device_list to find devices.`);
}

const comCandidate = (c) => `${c.number ?? '?'} ${quote(c.name)}${c.channel ? ` (${c.channel})` : ''}`;
export function resolveCom(coms, text) {
  const s = String(text ?? '').trim();
  if (/^\d{1,5}$/.test(s)) {
    const hits = coms.filter((c) => c.number === Number(s));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new ToolError(`Group object number ${s} is ambiguous; candidates: ${hits.slice(0, CANDIDATES_MAX).map(comCandidate).join(', ')}.`, UNTRUSTED);
    throw new ToolError(`The device has no visible group object with number ${s}.`);
  }
  const low = s.toLowerCase();
  const hits = coms.filter((c) => String(c.name ?? '').toLowerCase() === low);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new ToolError(`Group object ${quote(s)} is ambiguous (${hits.length} with this name); candidates: ${hits.slice(0, CANDIDATES_MAX).map(comCandidate).join(', ')}. Use the group object number.`, UNTRUSTED);
  throw new ToolError(`Group object ${quote(s)} not found: use the group object number.`);
}

export function dptOut(id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  return id.trim().split(/\s+/).map((x) => { const p = dptParts(x); if (!p) return x; return p.length === 1 ? `${p[0]}.*` : dptNumber(p[0], p[1]); }).join(', ');
}

export function areaLines(a, hasDevices = () => false) {
  const main = a.address === 0 || Boolean(a.ets?.line) || hasDevices(`${a.address}.0`);
  return [...(main ? [{ address: 0, node: a }] : []), ...(a.lines ?? []).map((l) => ({ address: l.address, node: l }))];
}

export function findTopologyLine(areas, { area, line }) {
  const a = (areas ?? []).find((x) => x.address === area);
  if (!a) return null;
  const node = line === 0 ? a : a.lines?.find((x) => x.address === line);
  return node ? { area: a, node } : null;
}
