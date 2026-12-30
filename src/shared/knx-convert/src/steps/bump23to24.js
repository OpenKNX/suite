import { schemaOfXml, bumpNamespace, setToolHead } from '../schema.js';
import { emptyReport } from './step20to21.js';
import { collapseBlankElements } from './collapse.js';

export function bump23to24(text, ctx = {}) {
  if (schemaOfXml(text) !== 23) return { text, changed: false, report: emptyReport() };
  let out = bumpNamespace(ctx.kind === 'product' ? collapseBlankElements(text) : text, 24);
  if (ctx.options?.head) out = setToolHead(out, ctx.options.head);
  return { text: out, changed: true, report: emptyReport() };
}
