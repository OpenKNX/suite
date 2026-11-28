import { parseXml, child, writeXml } from '../xml.js';
import { schemaOfXml, ns, ETS6_HEAD } from '../schema.js';
import { computeProductHash, computeHardware2ProgramHash } from '../hash.js';

const LINE_KEEP = ['Id', 'Name', 'Address', 'Comment', 'CompletionStatus', 'Description', 'Puid'];
const SEGMENT_KIDS = ['DeviceInstance', 'BusAccess', 'AdditionalGroupAddresses'];
const MT_RF = 'MT-2';
const RF_ATTRS = ['RFRxCapabilities', 'RFTxCapabilities'];

const walk = (e, fn) => { fn(e); for (const c of e.children) walk(c, fn); };
export const emptyReport = () => ({ dropped: [], moved: [], added: [], notes: [] });
const unchanged = (text) => ({ text, changed: false, report: emptyReport() });

export function recomputeProductHashes(hardwareEl) {
  let n = 0;
  const products = child(hardwareEl, 'Products')?.children.filter((c) => c.name === 'Product') ?? [];
  for (const p of products) {
    if (p.attrs.Hash === undefined) continue;
    p.attrs.Hash = computeProductHash(hardwareEl.attrs, p.attrs);
    n++;
  }
  return n;
}

export function recomputeHardware2ProgramHashes(hardwareEl, applicationProgramHashes) {
  let computed = 0;
  let skipped = 0;
  const h2ps = child(hardwareEl, 'Hardware2Programs')?.children.filter((c) => c.name === 'Hardware2Program') ?? [];
  const hashOf = (refId) => (applicationProgramHashes instanceof Map ? applicationProgramHashes.get(refId) : applicationProgramHashes?.[refId]);
  for (const h2p of h2ps) {
    if (h2p.attrs.Hash === undefined) continue;
    const refIds = h2p.children.filter((c) => c.name === 'ApplicationProgramRef').map((r) => r.attrs.RefId);
    const hashes = refIds.map(hashOf);
    if (!refIds.length || hashes.some((h) => h === undefined)) { skipped++; continue; }
    const refs = refIds.map((refId, i) => ({ refId, applicationProgramHash: hashes[i] }));
    h2p.attrs.Hash = computeHardware2ProgramHash(hardwareEl.attrs, h2p.attrs, refs);
    computed++;
  }
  return { computed, skipped };
}

export function setRoot(knx, schema, head) {
  const attrs = {};
  for (const [k, v] of Object.entries(knx.attrs)) if (k !== 'xmlns') attrs[k] = v;
  if (head) { attrs.CreatedBy = head.createdBy; attrs.ToolVersion = head.toolVersion; }
  attrs.xmlns = ns(schema);
  knx.attrs = attrs;
}

function projectInfo(text, ctx, head) {
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  setRoot(knx, 21, head);
  const pi = child(child(knx, 'Project'), 'ProjectInformation');
  if (pi) {
    if (pi.attrs.ProjectPassword !== undefined) { delete pi.attrs.ProjectPassword; report.dropped.push({ element: 'ProjectInformation', attribute: 'ProjectPassword', count: 1 }); }
    if (ctx.state.maxPuid > (Number(pi.attrs.LastUsedPuid) || 0)) pi.attrs.LastUsedPuid = String(ctx.state.maxPuid);
  }
  return { text: writeXml(knx), changed: true, report };
}

