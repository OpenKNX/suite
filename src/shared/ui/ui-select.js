import { el } from './dom.js';
import { t } from './i18n.js';
import { wheelStep } from './wheel-step.js';
import { foldText, expandText, queryTerms, matchesQuery, matchRanges } from '../core/fold.js';
import { fitMiddleRange, ELLIPSIS } from '../core/text-fit.js';

export const boxedSelect = (sel) => el('div', 'project-select-box', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down', { 'aria-hidden': 'true' }));

export const SEARCH_MIN = 15;
export const MAX_ROWS = 12;
const ROW_H = 20;
const EDGE = 8;
const GAP = 1;
const TYPE_RESET = 800;

const SEQ = { n: 0 };

export { foldText, expandText, queryTerms, matchesQuery, matchRanges };

function highlighted(text, terms, cut = null) {
  const ranges = terms.length ? matchRanges(text, terms) : [];
  const out = [];
  const mark = (s) => el('mark', 'ui-sel-mark', { text: s });
  const part = (start, end) => {
    let at = start;
    for (const [from, to] of ranges) {
      const a = Math.max(from, at);
      const b = Math.min(to, end);
      if (a >= b) continue;
      if (a > at) out.push(document.createTextNode(text.slice(at, a)));
      out.push(mark(text.slice(a, b)));
      at = b;
    }
    if (at < end) out.push(document.createTextNode(text.slice(at, end)));
  };
  if (!cut) part(0, text.length);
  else {
    part(0, cut.a);
    out.push(ranges.some(([from, to]) => from < cut.b && to > cut.a) ? mark(ELLIPSIS) : document.createTextNode(ELLIPSIS));
    part(cut.b, text.length);
  }
  return out;
}

const canvas = { ctx: null };
function measurer(node) {
  canvas.ctx ??= document.createElement('canvas').getContext?.('2d') ?? null;
  const measureCtx = canvas.ctx;
  if (!measureCtx) return null;
  const cs = getComputedStyle(node);
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return (s) => { measureCtx.font = font; return measureCtx.measureText(s).width; };
}
function middleCut(node, text, width = node.clientWidth, measure = width > 0 ? measurer(node) : null) {
  if (!(width > 0)) return null;
  return measure ? fitMiddleRange(text, '', width - 1, measure) : null;
}

export const fieldFrame = (field) => (field.parentElement?.classList.contains('project-select-box') ? field.parentElement : field).getBoundingClientRect();
function boundList(box, r, { overhang = true, minWidth = 0 } = {}) {
  const max = overhang ? Math.max(r.width, innerWidth - EDGE - r.left) : r.width;
  box.style.left = `${r.left}px`;
  box.style.width = overhang ? '' : `${max}px`;
  box.style.minWidth = `${Math.min(max, Math.max(r.width, minWidth))}px`;
  box.style.maxWidth = `${max}px`;
  return max;
}
function fitList(box, width, max, items) {
  if (width < max - 0.5) return false;
  box.style.width = `${max}px`;
  cutRows(items());
  return true;
}
export function cutRows(items) {
  const kinds = new Map();
  const kind = ({ row, label, own }) => {
    const key = own ? row : `${row.classList.contains('is-grouped')}${row.classList.contains('is-selected')}`;
    let k = kinds.get(key);
    if (!k) {
      const width = label.clientWidth;
      kinds.set(key, k = { width, measure: width > 0 ? measurer(label) : null });
    }
    return k;
  };
  const long = items.map((x) => { const { width, measure } = kind(x); return { ...x, at: middleCut(x.label, x.text, width, measure) }; }).filter((x) => x.at);
  for (const { row, label, text, title, terms = [], at } of long) {
    label.replaceChildren(...highlighted(text, terms, at));
    row.setAttribute('data-cut', '');
    row.setAttribute('aria-label', text);
    row.title = title && title !== text ? `${text}\n${title}` : text;
  }
}
function restoreRows(items) {
  for (const { row, label, text, title, terms = [] } of items) {
    if (!row.hasAttribute('data-cut')) continue;
    label.replaceChildren(...highlighted(text, terms));
    row.removeAttribute('data-cut');
    row.removeAttribute('aria-label');
    if (title || text.length > 40) row.title = title || text; else row.removeAttribute('title');
  }
}

function titleGroups(list) {
  const groups = [...list.querySelectorAll('.ui-sel-group')].map((g) => [g, g.scrollWidth > g.clientWidth]);
  for (const [g, long] of groups) if (long) g.title = g.textContent; else g.removeAttribute('title');
}
export function placeList(pop, r, { count, overhang = true, minWidth = 0, items }) {
  const { box, list } = pop;
  const across = `${r.left}|${r.width}|${innerWidth}`;
  const sig = `${across}|${r.top}|${r.height}|${innerHeight}|${count}`;
  if (sig === pop.rect) return;
  const full = !pop.rect || across !== pop.across;
  pop.rect = sig;
  const scroll = list.scrollTop;
  if (full) {
    if (pop.cut) { restoreRows(items()); pop.cut = false; }
    if (across !== pop.across) { pop.across = across; pop.widest = 0; }
    pop.max = boundList(box, r, { overhang, minWidth: Math.max(minWidth, pop.widest ?? 0) });
  }
  const rowH = list.querySelector('.ui-sel-item')?.offsetHeight || ROW_H;
  const cap = MAX_ROWS * rowH;
  list.style.maxHeight = `${cap}px`;
  const height = box.getBoundingClientRect().height;
  const chrome = height - list.getBoundingClientRect().height;
  const below = innerHeight - r.bottom - EDGE;
  const above = r.top - EDGE;
  const down = height <= below || below >= above;
  const room = (down ? below : above) - GAP;
  if (height > room) list.style.maxHeight = `${Math.max(rowH * 3, Math.min(cap, room - chrome))}px`;
  const b = box.getBoundingClientRect();
  box.style.top = `${Math.round(down ? r.bottom + GAP : Math.max(EDGE, r.top - b.height - GAP))}px`;
  const bar = list.scrollHeight > list.clientHeight;
  if (!full && bar !== pop.bar) {
    pop.rect = '';
    placeList(pop, r, { count, overhang, minWidth, items });
  } else if (full) {
    pop.bar = bar;
    pop.widest = b.width;
    pop.cut = fitList(box, b.width, pop.max, items);
    titleGroups(list);
  }
  list.scrollTop = scroll;
}

function normalize(o) {
  return { value: String(o?.value ?? ''), label: String(o?.label ?? o?.text ?? o?.value ?? ''), disabled: !!o?.disabled, group: o?.group ? String(o.group) : '',
    short: o?.short ? String(o.short) : '', hidden: !!o?.hidden, search: o?.search ? String(o.search) : '', selected: !!o?.selected, title: o?.title ? String(o.title) : '',
    icon: typeof o?.icon === 'function' ? o.icon : null, align: ALIGNS.includes(o?.align) ? o.align : '' };
}

const ALIGNS = ['Left', 'Middle', 'Right', 'Stretch', 'Repeat'];

function iconPart(o) {
  const node = o.icon?.();
  if (!node) return null;
  if (!o.align || o.align === 'Left') return el('span', `ui-sel-icon${o.align ? ' ui-sel-icon--pic' : ''}`, { 'aria-hidden': 'true' }, node);
  const layer = el('span', `ui-sel-pic ui-sel-pic--${o.align.toLowerCase()}`, { 'aria-hidden': 'true' });
  if (o.align !== 'Repeat' || !(node instanceof HTMLImageElement)) { layer.append(node); return layer; }
  const apply = () => { if (node.getAttribute('src')) layer.style.backgroundImage = `url("${node.getAttribute('src').replace(/["\\]/g, '\\$&')}")`; };
  apply();
  node.addEventListener('load', apply);
  return layer;
}
const publicOption = (o, selected = false) => ({ value: o.value, label: o.label, text: o.label, textContent: o.label, disabled: o.disabled, ...(o.title && { title: o.title }), group: o.group, selected });

export function createUiSelect(host, props = {}) {
  let p = { ...props };
  let opts = [];
  let index = -1;
  let disabled = false;
  let pop = null;
  let alive = true;

  const { disabled: attrDisabled, ...attrs } = p.attrs ?? {};
  const field = p.element ?? el('div');
  for (const c of ['ui-sel', ...String(p.cls ?? '').split(/\s+/)]) if (c) field.classList.add(c);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) field.setAttribute(k, v === true ? '' : v);
  field.setAttribute('role', 'combobox');
  field.setAttribute('aria-haspopup', 'listbox');
  field.setAttribute('aria-expanded', 'false');
  const anchor = () => p.anchor ?? field;
  const text = el('span', 'ui-sel-text');
  const sizer = el('span', 'ui-sel-sizer', { 'aria-hidden': 'true' });
  field.replaceChildren(el('span', 'ui-sel-body', {}, text, sizer));

  const selectable = (o) => !o.disabled && !o.hidden;
  const wantsSearch = () => (p.search === undefined ? opts.filter(selectable).length > SEARCH_MIN : !!p.search);
  const valueOf = () => (index >= 0 ? opts[index].value : '');

  let spoken = null;
  let observer = null;

  let fieldIcon = null;
  function refreshIcon() {
    const part = index >= 0 ? iconPart(opts[index]) : null;
    fieldIcon?.remove();
    fieldIcon = part;
    if (part) field.insertBefore(part, field.firstChild);
  }

  function refresh() {
    refreshIcon();
    text.textContent = index >= 0 ? (opts[index].short || opts[index].label) : (p.placeholder ?? '');
    field.classList.toggle('is-placeholder', index < 0 && !!p.placeholder);
    fitField();
  }
  function fitField() {
    if (!p.fitMiddle) return;
    const full = index >= 0 ? (opts[index].short || opts[index].label) : (p.placeholder ?? '');
    text.textContent = full;
    const cut = middleCut(text, full);
    if (cut) text.textContent = full.slice(0, cut.a) + ELLIPSIS + full.slice(cut.b);
    if (cut) field.title = full; else if (p.attrs?.title === undefined) field.removeAttribute('title');
    spoken?.remove();
    spoken = cut ? el('span', 'ui-sel-spoken', { text: full }) : null;
    if (cut) { text.setAttribute('aria-hidden', 'true'); field.append(spoken); } else text.removeAttribute('aria-hidden');
  }

  function setOptions(list, { keep = true } = {}) {
    const before = valueOf();
    opts = (list ?? []).map(normalize);
    let at = opts.findIndex((o) => o.selected);
    if (at < 0 && keep && index >= 0) at = opts.findIndex((o) => o.value === before);
    if (at < 0 && !p.placeholder && !p.anchor) at = opts.findIndex(selectable);
    index = at;
    let longest = '';
    for (const o of opts) if (!o.hidden && o.label.length > longest.length) longest = o.label;
    sizer.textContent = longest;
    refresh();
    if (pop) renderList();
  }

  function setDisabled(on) {
    disabled = !!on;
    field.classList.toggle('is-disabled', disabled);
    if (disabled) { field.setAttribute('aria-disabled', 'true'); field.removeAttribute('tabindex'); close(false); } else { field.removeAttribute('aria-disabled'); field.tabIndex = 0; }
  }

  Object.defineProperties(field, {
    value: { configurable: true, get: valueOf, set(v) { index = opts.findIndex((o) => o.value === String(v ?? '')); refresh(); } },
    selectedIndex: { configurable: true, get: () => index, set(i) { index = i >= 0 && i < opts.length ? i : -1; refresh(); } },
    selectedOptions: { configurable: true, get: () => (index >= 0 ? [publicOption(opts[index], true)] : []) },
    options: { configurable: true, get: () => opts.map((o, i) => publicOption(o, i === index)) },
    disabled: { configurable: true, get: () => disabled, set: setDisabled },
    setOptions: { configurable: true, value: setOptions },
    isOpen: { configurable: true, value: () => !!pop },
    uiSelect: { configurable: true, get: () => api },
  });
  if (p.fitMiddle && typeof ResizeObserver === 'function') { observer = new ResizeObserver(fitField); observer.observe(field); }
  setDisabled(attrDisabled !== undefined && attrDisabled !== false || !!p.disabled);
  setOptions(p.options ?? [], { keep: false });
  if (p.value !== undefined) field.value = p.value;
  host?.append(field);

  function nameFromLabel() {
    if (field.hasAttribute('aria-label') || field.hasAttribute('aria-labelledby') || !field.id) return;
    const label = field.ownerDocument.querySelector(`label[for="${CSS.escape(field.id)}"]`);
    if (!label) return;
    if (!label.id) label.id = `${field.id}-label`;
    field.setAttribute('aria-labelledby', label.id);
  }

  function emit() {
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    p.onChange?.(valueOf());
  }

  field.addEventListener('focus', nameFromLabel);
  field.addEventListener('click', () => { if (disabled) return; if (pop) close(true); else open(); });
  field.addEventListener('keydown', (e) => {
    if (disabled || e.defaultPrevented) return;
    if (pop) { onKey(e, false); return; }
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'ArrowDown' || k === 'ArrowUp' || k === 'F4') { e.preventDefault(); e.stopImmediatePropagation(); open(); return; }
    if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (wantsSearch()) open({ query: k }); else { open(); typeAhead(k); }
    }
  });
  const wheel = wheelStep(field, {
    enabled: () => !disabled && !pop,
    step(up) {
      const dir = -up;
      let at = index;
      do at += dir; while (at >= 0 && at < opts.length && !selectable(opts[at]));
      if (at < 0 || at >= opts.length) return;
      index = at;
      refresh();
      emit();
    },
  });
  field.addEventListener('blur', (e) => { if (pop && !pop.input && !pop.box.contains(e.relatedTarget)) close(false); });

  function open({ query = '' } = {}) {
    if (!alive || pop || disabled || !anchor().isConnected || !(p.anchor || opts.some((o) => !o.hidden))) return;
    nameFromLabel();
    const labelId = field.getAttribute('aria-labelledby') || undefined;
    const labelText = labelId ? undefined : (field.getAttribute('aria-label') || undefined);
    const id = `uis${++SEQ.n}`;
    const search = p.anchor ? true : wantsSearch();
    const ac = new AbortController();
    const list = el('div', 'ui-sel-list', { id: `${id}-list`, role: 'listbox', 'aria-labelledby': labelId, 'aria-label': labelText });
    const box = el('div', `ui-sel-pop${search ? ' has-search' : ''}${p.popCls ? ` ${p.popCls}` : ''}`, { id: `${id}-pop` });
    let input = null;
    if (search) {
      input = el('input', 'ui-sel-search-input', { type: 'text', spellcheck: 'false', autocomplete: 'off', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'true', 'aria-controls': list.id,
        'aria-label': t('Suchen …'), placeholder: t('Suchen …'), 'data-1p-ignore': 'true', 'data-lpignore': 'true', 'data-bwignore': 'true', 'data-form-type': 'other' });
      box.append(el('div', 'ui-sel-search', {}, el('span', 'ui-sel-search-icon mdi mdi-magnify', { 'aria-hidden': 'true' }), input));
    }
    box.append(list);
    pop = { box, list, input, id, rows: [], shown: [], act: -1, ac, frame: 0, rect: '', query: '', typed: '', timer: 0 };
    const parent = anchor().closest('dialog[open]') ?? field.ownerDocument.body;
    parent.append(box);
    box.addEventListener('mousedown', (e) => { if (e.target !== input) e.preventDefault(); });
    list.addEventListener('pointermove', (e) => {
      const row = e.target.closest?.('.ui-sel-item');
      if (row && !row.classList.contains('is-disabled')) setActive(Number(row.dataset.i), false);
    });
    list.addEventListener('click', (e) => {
      const row = e.target.closest?.('.ui-sel-item');
      if (row && !row.classList.contains('is-disabled')) pick(Number(row.dataset.i));
    });
    if (input) {
      input.value = query;
      pop.query = query;
      input.addEventListener('input', (e) => { e.stopPropagation(); pop.query = input.value; renderList(); place(); });
      input.addEventListener('keydown', (e) => onKey(e, true));
      input.addEventListener('blur', (e) => { if (pop?.input === input && e.relatedTarget !== field && !anchor().contains(e.relatedTarget) && !box.contains(e.relatedTarget)) queueMicrotask(() => { if (pop?.box === box) close(false); }); });
    }
    renderList(index);
    field.setAttribute('aria-expanded', 'true');
    field.setAttribute('aria-controls', list.id);
    field.classList.add('is-open');
    place();
    scrollToActive();
    const o = { signal: ac.signal, capture: true };
    document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target) && !field.contains(e.target) && !anchor().contains(e.target)) leave(true); }, o);
    window.addEventListener('blur', () => close(false), { signal: ac.signal });
    window.addEventListener('resize', place, { signal: ac.signal });
    document.addEventListener('scroll', (e) => { if (!box.contains(e.target)) place(); }, o);
    const follow = () => {
      if (!pop || pop.box !== box) return;
      if (!anchor().isConnected) { close(false); return; }
      place();
      pop.frame = globalThis.requestAnimationFrame?.(follow) ?? 0;
    };
    pop.frame = globalThis.requestAnimationFrame?.(follow) ?? 0;
    if (input) { input.focus({ preventScroll: true }); if (query) input.setSelectionRange(query.length, query.length); }
    p.onOpen?.();
  }

  function leave(refocus) {
    const query = pop?.query ?? '';
    close(refocus);
    p.onLeave?.(query);
  }
  function close(refocus = false) {
    if (!pop) return;
    const { box, ac, frame, timer, input } = pop;
    pop = null;
    ac.abort();
    if (frame) globalThis.cancelAnimationFrame?.(frame);
    clearTimeout(timer);
    const hadFocus = !!input && box.contains(field.ownerDocument.activeElement);
    box.remove();
    field.setAttribute('aria-expanded', 'false');
    field.removeAttribute('aria-controls');
    field.removeAttribute('aria-activedescendant');
    field.classList.remove('is-open');
    p.onClose?.();
    if ((refocus || hadFocus) && p.anchor) { if (anchor().isConnected) p.onRefocus?.(); } else if ((refocus || hadFocus) && field.isConnected) field.focus({ preventScroll: true });
  }

  function renderList(keepAt) {
    const { list, id } = pop;
    const pred = p.filter ? p.filter(pop.query) : null;
    const terms = pred ? [] : queryTerms(pop.query);
    const rows = [];
    const shown = [];
    const nodes = [];
    let group = '';
    opts.forEach((o, i) => {
      if (o.hidden) return;
      if (pred ? !pred(o) : terms.length && !matchesQuery(`${o.label} ${o.search}`, terms)) return;
      if (o.group && o.group !== group) nodes.push(el('div', 'ui-sel-group', { role: 'presentation', text: o.group }));
      group = o.group;
      const on = i === index;
      const label = el('span', 'ui-sel-label', {}, ...highlighted(o.label, terms));
      const iconNode = iconPart(o);
      const row = el('div', `ui-sel-item${on ? ' is-selected' : ''}${o.disabled ? ' is-disabled' : ''}${o.group ? ' is-grouped' : ''}`,
        { id: `${id}-o${i}`, role: 'option', 'data-i': String(i), 'data-value': o.value, 'aria-selected': String(on), ...(o.disabled && { 'aria-disabled': 'true' }) },
        ...(iconNode ? [iconNode] : []), label,
        el('span', `ui-sel-check mdi${on ? ' mdi-check' : ''}`, { 'aria-hidden': 'true' }));
      if (o.label.length > 40) row.title = o.label;
      if (o.title) row.title = o.title;
      rows[i] = row;
      shown.push(i);
      nodes.push(row);
    });
    if (!shown.length) nodes.push(el('div', 'ui-sel-empty', { role: 'presentation', text: p.emptyText?.(pop.query) ?? t('Keine Treffer') }));
    list.replaceChildren(...nodes);
    pop.rows = rows;
    pop.shown = shown;
    pop.terms = terms;
    pop.rect = '';
    pop.cut = false;
    const stay = keepAt !== undefined && shown.includes(keepAt) && selectable(opts[keepAt]) ? keepAt : (shown.find((i) => selectable(opts[i])) ?? -1);
    pop.act = -1;
    setActive(stay, false);
  }

  function setActive(i, scroll = true) {
    if (!pop) return;
    pop.rows[pop.act]?.classList.remove('is-active');
    pop.act = i >= 0 && pop.rows[i] ? i : -1;
    const row = pop.rows[pop.act];
    row?.classList.add('is-active');
    const target = pop.input ?? field;
    if (row) target.setAttribute('aria-activedescendant', row.id); else target.removeAttribute('aria-activedescendant');
    if (scroll) scrollToActive();
  }

  function scrollToActive() {
    const row = pop?.rows[pop.act];
    if (!row) return;
    const { list } = pop;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    const head = row.previousElementSibling?.classList.contains('ui-sel-group') ? row.previousElementSibling : null;
    const above = head ? head.offsetHeight : 0;
    if (!(head ?? row).previousElementSibling) list.scrollTop = 0;
    else if (!row.nextElementSibling) list.scrollTop = list.scrollHeight;
    else if (top - above < list.scrollTop) list.scrollTop = top - above;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }

  const rowItems = () => pop.shown.map((i) => ({ row: pop.rows[i], label: pop.rows[i].querySelector('.ui-sel-label'), text: opts[i].label, title: opts[i].title, terms: pop.terms,
    own: !!opts[i].icon && (!opts[i].align || opts[i].align === 'Left') }));

  function place() {
    if (pop) placeList(pop, fieldFrame(anchor()), { count: pop.shown.length, overhang: p.overhang !== false, minWidth: p.popMinWidth, items: rowItems });
  }

  function pick(i) {
    if (!pop || i < 0 || !opts[i] || opts[i].disabled) return;
    if (p.anchor) { const value = opts[i].value; close(true); p.onChange?.(value); return; }
    const changed = i !== index;
    close(true);
    if (!changed) return;
    index = i;
    refresh();
    emit();
  }

  function neighbour(from, dir) {
    const list = pop.shown;
    let at = from < 0 ? (dir > 0 ? -1 : list.length) : list.indexOf(from);
    for (at += dir; at >= 0 && at < list.length; at += dir) if (selectable(opts[list[at]])) return list[at];
    return from;
  }
  const edge = (dir) => { const l = pop.shown.filter((i) => selectable(opts[i])); return l.length ? l[dir < 0 ? 0 : l.length - 1] : -1; };
  const pageRows = () => Math.max(1, Math.floor((pop.list.clientHeight || ROW_H * 8) / (pop.list.querySelector('.ui-sel-item')?.offsetHeight || ROW_H)) - 1);

  function typeAhead(ch) {
    if (!pop) return;
    clearTimeout(pop.timer);
    pop.typed += ch;
    pop.timer = setTimeout(() => { if (pop) pop.typed = ''; }, TYPE_RESET);
    const word = foldText(pop.typed);
    const list = pop.shown.filter((i) => selectable(opts[i]));
    const from = Math.max(0, list.indexOf(pop.act));
    const start = pop.typed.length === 1 ? from + 1 : from;
    for (let k = 0; k < list.length; k++) {
      const i = list[(start + k) % list.length];
      if (foldText(opts[i].label).startsWith(word)) { setActive(i); return; }
    }
  }

  function onKey(e, inSearch) {
    if (!pop) return;
    const k = e.key;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape') { stop(); close(true); return; }
    if (k === 'Tab') { leave(false); return; }
    if (k === 'ArrowDown' && e.altKey) { stop(); close(true); return; }
    if (k === 'ArrowDown') { stop(); setActive(neighbour(pop.act, 1)); return; }
    if (k === 'ArrowUp') { stop(); setActive(neighbour(pop.act, -1)); return; }
    if (k === 'PageDown') { stop(); let i = pop.act; for (let n = pageRows(); n > 0; n--) i = neighbour(i, 1); setActive(i); return; }
    if (k === 'PageUp') { stop(); let i = pop.act; for (let n = pageRows(); n > 0; n--) i = neighbour(i, -1); setActive(i); return; }
    if ((k === 'Home' || k === 'End') && (!inSearch || e.ctrlKey)) { stop(); setActive(edge(k === 'Home' ? -1 : 1)); return; }
    if (k === 'Enter') {
      stop();
      if (pop.act >= 0) pick(pop.act);
      else if (p.onSubmit && p.onSubmit(pop.query)) close(true);
      return;
    }
    if (inSearch) return;
    if (k === ' ' && !pop.typed) { stop(); if (pop.act >= 0) pick(pop.act); return; }
    if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) { stop(); typeAhead(k); }
  }

  const api = {
    element: field,
    open, close: () => close(false), isOpen: () => !!pop,
    setOptions,
    update(next = {}) {
      p = { ...p, ...next };
      if ('options' in next) setOptions(next.options);
      if ('value' in next) field.value = next.value;
      if ('disabled' in next) setDisabled(next.disabled);
      if ('placeholder' in next) refresh();
      if (pop && 'overhang' in next) { pop.rect = ''; pop.across = ''; place(); }
      if (pop && 'search' in next) { close(false); }
    },
    destroy() { if (!alive) return; close(false); wheel.destroy(); observer?.disconnect(); alive = false; },
  };
  return api;
}

export function labelSelect(label, select) {
  if (!label || !select?.classList?.contains('ui-sel')) return;
  if (!label.id) label.id = `${select.id || `uis${++SEQ.n}`}-label`;
  select.setAttribute('aria-labelledby', label.id);
  label.addEventListener('click', (e) => { if (!select.contains(e.target)) select.focus(); });
}

export function ensureUiSelect(element) {
  return element.uiSelect ?? createUiSelect(null, { element });
}

export function uiSelect(cls, attrs = {}, options = [], props = {}) {
  return createUiSelect(null, { ...props, cls, attrs, options }).element;
}
