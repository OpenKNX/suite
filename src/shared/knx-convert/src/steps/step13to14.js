import { parseXml, child, writeXml } from '../xml.js';
import { schemaOfXml } from '../schema.js';
import { setRoot, emptyReport } from './step20to21.js';
import { rewriteProduct, walk, unchanged, headOf } from './legacy.js';

const FROM = 13;
const TO = 14;
const LOADED_PLAIN = ['LoadedDeviceAuthenticationCode', 'LoadedDeviceManagementPassword'];

function product(text, ctx = {}) {
  return rewriteProduct(text, ctx, {
    from: FROM, to: TO,
    edit(knx, rep) {
      let ruler = 0;
      walk(knx, (e) => {
        if (e.name === 'ApplicationProgram' && e.attrs.TunnelingAddressIndices !== undefined) { delete e.attrs.TunnelingAddressIndices; rep.drop('ApplicationProgram', 'TunnelingAddressIndices'); }
        if (e.name === 'ParameterSeparator' && e.attrs.HorizontalRuler !== undefined) { delete e.attrs.HorizontalRuler; rep.drop('ParameterSeparator', 'HorizontalRuler'); ruler++; }
        if (e.name === 'Manufacturer') {
          const n = e.children.length;
          e.children = e.children.filter((c) => !(c.name === 'Baggages' && !c.children.length));
          if (e.children.length !== n) rep.drop('Baggages', '', n - e.children.length);
        }
      });
      if (ruler) rep.note('horizontalRulerUnmapped', { count: ruler });
    },
  });
}

function project(text, ctx = {}) {
  if (schemaOfXml(text) !== FROM) return unchanged(text);
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  setRoot(knx, TO, headOf(ctx));
  if (ctx.role !== 'project') {
    const dropped = new Map();
    const drop = (key, n = 1) => dropped.set(key, (dropped.get(key) ?? 0) + n);
    const renamed = new Map();
    const rename = (from, to) => renamed.set(from, { to, count: (renamed.get(from)?.count ?? 0) + 1 });
    let security = 0;
    walk(knx, (e) => {
      if (e.name === 'Installation') for (const c of e.children) if (c.name === 'Buildings') { c.name = 'Locations'; rename('Buildings', 'Locations'); }
      if (e.name === 'BuildingPart') { e.name = 'Space'; rename('BuildingPart', 'Space'); }
      if (e.name === 'Security') for (const a of LOADED_PLAIN) if (e.attrs[a] !== undefined) { delete e.attrs[a]; drop(`Security/${a}`); security++; }
      if (e.name === 'DeviceInstance') {
        const bi = child(e, 'BusInterfaces');
        if (bi) {
          drop('BusInterfaces/BusInterface', bi.children.filter((c) => c.name === 'BusInterface').length);
          e.children = e.children.filter((c) => c !== bi);
        }
      }
    });
    for (const [k, count] of dropped) { const [element, attribute] = k.split('/'); if (count) report.dropped.push({ element, attribute, count }); }
    for (const [from, { to, count }] of renamed) report.notes.push({ code: 'elementRenamed', params: { from, to, count } });
    if (security) report.notes.push({ code: 'securityHashUnmapped', params: { count: security } });
  }
  return { text: writeXml(knx), changed: true, report };
}

export const step13to14 = { id: 'step13to14', from: FROM, to: TO, project, product };