function installation(text, ctx, head) {
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  const state = ctx.state;
  setRoot(knx, 21, head);
  const ids = new Set();
  let maxS = 0;
  walk(knx, (e) => {
    if (e.attrs.Id) ids.add(e.attrs.Id);
    const s = /_S-(\d+)$/.exec(e.attrs.Id ?? '');
    if (s) maxS = Math.max(maxS, Number(s[1]));
    if (e.attrs.Puid && Number(e.attrs.Puid) > state.maxPuid) state.maxPuid = Number(e.attrs.Puid);
  });
  const nextPuid = () => String(++state.maxPuid);
  const inst = child(child(child(knx, 'Project'), 'Installations'), 'Installation');
  if (inst && !child(inst, 'GroupAddresses')) {
    const at = inst.children.findIndex((c) => c.name === 'Locations');
    const after = at >= 0 ? at : inst.children.findIndex((c) => c.name === 'Topology');
    inst.children.splice(after + 1, 0, { name: 'GroupAddresses', attrs: {}, children: [{ name: 'GroupRanges', attrs: {}, children: [] }] });
    report.added.push({ element: 'GroupAddresses' });
  }
  const lineEls = [];
  walk(knx, (e) => { if (e.name === 'Line') lineEls.push(e); });
  let stdRemoved = 0;
  walk(knx, (e) => {
    if (e.name !== 'Area') return;
    const areaNo = Number(e.attrs.Address);
    if (e.attrs.Address === '0' && e.attrs.Name === 'Backbone Bereich') {
      delete e.attrs.Name; report.dropped.push({ element: 'Area', attribute: 'Name', count: 1 }); stdRemoved++;
    }
    for (const l of e.children) {
      if (l.name !== 'Line' || l.attrs.Address !== '0') continue;
      if (l.attrs.Name === (areaNo === 0 ? 'Bereichslinie' : 'Hauptlinie')) {
        delete l.attrs.Name; report.dropped.push({ element: 'Line', attribute: 'Name', count: 1 }); stdRemoved++;
      }
    }
  });
  if (stdRemoved) report.notes.push({ code: 'ets5DefaultNameRemoved', params: { count: stdRemoved } });
  const cut = (elName, attr, code) => {
    let n = 0;
    walk(knx, (e) => { if (e.name === elName && e.attrs[attr] !== undefined) { delete e.attrs[attr]; n++; } });
    if (n) {
      report.dropped.push({ element: elName, attribute: attr, count: n });
      report.notes.push({ code, params: { count: n } });
    }
  };
  cut('BinaryData', 'AutoCopy', 'binaryDataAutoCopyUnmapped');
  cut('BusAccess', 'Edi', 'busAccessEdiUnmapped');
  const koText = new Map();
  let koEntries = 0;
  walk(knx, (e) => {
    if (e.name !== 'DeviceInstance') return;
    const box = e.children.find((c) => c.name === 'ComObjectInstanceRefs');
    if (!box) return;
    let touched = false;
    const dropped = new Set();
    for (const c of box.children) {
      if (c.name !== 'ComObjectInstanceRef') continue;
      let n = 0;
      for (const a of ['Text', 'FunctionText']) if (c.attrs[a] !== undefined) { delete c.attrs[a]; koText.set(a, (koText.get(a) ?? 0) + 1); n++; }
      if (!n) continue;
      touched = true;
      if (!c.children.length && Object.keys(c.attrs).every((k) => k === 'RefId')) dropped.add(c);
    }
    koEntries += dropped.size;
    box.children = box.children.filter((c) => !dropped.has(c));
    if (touched && !box.children.length && !Object.keys(box.attrs).length) { e.children.splice(e.children.indexOf(box), 1); koEntries++; }
  });
  for (const [attribute, count] of koText) report.dropped.push({ element: 'ComObjectInstanceRef', attribute, count });
  if (koText.size) report.notes.push({ code: 'comInstanceTextRemoved', params: { count: [...koText.values()].reduce((a, b) => a + b, 0), entries: koEntries } });
  let segments = 0;
  for (const line of lineEls) {
    const lineKids = line.children;
    const moving = lineKids.filter((c) => SEGMENT_KIDS.includes(c.name));
    const existing = lineKids.find((c) => c.name === 'Segment');
    const rank = (c) => SEGMENT_KIDS.indexOf(c.name);
    if (existing) {
      existing.children = [...moving, ...existing.children].sort((a, b) => rank(a) - rank(b));
      line.children = lineKids.filter((c) => !moving.includes(c));
      continue;
    }
    const prefix = (line.attrs.Id ?? '').replace(/_[A-Za-z]+-\d+$/, '');
    const lineNo = /_L-(\d+)$/.exec(line.attrs.Id ?? '')?.[1];
    let id = lineNo !== undefined ? `${prefix}_S-${lineNo}` : null;
    if (id === null || ids.has(id)) do { id = `${prefix}_S-${++maxS}`; } while (ids.has(id));
    ids.add(id);
    const seg = { name: 'Segment', attrs: { Id: id, Number: '0', MediumTypeRefId: line.attrs.MediumTypeRefId ?? 'MT-0' }, children: moving };
    if (line.attrs.DomainAddress !== undefined) seg.attrs.DomainAddress = line.attrs.DomainAddress;
    seg.attrs.Puid = nextPuid();
    const attrs = {};
    for (const k of Object.keys(line.attrs)) {
      if (!LINE_KEEP.includes(k)) continue;
      if (k === 'Name' && line.attrs.Name === '') continue;
      attrs[k] = line.attrs[k];
    }
    line.attrs = attrs;
    line.children = [...lineKids.filter((c) => !moving.includes(c)), seg];
    segments++;
  }
  if (segments) report.moved.push({ attribute: 'Line/Segment', count: segments });
  return { text: writeXml(knx), changed: true, report };
}

