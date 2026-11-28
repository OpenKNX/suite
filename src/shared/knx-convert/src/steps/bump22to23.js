import { schemaOfXml, bumpNamespace, setToolHead } from '../schema.js';
import { emptyReport } from './step20to21.js';

export function bump22to23(text, ctx = {}) {
  if (schemaOfXml(text) !== 22) return { text, changed: false, report: emptyReport() };
  let out = bumpNamespace(text, 23);
  if (ctx.options?.head) out = setToolHead(out, ctx.options.head);
  return { text: out, changed: true, report: emptyReport() };
}
