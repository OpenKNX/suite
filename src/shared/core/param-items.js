import { readOnlyText, floatDisplay, floatText, timeText, timeFormat, ipText, parseColor, checkboxChecked, singleLine } from './format.js';
import { fmt, expand, renamedText, stateMemo } from './logic.js';
import { buildPages, hasOwnContent, gridCells } from './model.js';

function shownValue(t, val, readOnly, sep) {
  if (t.kind === 'picture' || t.kind === 'none') return null;
  if (readOnly) return t.kind === 'checkbox' ? null : readOnlyText(t, val, sep);
  if (t.kind === 'checkbox') return checkboxChecked(val);
  if (t.kind === 'enum') return t.enums.find((e) => e.v === String(val))?.text ?? '';
  if (t.kind === 'float') return t.ui === 'Slider' ? floatDisplay(t, val, sep) : floatText(val, sep);
  if (t.kind === 'time') return timeText(t, val, sep);
  if (t.kind === 'ip') return ipText(t, val);
  if (t.kind === 'color') return `#${parseColor(val).rgb.replace(/^#/, '').toUpperCase()}`;
  return String(val ?? '');
}

export const isOnlineButton = (node) => !!node.online && node.online !== 'None';

export function pageList(model, values) {
  const out = [];
  (function walk(list, depth, parent) {
    for (const p of list) {
      out.push({ id: p.id, title: p.title, kind: p.kind === 'ch' ? 'channel' : 'page', depth, ...(parent && { parent }), hasContent: hasOwnContent(model, values, p) });
      walk(p.children, depth + 1, p.id);
    }
  })(buildPages(model, values), 0, null);
  return out;
}

export function pageItems(model, values, page, { sep = ',' } = {}) {
  const memo = stateMemo(model, values);
  const typeOf = (it) => model.types[model.params[it.ref]?.type];
  const drawn = (it) => {
    if (it.t === 'p') { const p = model.params[it.ref]; return !!p && p.access !== 'None' && typeOf(it)?.kind !== 'raw'; }
    if (it.t === 'sep' || it.t === 'btn') return it.access !== 'None';
    return it.t === 'pb' && !!it.inline && it.access !== 'None';
  };
  const text = (x) => singleLine(fmt(model, values, x.text, x.tpr));
  const renamed = (n) => fmt(model, values, renamedText(model, values, n), n.tpr);
  const out = [];
  function parameter(it, cell, inTable) {
    const p = model.params[it.ref];
    const t = typeOf(it) ?? { kind: 'none' };
    const readOnly = p.access === 'Read';
    const raw = values[it.ref] ?? '';
    const unit = [t.kind === 'time' && !(cell && inTable) ? timeFormat(t, sep).suffix : '', singleLine(p.suffix)].filter(Boolean).join(' ');
    out.push({
      type: 'parameter', ref: it.ref, name: p.name, text: fmt(model, values, p.text, p.tpr), kind: t.kind, value: raw,
      display: shownValue(t, raw, readOnly, sep), ...(unit && { unit }), ...(readOnly && { readOnly }),
      ...(t.kind === 'enum' && { options: t.enums.map((e) => ({ value: e.v, text: singleLine(e.text) })) }),
      ...((t.kind === 'number' || t.kind === 'float') && { ...(Number.isFinite(t.min) && { min: t.min }), ...(Number.isFinite(t.max) && { max: t.max }) }),
      ...(cell && { cell }),
    });
  }
  function walk(nodes, cell, inTable) {
    for (const it of expand(nodes, values, [], memo)) if (drawn(it)) item(it, cell, inTable);
  }
  function item(it, cell, inTable) {
    if (it.t === 'p') parameter(it, cell, inTable);
    else if (it.t === 'sep') {
      const hint = (it.hint || 'text').toLowerCase();
      out.push({ type: 'separator', hint, ...(hint !== 'horizontalruler' && { text: renamed(it) }), ...(cell && { cell }) });
    } else if (it.t === 'btn') out.push({ type: 'button', id: it.id, node: it, text: singleLine(renamed(it)) || it.handler || '', ...(cell && { cell }) });
    else block(it, cell, inTable);
  }
  function block(n, cell, inTable) {
    const layout = n.layout === 'Table' || n.layout === 'Grid' ? n.layout : null;
    if (!layout) { walk(n.children, cell, inTable); return; }
    const table = layout === 'Table';
    const shown = expand(n.children, values, [], memo).filter(drawn);
    const cells = [...gridCells(n, shown, (x) => x, (x) => x.t === 'p' && typeOf(x)?.kind === 'picture').values()].sort((a, b) => a.r - b.r || a.c - b.c);
    const head = (x) => (x?.text?.trim() ? text(x) : '');
    for (const { r, c, node, bg } of cells) {
      const rowHead = table ? head(n.rows?.[r - 1]) : '';
      const colHead = table ? head(n.cols?.[c - 1]) : '';
      const at = { row: r, column: c, ...(rowHead && { rowHeader: rowHead }), ...(colHead && { columnHeader: colHead }) };
      for (const x of [bg, node]) if (x) item(x, at, table);
    }
  }
  walk(page.node.children ?? [], null, false);
  return out;
}
