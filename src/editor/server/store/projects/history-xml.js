
import { ATTR_ORDER } from '../../../../shared/core/knxproj-write.js';

export const DEVICE_RUNTIME = ['CheckSums', 'LoadedImage', 'LastDownload', 'DownloadCounter', 'LastUsedAPDULength', 'ReadMaxAPDULength', 'ReadMaxRoutingAPDULength'];
export const LOADED_FLAGS = ['ApplicationProgramLoaded', 'CommunicationPartLoaded', 'IndividualAddressLoaded', 'MediumConfigLoaded', 'ParametersLoaded'];
export const SECURITY_RUNTIME = ['LoadedIPRoutingBackboneKey', 'LoadedDeviceAuthenticationCodeHash', 'LoadedDeviceManagementPasswordHash', 'LoadedToolKey', 'LoadedMasterSalt',
  'SequenceNumber', 'SequenceNumberTimestamp'];
const SERIAL = 'SerialNumber';
const NORM_DEVICE = [...DEVICE_RUNTIME, ...LOADED_FLAGS, SERIAL, 'LastModified'];

const ATTRS = '(?:[^>"\']|"[^"]*"|\'[^\']*\')*';
const instRe = () => new RegExp(`<DeviceInstance\\b${ATTRS}>`, 'g');
const secRe = () => new RegExp(`<Security\\b${ATTRS}>`, 'g');
const ipRe = () => new RegExp(`<IPConfig\\b${ATTRS}>`, 'g');
const BOM_RE = /^(?:ï»¿)+/;
const PI_LM_RE = /(<ProjectInformation\b[^>]*?) LastModified="[^"]*"/;

export const isInstallationFile = (name) => /(?:^|\/)\d+\.xml$/.test(name);
export const toText = (buf) => (buf ? buf.toString('latin1') : null);
export const toBytes = (text) => (text === null || text === undefined ? null : Buffer.from(text, 'latin1'));

const getAttr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const stripAttrs = (tag, names) => {
  let t = tag;
  for (const n of names) t = t.replace(new RegExp(`\\s${n}="[^"]*"`), '');
  return t;
};
function setAttrs(tag, edits, kind) {
  let t = tag;
  const order = ATTR_ORDER[kind] ?? [];
  for (const [name, value] of edits) {
    const rx = new RegExp(`(\\s)${name}="[^"]*"`);
    if (rx.test(t)) { t = value === null ? t.replace(rx, '') : t.replace(rx, (m, sp) => `${sp}${name}="${value}"`); continue; }
    if (value === null) continue;
    let prev = null;
    for (let i = order.indexOf(name) - 1; i >= 0; i--) { if (new RegExp(`\\s${order[i]}="`).test(t)) { prev = order[i]; break; } }
    if (prev) t = t.replace(new RegExp(`(\\s${prev}="[^"]*")`), (m) => `${m} ${name}="${value}"`);
    else t = t.replace(/(\s*\/?>)$/, (m) => ` ${name}="${value}"${m}`);
  }
  return t;
}

export function normText(text, installation) {
  let t = text.replace(BOM_RE, '');
  if (installation) {
    t = t.replace(instRe(), (tag) => stripAttrs(tag, NORM_DEVICE).replace(/\s+\/>$/, '/>'));
    t = t.replace(secRe(), (tag) => stripAttrs(tag, SECURITY_RUNTIME));
    t = t.replace(/<Security\s*\/>/g, '');
    t = t.replace(ipRe(), (tag) => (assignedIp(tag) ? stripAttrs(tag, ['IPAddress']) : tag));
    t = t.replace(/<IPConfig(?:\s+Assign="Auto")?\s*\/>/g, '');
    t = t.replace(new RegExp(`(<DeviceInstance\\b${ATTRS})><\\/DeviceInstance>`, 'g'), (m, open) => `${open.replace(/\s+$/, '')}/>`);
  } else t = t.replace(PI_LM_RE, '$1');
  return t.replace(/>\s+</g, '><').trim();
}

export function instancesOf(text) {
  const out = new Map();
  for (const m of text.matchAll(instRe())) {
    const id = getAttr(m[0], 'Id');
    if (!id) continue;
    const tagEnd = m.index + m[0].length;
    let end = tagEnd;
    if (!m[0].endsWith('/>')) {
      const close = text.indexOf('</DeviceInstance>', tagEnd);
      end = close < 0 ? text.length : close + '</DeviceInstance>'.length;
    }
    out.set(id, { tagStart: m.index, tagEnd, end });
  }
  return out;
}
const securityIn = (text, inst) => {
  const slice = text.slice(inst.tagEnd, inst.end);
  const m = secRe().exec(slice);
  return m ? { start: inst.tagEnd + m.index, end: inst.tagEnd + m.index + m[0].length, tag: m[0] } : null;
};
const normInstance = (text, inst) => normText(text.slice(inst.tagStart, inst.end), true);
const assignedIp = (tag) => getAttr(tag, 'Assign') !== 'Fixed';
const ipConfigIn = (text, inst) => {
  const slice = text.slice(inst.tagEnd, inst.end);
  const m = ipRe().exec(slice);
  return m ? { start: inst.tagEnd + m.index, end: inst.tagEnd + m.index + m[0].length, tag: m[0] } : null;
};

