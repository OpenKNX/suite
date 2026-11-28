import { parseXml, child, writeXml } from '../xml.js';
import { schemaOfXml, bumpNamespace, setToolHead } from '../schema.js';
import { setRoot, emptyReport } from './step20to21.js';
import { headOf, unchanged, walk } from './legacy.js';

const FROM = 12;
const TO = 13;
const PUID_GONE = ['BinaryData', 'ParameterInstanceRef', 'ComObjectInstanceRef'];

function product(text, ctx = {}) {
  if (schemaOfXml(text) !== FROM) return unchanged(text);
  let out = bumpNamespace(text, TO);
  const head = headOf(ctx);
  if (head) out = setToolHead(out, head);
  return { text: out, changed: true, report: emptyReport() };
}

function project(text, ctx = {}) {
  if (schemaOfXml(text) !== FROM) return unchanged(text);
  const knx = child(parseXml(text), 'KNX');
  const report = emptyReport();
  setRoot(knx, TO, headOf(ctx));
  if (ctx.role !== 'project') {
    const dropped = new Map();
    let multi = 0;
    walk(knx, (e) => {
      if (PUID_GONE.includes(e.name) && e.attrs.Puid !== undefined) { delete e.attrs.Puid; dropped.set(e.name, (dropped.get(e.name) ?? 0) + 1); }
      if (e.name === 'GroupAddress' && e.attrs.DatapointType !== undefined) {
        const list = e.attrs.DatapointType.trim().split(/\s+/);
        if (list.length > 1) { e.attrs.DatapointType = list[0]; multi++; }
      }
    });
    for (const [element, count] of dropped) report.dropped.push({ element, attribute: 'Puid', count });
    if (multi) report.notes.push({ code: 'datapointTypeFirstKept', params: { count: multi } });
  }
  return { text: writeXml(knx), changed: true, report };
}

export const step12to13 = { id: 'step12to13', from: FROM, to: TO, project, product };