function project(text, ctx) {
  if (schemaOfXml(text) !== 20) return unchanged(text);
  const head = ctx.options?.head === undefined ? ETS6_HEAD : ctx.options.head;
  return ctx.role === 'project' ? projectInfo(text, ctx, head) : installation(text, ctx, head);
}

function product(text, ctx = {}) {
  if (schemaOfXml(text) !== 20) return unchanged(text);
  const head = ctx.options?.head === undefined ? ETS6_HEAD : ctx.options.head;
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  const droppedN = new Map();
  const movedN = new Map();
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  let hashComputed = 0;
  let h2pComputed = 0;
  let h2pSkipped = 0;
  setRoot(knx, 21, head);
  walk(knx, (e) => {
    if (e.text) e.text = e.text.replace(/\r\n/g, '\n');
    for (const t of e.texts ?? []) t.text = t.text.replace(/\r\n/g, '\n');
    if (e.name === 'ApplicationProgram' && e.attrs.MaxSecurityProxyIndividualAddressTableEntries !== undefined) {
      delete e.attrs.MaxSecurityProxyIndividualAddressTableEntries;
      count(droppedN, 'ApplicationProgram/MaxSecurityProxyIndividualAddressTableEntries');
    }
    if (e.name === 'Hardware' && e.attrs.Id !== undefined) {
      if (RF_ATTRS.some((a) => e.attrs[a] !== undefined)) {
        const h2ps = child(e, 'Hardware2Programs')?.children.filter((c) => c.name === 'Hardware2Program') ?? [];
        const rfH2ps = h2ps.filter((p) => String(p.attrs.MediumTypes ?? '').split(/\s+/).includes(MT_RF));
        for (const a of RF_ATTRS) {
          const v = e.attrs[a];
          if (v === undefined) continue;
          delete e.attrs[a];
          if (v === '' || !rfH2ps.length) { if (v !== '') count(droppedN, `Hardware/${a}`); continue; }
          for (const p of rfH2ps) if (p.attrs[a] === undefined) { p.attrs[a] = v; count(movedN, a); }
        }
      }
      hashComputed += recomputeProductHashes(e);
      const h2p = recomputeHardware2ProgramHashes(e, ctx.applicationProgramHashes);
      h2pComputed += h2p.computed;
      h2pSkipped += h2p.skipped;
    }
  });
  for (const [k, n] of droppedN) { const [element, attribute] = k.split('/'); report.dropped.push({ element, attribute, count: n }); }
  for (const [attribute, n] of movedN) report.moved.push({ attribute, count: n });
  if (hashComputed) report.notes.push({ code: 'productHashComputed', params: { count: hashComputed } });
  if (h2pComputed) report.notes.push({ code: 'hardware2ProgramHashComputed', params: { count: h2pComputed } });
  if (h2pSkipped) report.notes.push({ code: 'hardware2ProgramHashSkipped', params: { count: h2pSkipped } });
  return { text: writeXml(knx).replace(/(?<!\r)\n/g, '\r\n'), changed: true, report };
}

export const step20to21 = { id: 'step20to21', from: 20, to: 21, project, product };