const flagOn = (v) => v === 'true' || v === '1';
function groupsReset(beforeText, i, afterText, j) {
  return flagOn(getAttr(beforeText.slice(i.tagStart, i.tagEnd), 'CommunicationPartLoaded')) && !flagOn(getAttr(afterText.slice(j.tagStart, j.tagEnd), 'CommunicationPartLoaded'));
}

export function changedInstances(beforeText, afterText, paramIds = null) {
  const b = instancesOf(beforeText);
  const a = instancesOf(afterText);
  const out = new Set();
  const mb = addressMap(beforeText);
  const ma = addressMap(afterText);
  for (const [id, i] of b) {
    const j = a.get(id);
    if (!j || normInstance(beforeText, i) !== normInstance(afterText, j) || addressOf(beforeText, i, mb) !== addressOf(afterText, j, ma) || groupsReset(beforeText, i, afterText, j)) {
      out.add(id);
      if (paramIds && j && partsChanged(beforeText, i, afterText, j, [mb, ma]).has('parameters')) paramIds.add(id);
    }
  }
  for (const id of a.keys()) if (!b.has(id)) out.add(id);
  return out;
}

const rangeOf = (text, inst, name) => {
  const m = new RegExp(`<${name}\\b${ATTRS}(?:/>|>[\\s\\S]*?</${name}>)`).exec(text.slice(inst.tagEnd, inst.end));
  return m ? m[0] : '';
};
const TOPO_RE = new RegExp(`<(\\/?)(Area|Line|Segment|UnassignedDevices|DeviceInstance)\\b(${ATTRS})>`, 'g');
export function addressMap(text) {
  const out = new Map();
  let area = null;
  let line = null;
  let segment = null;
  let unassigned = false;
  for (const m of text.matchAll(TOPO_RE)) {
    const closing = m[1] === '/';
    const selfClosing = m[3].endsWith('/');
    const tag = `<${m[2]}${m[3]}>`;
    switch (m[2]) {
      case 'Area': area = closing ? null : getAttr(tag, 'Address') ?? ''; line = null; segment = null; break;
      case 'Line': line = closing ? null : getAttr(tag, 'Address') ?? ''; segment = null; break;
      case 'Segment': segment = closing || selfClosing ? null : getAttr(tag, 'Id') ?? ''; break;
      case 'UnassignedDevices': unassigned = !closing && !selfClosing; break;
      default:
        if (!closing) out.set(m.index, unassigned ? null : `${area}.${line}.${getAttr(tag, 'Address')}.${segment ?? ''}`);
    }
  }
  return out;
}
const addressOf = (text, inst, map) => (map ?? addressMap(text)).get(inst.tagStart) ?? null;
const COM_NO_BUS = ['Text', 'FunctionText', 'Description', 'DatapointType', 'ChannelId'];
const COM_BARE = new Set(['Id', 'RefId', 'Puid']);
function comBusPart(range) {
  const bare = (tag) => [...tag.matchAll(/\s([\w:.-]+)="/g)].every((x) => COM_BARE.has(x[1]));
  const clean = range.replace(/<ComObjectInstanceRef\b(?:[^>"']|"[^"]*"|'[^']*')*>/g, (tag) => stripAttrs(tag, COM_NO_BUS));
  return clean
    .replace(/<ComObjectInstanceRef\b(?:[^>"']|"[^"]*"|'[^']*')*\/>/g, (m) => (bare(m) ? '' : m))
    .replace(/<ComObjectInstanceRef\b(?:[^>"']|"[^"]*"|'[^']*')*>\s*<\/ComObjectInstanceRef>/g, (m) => (bare(m) ? '' : m));
}
export function partsChanged(textA, instA, textB, instB, addrs = null) {
  const out = new Set();
  if (!instA || !instB) return new Set(['address', 'application', 'parameters', 'groups', 'config']);
  const tagA = textA.slice(instA.tagStart, instA.tagEnd);
  const tagB = textB.slice(instB.tagStart, instB.tagEnd);
  if (addressOf(textA, instA, addrs?.[0]) !== addressOf(textB, instB, addrs?.[1])) out.add('address');
  if (getAttr(tagA, 'ProductRefId') !== getAttr(tagB, 'ProductRefId') || getAttr(tagA, 'Hardware2ProgramRefId') !== getAttr(tagB, 'Hardware2ProgramRefId')) for (const k of ['application', 'parameters', 'groups']) out.add(k);
  const norm = (names, text, inst) => normText(names.map((n) => rangeOf(text, inst, n)).join(''), true);
  if (norm(['ParameterInstanceRefs'], textA, instA) !== norm(['ParameterInstanceRefs'], textB, instB)) out.add('parameters');
  const normCom = (text, inst) => normText(comBusPart(rangeOf(text, inst, 'ComObjectInstanceRefs')), true);
  if (normCom(textA, instA) !== normCom(textB, instB)) out.add('groups');
  const cfg = ['Security', 'IPConfig', 'BusInterfaces', 'RfFastAckSlots'];
  if (norm(cfg, textA, instA) !== norm(cfg, textB, instB)) out.add('config');
  return out;
}
const FLAG_PART = { ApplicationProgramLoaded: 'application', CommunicationPartLoaded: 'groups', IndividualAddressLoaded: 'address', MediumConfigLoaded: 'config', ParametersLoaded: 'parameters' };

export function carryRuntime({ target, current, expected, before, after, restoreFlags = false }) {
  const T = instancesOf(target);
  const C = instancesOf(current);
  const E = instancesOf(expected);
  const B = instancesOf(before);
  const A = instancesOf(after);
  const edits = [];
  const addrT = addressMap(target);
  const addrE = addressMap(expected);
  for (const [id, t] of T) {
    const c = C.get(id);
    if (!c) continue;
    const e = E.get(id);
    const tagT = target.slice(t.tagStart, t.tagEnd);
    const tagC = current.slice(c.tagStart, c.tagEnd);
    const changedDevice = !e || normInstance(target, t) !== normInstance(expected, e);
    const sets = DEVICE_RUNTIME.map((n) => [n, getAttr(tagC, n)]);
    const b = B.get(id);
    const a = A.get(id);
    const serialChanged = !!b && !!a && getAttr(before.slice(b.tagStart, b.tagEnd), SERIAL) !== getAttr(after.slice(a.tagStart, a.tagEnd), SERIAL);
    if (!serialChanged) sets.push([SERIAL, getAttr(tagC, SERIAL)]);
    const addrs = [addrT, addrE];
    const parts = changedDevice ? partsChanged(target, t, expected, e, addrs) : new Set();
    if (e && addressOf(target, t, addrT) !== addressOf(expected, e, addrE)) parts.add('address');
    if (b && a && groupsReset(before, b, after, a)) parts.add('groups');
    for (const n of LOADED_FLAGS) sets.push([n, !parts.has(FLAG_PART[n]) ? getAttr(tagC, n) : restoreFlags ? getAttr(tagT, n) : null]);
    let newTag = setAttrs(tagT, sets, 'DeviceInstance');
    const secT = securityIn(target, t);
    const secC = securityIn(current, c);
    const ipT = ipConfigIn(target, t);
    const ipC = ipConfigIn(current, c);
    const ipNew = !ipT && ipC && assignedIp(ipC.tag) && getAttr(ipC.tag, 'IPAddress') !== null
      ? setAttrs('<IPConfig/>', [['Assign', 'Auto'], ['IPAddress', getAttr(ipC.tag, 'IPAddress')]], 'IPConfig') : '';
    const secNew = !secT && secC && SECURITY_RUNTIME.some((n) => getAttr(secC.tag, n) !== null)
      ? setAttrs('<Security/>', SECURITY_RUNTIME.map((n) => [n, getAttr(secC.tag, n)]), 'Security') : '';
    if (ipNew || secNew) {
      if (tagT.endsWith('/>')) newTag = `${newTag.replace(/\s*\/>$/, '>')}${ipNew}${secNew}</DeviceInstance>`;
      else {
        const body = target.slice(t.tagEnd, t.end);
        const at = (re) => { const m = re.exec(body); return m ? m.index : body.lastIndexOf('</DeviceInstance>') >= 0 ? body.lastIndexOf('</DeviceInstance>') : body.length; };
        const secPos = t.tagEnd + at(/<(?:BusInterfaces|RfFastAckSlots)\b/);
        const ipPos = t.tagEnd + at(/<(?:Security|BusInterfaces|RfFastAckSlots)\b/);
        if (ipNew && secNew) edits.push({ start: secPos, end: secPos, text: ipNew + secNew });
        else if (ipNew) edits.push({ start: ipPos, end: ipPos, text: ipNew });
        else edits.push({ start: secPos, end: secPos, text: secNew });
      }
    }
    if (newTag !== tagT) edits.push({ start: t.tagStart, end: t.tagEnd, text: newTag });
    if (secT) {
      const sec = SECURITY_RUNTIME.map((n) => [n, secC ? getAttr(secC.tag, n) : null]);
      const newSec = setAttrs(secT.tag, sec, 'Security');
      if (newSec !== secT.tag) edits.push({ start: secT.start, end: secT.end, text: newSec });
    }
    if (ipT && ipC && assignedIp(ipT.tag) && assignedIp(ipC.tag)) {
      const newIp = setAttrs(ipT.tag, [['IPAddress', getAttr(ipC.tag, 'IPAddress')]], 'IPConfig');
      if (newIp !== ipT.tag) edits.push({ start: ipT.start, end: ipT.end, text: newIp });
    }
  }
  let text = target;
  for (const ed of edits.sort((x, y) => y.start - x.start)) text = text.slice(0, ed.start) + ed.text + text.slice(ed.end);
  return { text };
}
