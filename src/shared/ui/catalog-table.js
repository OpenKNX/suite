import { singleLine } from '../core/format.js';
import { el } from './dom.js';
import { wireColumns } from './column-table.js';

export const ICON_W = 23;

export function highlightText(text, { query, field, sep = null }) {
  const s = singleLine(text);
  const frag = document.createDocumentFragment();
  if (!field || !query || query.empty) { frag.append(s); return frag; }
  (sep ? s.split(sep) : [s]).forEach((part, n) => {
    if (n) frag.append(sep);
    let i = 0;
    for (const [a, b] of query.ranges(field, part)) {
      frag.append(part.slice(i, a), el('mark', '', { text: part.slice(a, b) }));
      i = b;
    }
    frag.append(part.slice(i));
  });
  return frag;
}

export function buildTableHead(table, { cols, allCols, st, makeTh, onChange }) {
  const widthOf = (c) => st.widths[c.key] ?? c.w;
  const colEls = new Map(cols.map((c) => [c.key, el('col', '', { style: `width:${widthOf(c)}px` })]));
  const colgroup = el('colgroup', '', {}, el('col', '', { style: `width:${ICON_W}px` }), ...colEls.values(), el('col'));
  const thead = el('thead', '', {}, el('tr', '', {}, el('th', 'icon-col'), ...cols.map((c) => makeTh(c)), el('th', 'fill')));
  const fitWidth = () => { table.style.width = `${ICON_W + cols.reduce((n, c) => n + widthOf(c), 0)}px`; };
  fitWidth();
  const columns = wireColumns(thead, st, allCols, {
    width: (th, c) => widthOf(c),
    setWidth: (c) => { colEls.get(c.key).style.width = `${st.widths[c.key]}px`; fitWidth(); },
    resetWidth: (c) => { colEls.get(c.key).style.width = `${c.w}px`; fitWidth(); },
    onChange,
  });
  table.append(colgroup, thead);
  return { columns };
}
