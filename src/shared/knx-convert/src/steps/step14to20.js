import { parseXml, child, writeXml } from '../xml.js';
import { schemaOfXml, ETS6_HEAD } from '../schema.js';
import { setRoot, emptyReport, recomputeProductHashes, recomputeHardware2ProgramHashes } from './step20to21.js';

const FROM = 14;
const TO = 20;
const RF_ATTRS = ['RFRxCapabilities', 'RFTxCapabilities'];
const REF_ATTRS = ['HelpFile', 'ContextHelpFile', 'IconFile'];
const HARDWARE_OLD = ['RFDeviceMode', 'RuntimeUnidirectional'];

const walk = (e, fn) => { fn(e); for (const c of e.children) walk(c, fn); };
const unchanged = (text) => ({ text, changed: false, report: emptyReport() });
const headOf = (ctx) => (ctx.options?.head === undefined ? ETS6_HEAD : ctx.options.head);
const counter = () => { const m = new Map(); return { add: (k, n = 1) => m.set(k, (m.get(k) ?? 0) + n), entries: () => [...m] }; };

const relGa = (id) => String(id).replace(/^P-[^_]+_/, '');
const relRef = (id) => String(id).replace(/^M-[^_]+_A-[^_]+_/, '');

function installation(text, ctx) {
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  const dropped = counter();
  const moved = counter();
  setRoot(knx, TO, headOf(ctx));
  walk(knx, (e) => {
    if (e.name === 'Installation') {
      const n = e.children.length;
      e.children = e.children.filter((c) => c.name !== 'BusAccess');
      if (e.children.length !== n) dropped.add('Installation/BusAccess', n - e.children.length);
    }
    if (e.name === 'DeviceInstance') {
      const attrs = {};
      let had = false;
      for (const [k, v] of Object.entries(e.attrs)) {
        if (k === 'IsCommunicationObjectVisibilityCalculated') { attrs.IsActivityCalculated = 'false'; had = true; dropped.add(`DeviceInstance/${k}`); } else attrs[k] = v;
      }
      if (!had) attrs.IsActivityCalculated = 'false';
      moved.add('IsActivityCalculated');
      e.attrs = attrs;
    }
    if (e.name === 'ComObjectInstanceRef') {
      if (e.attrs.RefId !== undefined) e.attrs.RefId = relRef(e.attrs.RefId);
      if (e.attrs.IsActive !== undefined) { delete e.attrs.IsActive; dropped.add('ComObjectInstanceRef/IsActive'); }
      const conn = child(e, 'Connectors');
      if (conn) {
        const sends = conn.children.filter((c) => c.name === 'Send' && c.attrs.GroupAddressRefId);
        const recvs = conn.children.filter((c) => c.name === 'Receive' && c.attrs.GroupAddressRefId);
        const links = [...sends, ...recvs].map((c) => relGa(c.attrs.GroupAddressRefId));
        const acks = sends.filter((c) => c.attrs.Acknowledge === 'true').map((c) => relGa(c.attrs.GroupAddressRefId));
        e.children = e.children.filter((c) => c !== conn);
        if (links.length) { e.attrs.Links = links.join(' '); moved.add('Links'); }
        if (acks.length) { e.attrs.Acknowledges = acks.join(' '); moved.add('Acknowledges'); }
      }
    }
  });
  for (const [k, count] of dropped.entries()) { const [element, attribute] = k.split('/'); report.dropped.push({ element, attribute, count }); }
  for (const [attribute, count] of moved.entries()) report.moved.push({ attribute, count });
  return { text: writeXml(knx), changed: true, report };
}

function project(text, ctx = {}) {
  if (schemaOfXml(text) !== FROM) return unchanged(text);
  if (ctx.role === 'project') {
    const knx = child(parseXml(text), 'KNX');
    setRoot(knx, TO, headOf(ctx));
    return { text: writeXml(knx), changed: true, report: emptyReport() };
  }
  return installation(text, ctx);
}

function product(text, ctx = {}) {
  if (schemaOfXml(text) !== FROM) return unchanged(text);
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  const moved = counter();
  const refs = counter();
  const hw = counter();
  let apps = 0;
  let hashComputed = 0;
  let h2pComputed = 0;
  let h2pSkipped = 0;
  setRoot(knx, TO, headOf(ctx));
  walk(knx, (e) => {
    if (e.text) e.text = e.text.replace(/\r\n/g, '\n');
    for (const t of e.texts ?? []) t.text = t.text.replace(/\r\n/g, '\n');
    if (e.name === 'Hardware' && e.attrs.Id !== undefined) {
      for (const a of RF_ATTRS) if (e.attrs[a] === undefined) { e.attrs[a] = 'Ready'; moved.add(a); }
      for (const a of HARDWARE_OLD) if (e.attrs[a] !== undefined) { if (e.attrs[a] === '') delete e.attrs[a]; else hw.add(a); }
      hashComputed += recomputeProductHashes(e);
      const h2p = recomputeHardware2ProgramHashes(e, ctx.applicationProgramHashes);
      h2pComputed += h2p.computed;
      h2pSkipped += h2p.skipped;
    }
    if (e.name === 'ApplicationProgram') {
      apps++;
      for (const a of REF_ATTRS) if (e.attrs[a] !== undefined) { if (e.attrs[a] === '') delete e.attrs[a]; else refs.add(a); }
    }
  });
  for (const [attribute, count] of moved.entries()) report.moved.push({ attribute, count });
  for (const [attribute, count] of refs.entries()) report.notes.push({ code: 'baggageRefUnmapped', params: { attribute, count } });
  for (const [attribute, count] of hw.entries()) report.notes.push({ code: 'hardwareAttrUnmapped', params: { attribute, count } });
  if (apps) report.notes.push({ code: 'productIdsKept', params: { count: apps } });
  if (hashComputed) report.notes.push({ code: 'productHashComputed', params: { count: hashComputed } });
  if (h2pComputed) report.notes.push({ code: 'hardware2ProgramHashComputed', params: { count: h2pComputed } });
  if (h2pSkipped) report.notes.push({ code: 'hardware2ProgramHashSkipped', params: { count: h2pSkipped } });
  return { text: writeXml(knx).replace(/(?<!\r)\n/g, '\r\n'), changed: true, report };
}

export const step14to20 = { id: 'step14to20', from: FROM, to: TO, project, product };
