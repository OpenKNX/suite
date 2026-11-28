import { singleLine } from '../core/format.js';
import { el } from './dom.js';
import { t } from './i18n.js';
import { NATURAL } from './collator.js';
import { viewStorage } from '../platform/view-storage.js';

const MIN_W = 12;

export const VIRTUAL_MIN = 200;
export const VIRTUAL_OVERSCAN = 20;
const VIRTUAL_MARGIN = 6;
const VIRTUAL_ROW_H = 20;
const VIRTUAL_HEAD_H = 24;
const VIRTUAL_VIEW_H = 600;

const SHEETS = Symbol.for('columnTable.widthSheets');
function createWidthRules() {
  const ok = typeof CSSStyleSheet === 'function' && typeof CSSStyleSheet.prototype.replaceSync === 'function' && 'adoptedStyleSheets' in document;
  if (!ok) {
    const style = el('style');
    return { set: (css) => { style.textContent = css; }, attach: (table) => table.append(style), dispose() {}, text: () => style.textContent };
  }
  const sheet = new CSSStyleSheet();
  let css = '';
  let entry = null;
  const live = (doc) => (doc[SHEETS] ?? []).filter((e) => {
    const tb = e.ref.deref();
    if (!tb) return false;
    if (tb.isConnected) e.seen = true;
    return tb.isConnected || !e.seen;
  });
  const publish = (doc, entries) => {
    const ours = new Set((doc[SHEETS] ?? []).map((e) => e.sheet));
    doc[SHEETS] = entries;
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets.filter((x) => !ours.has(x)), ...entries.map((e) => e.sheet)];
  };
  return {
    set(text) {
      css = text;
      sheet.replaceSync(text);
      if (entry?.ref.deref()?.isConnected) entry.seen = true;
    },
    attach(table) {
      entry = { sheet, ref: new WeakRef(table), seen: false };
      publish(document, [...live(document), entry]);
    },
    dispose() { if (entry) publish(document, live(document).filter((e) => e !== entry)); entry = null; },
    text: () => css,
  };
}

export const columnWidthCss = (table) => table.widthRules?.text() ?? table.querySelector('style')?.textContent ?? '';
export const PIN_W = 23;
const ICON_PAD = 3 + 4;
const SLIVER_W = 24;
const minDragOf = (c) => Math.max(MIN_W, c?.minDrag ?? 0);

const availOf = (box) => { const cs = getComputedStyle(box); return Math.floor(box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)); };

const SESSION_SORTS = Symbol.for('columnTable.sessionSorts');
const sessionSorts = () => (globalThis[SESSION_SORTS] ??= new Map());

export function columnState(storeKey, columns, defaultSort = null, legacyKey = null, sessionSort = false) {
  let saved = null;
  try {
    const store = viewStorage();
    saved = JSON.parse(store.getItem(storeKey) || (legacyKey && store.getItem(legacyKey)) || 'null');
  } catch { }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = null;
  else saved = { ...saved, order: Array.isArray(saved.order) ? saved.order : undefined, hidden: Array.isArray(saved.hidden) ? saved.hidden : undefined,
    widths: saved.widths && typeof saved.widths === 'object' && !Array.isArray(saved.widths) ? saved.widths : undefined };
  const known = new Set(columns.map((c) => c.key));
  const ownCols = columns.filter((c) => !c.pinned);
  const own = new Set(ownCols.map((c) => c.key));
  let order = (saved?.order ?? []).filter((k) => own.has(k));
  const fresh = saved ? ownCols.filter((c) => (c.hidden || c.hiddenForSaved) && !order.includes(c.key)).map((c) => c.key) : [];
  ownCols.forEach((c, i) => {
    if (order.includes(c.key)) return;
    const prev = ownCols.slice(0, i).reverse().find((p) => order.includes(p.key));
    order.splice(prev ? order.indexOf(prev.key) + 1 : 0, 0, c.key);
  });
  const defHidden = ownCols.filter((c) => c.hidden).map((c) => c.key);
  const hidden = new Set([...(saved?.hidden ?? defHidden), ...fresh]);
  const widths = {};
  for (const [k, w] of Object.entries(saved?.widths ?? {})) if (own.has(k) && w >= MIN_W) widths[k] = Math.round(Math.max(w, minDragOf(columns.find((c) => c.key === k))));
  const strKeys = (list) => (Array.isArray(list) ? list.filter((k) => typeof k === 'string') : []);
  const unknownOrder = strKeys(saved?.order).filter((k) => !own.has(k));
  const unknownHidden = strKeys(saved?.hidden).filter((k) => !own.has(k));
  const unknownWidths = Object.fromEntries(Object.entries(saved?.widths ?? {}).filter(([k]) => !own.has(k)));
  const live = sessionSort ? sessionSorts().get(storeKey) : null;
  const initialSort = sessionSort ? (live && known.has(live.key) ? live : defaultSort) : saved?.sort && known.has(saved.sort.key) ? saved.sort : defaultSort;
  let keptSort = !sessionSort && saved?.sort && typeof saved.sort === 'object' && !known.has(saved.sort.key) ? saved.sort : null;
  const mergedOrder = () => {
    const out = [...st.order];
    const savedOrder = strKeys(saved?.order);
    savedOrder.forEach((k, i) => {
      if (own.has(k) || out.includes(k)) return;
      const prev = savedOrder.slice(0, i).reverse().find((p) => out.includes(p));
      out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
    });
    return out;
  };
  const defOrder = ownCols.map((c) => c.key);
  const sameSort = (a, b) => (a?.key ?? null) === (b?.key ?? null) && (a?.dir ?? 1) === (b?.dir ?? 1);
  const st = {
    order, hidden, widths,
    sort: initialSort,
    isDefault: () => st.order.join('|') === defOrder.join('|') && hidden.size === defHidden.length && defHidden.every((k) => hidden.has(k))
      && Object.keys(widths).length === 0 && sameSort(st.sort, defaultSort) && st.grouped === true,
    reset() {
      order.splice(0, order.length, ...defOrder);
      hidden.clear();
      defHidden.forEach((k) => hidden.add(k));
      for (const k of Object.keys(widths)) delete widths[k];
      unknownOrder.length = 0; unknownHidden.length = 0;
      for (const k of Object.keys(unknownWidths)) delete unknownWidths[k];
      keptSort = null; saved = null;
      st.sort = defaultSort;
      st.grouped = true;
      sessionSorts().delete(storeKey);
      try { viewStorage().removeItem(storeKey); if (legacyKey) viewStorage().removeItem(legacyKey); } catch { }
    },
    grouped: saved?.grouped ?? true,
    save() {
      const sort = keptSort && st.sort === initialSort ? keptSort : st.sort;
      if (sessionSort) sessionSorts().set(storeKey, st.sort);
      try {
        viewStorage().setItem(storeKey, JSON.stringify({ order: unknownOrder.length ? mergedOrder() : st.order,
          hidden: [...hidden, ...unknownHidden.filter((k) => !hidden.has(k))], widths: { ...unknownWidths, ...widths }, ...(sessionSort ? {} : { sort }), grouped: st.grouped }));
        if (legacyKey) viewStorage().removeItem(legacyKey);
      } catch { }
    },
  };
  return st;
}

export function createColumnTable(host, props) {
  let cur = buildColumnTable({ ...props, host });
  host.append(cur.table);
  cur.bind();
  return {
    get table() { return cur.table; },
    get windowed() { return cur.virt.windowed(); },
    get virt() { return cur.virt.windowed() ? cur.virt : null; },
    displayItems: () => cur.virt.items(),
    mapItems: (fn) => cur.virt.mapItems(fn),
    get measured() { return cur.isMeasured(); },
    setItems(list) {
      const mem = rememberRow(cur.table);
      cur.setItems(list);
      restoreRow(cur.table, mem, host);
    },
    update(next) {
      const old = cur;
      const mem = rememberRow(old.table);
      cur = buildColumnTable({ ...props, ...next, host });
      props = { ...props, ...next };
      if (old.table.parentNode) old.table.replaceWith(cur.table); else host.append(cur.table);
      old.destroy();
      cur.bind();
      restoreRow(cur.table, mem, host);
    },
    destroy() { cur.destroy(); cur.table.remove(); },
  };
}

const bodyRows = (table) => [...table.querySelectorAll('tbody > tr:not(.group-row):not(.spacer)')];
function rememberRow(table) {
  const act = globalThis.document?.activeElement;
  if (!act || act.tagName !== 'TR' || act.parentElement?.tagName !== 'TBODY' || !table.contains(act)) return null;
  const attrs = [...act.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name, a.value]);
  return { attrs, index: bodyRows(table).indexOf(act) };
}
function restoreRow(table, mem, host) {
  if (!mem) return;
  const rows = bodyRows(table);
  const same = mem.attrs.length ? rows.find((r) => mem.attrs.every(([k, v]) => r.getAttribute(k) === v)) : null;
  const target = same ?? table.querySelector('tbody > tr.selected') ?? rows[Math.min(Math.max(mem.index, 0), rows.length - 1)];
  if (target) { target.focus({ preventScroll: true }); return; }
  if (!host.hasAttribute('tabindex')) host.tabIndex = -1;
  host.classList.add('col-table-host');
  host.focus({ preventScroll: true });
}

function buildColumnTable({ storeKey, columns, items, row, cls = '', lead = false, value = null, defaultSort = null, grouping = null, onChange, scope = '', fitCells = false, presorted = false, emptyKeys = null, virtual = false, host = null, orderRuns = null, sessionSort = false }) {
  const st = columnState(storeKey, columns, defaultSort, null, sessionSort);
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const pinned = columns.filter((c) => c.pinned);
  const visible = [...pinned, ...st.order.filter((k) => !st.hidden.has(k) && !emptyKeys?.has(k)).map((k) => byKey.get(k))];
  const pinW = Object.fromEntries(columns.filter((c) => c.pinned || c.fixedWidth).map((c) => [c.key, (c.width ?? PIN_W) - ICON_PAD]));

  const table = el('table', `${cls} col-table`.trim(), { 'data-cols': storeKey });
  const rules = createWidthRules();
  table.widthRules = rules;
  const sel = `${scope ? `${scope} ` : ''}table[data-cols="${storeKey}"]`;
  const base = {};
  let extra = {};
  let measured = false;
  let lastAvail = -1;
  const applyWidths = () => {
    const auto = Object.fromEntries(Object.entries(base).map(([k, w]) => [k, w + (extra[k] ?? 0)]));
    const kept = Object.fromEntries(Object.entries(st.widths).map(([k, w]) => [k, w + (extra[k] ?? 0)]));
    rules.set(Object.entries({ ...auto, ...kept, ...pinW }).map(([k, w]) => `${sel} .c-${k} > .cv { width: ${w}px; }`).join('\n'));
  };
  const distribute = () => {
    extra = {};
    applyWidths();
    const box = table.parentElement;
    if (!box || !table.getClientRects().length) return;
    const avail = availOf(box);
    lastAvail = avail;
    const used = [...table.querySelectorAll('thead th:not(.fill)')].reduce((sum, th) => sum + th.getBoundingClientRect().width, 0);
    const spare = Math.floor(avail - used);
    if (!(spare > 0)) return;
    const growOf = (c) => c.grow ?? ((c.cls ?? '').split(' ').includes('flag') ? 0 : undefined);
    const cand = visible.filter((c) => !c.pinned && !(c.key in st.widths) && c.key in base && growOf(c) !== 0);
    const pref = cand.filter((c) => growOf(c) > 0);
    let pool = pref.length ? pref : cand;
    let byGrow = pref.length > 0;
    if (!pool.length) {
      if (spare >= SLIVER_W) return;
      const own = visible.filter((c) => !c.pinned && !c.fixedWidth && c.key in st.widths && growOf(c) !== 0);
      const grow = own.filter((c) => growOf(c) > 0);
      pool = grow.length ? grow : own.slice(-1);
      byGrow = grow.length > 0;
      if (!pool.length) return;
    }
    const weight = (c) => (byGrow ? growOf(c) : Math.max(1, base[c.key] ?? st.widths[c.key]));
    const total = pool.reduce((sum, c) => sum + weight(c), 0);
    let left = spare;
    for (const c of pool) { extra[c.key] = Math.floor(spare * weight(c) / total); left -= extra[c.key]; }
    extra[pool.at(-1).key] += left;
    applyWidths();
  };
  const relayout = () => (measured ? distribute() : applyWidths());
  applyWidths();
  let observer = null;
  let waiter = null;
  const measure = () => {
    if (!table.isConnected) return;
    if (!table.getClientRects().length) {
      if (!waiter && table.parentElement && typeof ResizeObserver === 'function') {
        waiter = new ResizeObserver(() => { if (table.isConnected && table.getClientRects().length) { waiter.disconnect(); waiter = null; measure(); } });
        waiter.observe(table.parentElement);
      }
      return;
    }
    const range = fitCells ? document.createRange?.() : null;
    const swap = fitCells ? virt.swapIn(300) : null;
    const rows = [...table.querySelectorAll('tbody tr:not(.group-row):not(.spacer)')].slice(0, 300);
    const probes = new Map();
    for (const th of table.querySelectorAll('thead th[data-key]')) {
      const k = th.dataset.key;
      if (k in st.widths || k in pinW || !byKey.get(k)?.sample) continue;
      const probe = el('span', '', { style: 'position:absolute;visibility:hidden;white-space:pre', text: byKey.get(k).sample });
      th.querySelector('.cv').append(probe);
      probes.set(k, probe);
    }
    for (const th of table.querySelectorAll('thead th[data-key]')) {
      const k = th.dataset.key;
      if (k in st.widths || k in pinW) continue;
      const cv = th.querySelector('.cv');
      let w = Math.max(cv.getBoundingClientRect().width, byKey.get(k)?.minWidth ?? 0);
      if (probes.has(k)) w = Math.max(w, probes.get(k).getBoundingClientRect().width);
      if (range?.getBoundingClientRect) {
        for (const tr of rows) {
          const tcv = tr.querySelector(`td.c-${k} > .cv`);
          if (!tcv?.firstChild) continue;
          range.selectNodeContents(tcv);
          w = Math.max(w, range.getBoundingClientRect().width);
        }
      }
      base[k] = Math.ceil(w);
    }
    for (const probe of probes.values()) probe.remove();
    swap?.();
    measured = true;
    distribute();
    virt.calibrate();
    if (typeof ResizeObserver === 'function' && table.parentElement) {
      observer = new ResizeObserver(() => { if (table.isConnected && table.getClientRects().length && availOf(table.parentElement) !== lastAvail) distribute(); });
      observer.observe(table.parentElement);
    }
  };
  const raf = requestAnimationFrame(measure);

  const cell = (tag, c, content, attrs = {}) => {
    const v = el('div', 'cv');
    if (content instanceof Node) v.append(content);
    else if (content !== undefined && content !== null) v.textContent = singleLine(content);
    return el(tag, `c-${c.key} ${c.cls ?? ''}${c.pinned ? ' pin' : c.fixedWidth ? ' fixed' : ''}`.trim(), attrs, v);
  };

  const head = el('tr');
  if (lead) head.append(el('th', 'lead'));
  for (const c of visible) {
    if (c.pinned) {
      const th = cell('th', c, c.icon ? el('span', `mdi mdi-${c.icon} ${c.iconCls ?? ''}`.trim(), { 'aria-hidden': 'true' }) : c.title,
        { title: c.title, 'aria-label': c.title, 'data-key': c.key });
      if (value && st.sort?.key === c.key) th.classList.add('sorted');
      head.append(th);
      continue;
    }
    const th = c.headIcon
      ? cell('th', c, el('span', `mdi mdi-${c.headIcon} head-icon`, { 'aria-hidden': 'true' }), { title: c.tip || c.title, 'aria-label': c.title, 'data-key': c.key })
      : cell('th', c, c.title, { title: c.tip || (value ? t('Nach {column} sortieren', { column: c.title }) : false), 'data-key': c.key });
    if (value && st.sort?.key === c.key) { th.classList.add('sorted'); th.firstChild.append(el('span', `sort-arrow mdi mdi-menu-${st.sort.dir > 0 ? 'up' : 'down'}`)); }
    head.append(th);
  }
  head.append(el('th', 'fill'));
  const thead = el('thead', '', {}, head);
  const wiring = wireColumns(thead, st, columns, {
    width: (th) => th.querySelector('.cv').getBoundingClientRect().width,
    setWidth: relayout,
    resetWidth: onChange,
    onChange,
    onSort: value && ((c) => { st.sort = { key: c.key, dir: st.sort?.key === c.key ? -st.sort.dir : 1 }; st.save(); onChange(); }),
    extras: grouping && (() => [{ label: grouping, on: st.grouped, onClick: () => { st.grouped = !st.grouped; st.save(); onChange(); } }]),
  });

  const tb = el('tbody');
  const span = visible.length + (lead ? 2 : 1);
  let all = [];
  let win = null;
  let rowH = VIRTUAL_ROW_H;
  let headH = VIRTUAL_HEAD_H;
  let calibrated = false;
  let lostFocus = null;
  const rowIdx = new WeakMap();
  const viewH = () => host?.clientHeight || VIRTUAL_VIEW_H;
  const fill = (list) => {
    all = presorted ? list : sortRuns(list, value, st.sort, orderRuns);
    lostFocus = null;
    win = null;
    if (virtual && !presorted && all.length > VIRTUAL_MIN && !all.some((it) => it?.group || it?.spacer !== undefined)) {
      win = windowAt(host?.scrollTop ?? 0);
      drawWindow();
    } else draw(all);
  };
  const windowAt = (scrollTop) => {
    let top = Math.max(0, Math.floor((scrollTop - headH) / rowH) - VIRTUAL_OVERSCAN);
    top = Math.min(top, Math.max(0, all.length - 1));
    if (top > 0 && top % 2 === 0) top -= 1;
    return { top, count: Math.min(all.length - top, Math.ceil(viewH() / rowH) + 2 * VIRTUAL_OVERSCAN) };
  };
  const drawWindow = () => {
    const items = [];
    if (win.top > 0) items.push({ spacer: win.top * rowH });
    for (let i = win.top; i < win.top + win.count; i++) items.push(all[i]);
    const rest = all.length - win.top - win.count;
    if (rest > 0) items.push({ spacer: rest * rowH });
    draw(items, win.top);
  };
  const draw = (list, base = 0) => {
    const trs = [];
    let k = 0;
    for (const it of list) {
      if (it?.spacer !== undefined) { trs.push(spacerRow(it.spacer, span)); continue; }
      const res = row(it);
      if (res.group) { trs.push(groupRow(res.group, span)); continue; }
      const { tr, cells, lead: icon, changed } = res;
      rowIdx.set(tr, base + k++);
      if (lead) tr.append(el('td', 'lead', {}, icon));
      for (const c of visible) {
        const td = cell('td', c, cells[c.key]);
        if (changed?.has(c.key)) td.classList.add('is-changed');
        tr.append(td);
      }
      tr.append(el('td', 'fill'));
      trs.push(tr);
    }
    tb.replaceChildren(...trs);
  };
  fill(items);
  table.append(thead, tb);
  rules.attach(table);

  const rowAt = (i) => (win && i >= win.top && i < win.top + win.count ? tb.children[(win.top > 0 ? 1 : 0) + i - win.top] ?? null : null);
  const shiftTo = (scrollTop, must = null) => {
    const act = globalThis.document?.activeElement;
    const had = act && act.parentElement === tb && rowIdx.has(act) ? rowIdx.get(act) : (act === host ? lostFocus : null);
    win = windowAt(scrollTop);
    if (must !== null && (must < win.top || must >= win.top + win.count)) {
      win.top = Math.max(0, Math.min(must - VIRTUAL_OVERSCAN, all.length - win.count));
      if (win.top > 0 && win.top % 2 === 0) win.top -= 1;
      win.count = Math.min(all.length - win.top, win.count);
    }
    drawWindow();
    lostFocus = null;
    if (had === null) return;
    const tr = rowAt(had);
    if (tr) { tr.focus({ preventScroll: true }); return; }
    lostFocus = had;
    if (host) { if (!host.hasAttribute('tabindex')) host.tabIndex = -1; host.focus({ preventScroll: true }); }
  };
  const onScroll = () => {
    if (!win || !host) return;
    if (!calibrated) calibrate();
    const first = Math.floor((host.scrollTop - headH) / rowH);
    const last = Math.ceil((host.scrollTop + viewH() - headH) / rowH);
    const end = win.top + win.count;
    if ((first < win.top + VIRTUAL_MARGIN && win.top > 0) || (last > end - VIRTUAL_MARGIN && end < all.length)) shiftTo(host.scrollTop);
  };
  function calibrate() {
    if (!win || calibrated || !table.isConnected) return;
    const h = tb.querySelector('tr:not(.spacer)')?.getBoundingClientRect().height;
    if (!(h > 0)) return;
    calibrated = true;
    const hh = table.tHead?.getBoundingClientRect().height;
    if (Math.abs(h - rowH) > 0.01 || (hh > 0 && Math.abs(hh - headH) > 0.01)) { rowH = h; if (hh > 0) headH = hh; shiftTo(host?.scrollTop ?? 0); }
  }
  let scrollAc = null;
  let scrollFrame = 0;
  const virt = {
    windowed: () => !!win,
    items: () => all,
    mapItems(fn) { all = all.map(fn); },
    count: () => all.length,
    indexOf: (tr) => rowIdx.get(tr) ?? -1,
    pageRows: () => Math.max(1, Math.floor((viewH() - headH) / rowH)),
    focusIndex() {
      const act = globalThis.document?.activeElement;
      if (act && act.parentElement === tb && rowIdx.has(act)) return rowIdx.get(act);
      return act === host ? lostFocus : null;
    },
    reveal(i, block = 'nearest') {
      if (!win) return null;
      i = Math.max(0, Math.min(all.length - 1, i));
      let s = host?.scrollTop ?? 0;
      const view = viewH();
      if (block === 'center') s = Math.max(0, i * rowH + rowH / 2 - (view - headH) / 2);
      else if (i * rowH < s) s = i * rowH;
      else if (headH + (i + 1) * rowH > s + view) s = headH + (i + 1) * rowH - view;
      if (host && s !== host.scrollTop) host.scrollTop = s;
      const nearTop = i < win.top + VIRTUAL_MARGIN && win.top > 0;
      const nearEnd = i >= win.top + win.count - VIRTUAL_MARGIN && win.top + win.count < all.length;
      if (nearTop || nearEnd || !rowAt(i)) shiftTo(s, i);
      return rowAt(i);
    },
    swapIn(n) {
      if (!win) return null;
      const keep = [...tb.children];
      const act = globalThis.document?.activeElement;
      const had = act && tb.contains(act) ? act : null;
      const left = all.length - Math.min(n, all.length);
      draw(all.slice(0, n).concat(left > 0 ? [{ spacer: left * rowH }] : []), 0);
      return () => { tb.replaceChildren(...keep); if (had?.isConnected && globalThis.document.activeElement !== had) had.focus({ preventScroll: true }); };
    },
    calibrate,
  };
  return {
    table, setItems: fill, isMeasured: () => measured, virt,
    bind() {
      if (!virtual || !host || scrollAc) return;
      scrollAc = new AbortController();
      host.addEventListener('scroll', () => {
        if (scrollFrame) return;
        scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; onScroll(); });
      }, { signal: scrollAc.signal, passive: true });
      calibrate();
    },
    destroy() { cancelAnimationFrame(raf); cancelAnimationFrame(scrollFrame); scrollAc?.abort(); observer?.disconnect(); waiter?.disconnect(); wiring.destroy(); rules.dispose(); },
  };
}

const keyOf = (v) => (typeof v === 'number' ? v : String(v ?? ''));

const compareKeys = (ka, kb) => (typeof ka === 'number' && typeof kb === 'number' ? ka - kb : NATURAL.compare(String(ka), String(kb)));

const sortedBy = (list, value, sort) => list
  .map((it) => ({ it, k: keyOf(value(it, sort.key)) }))
  .sort((a, b) => compareKeys(a.k, b.k) * sort.dir)
  .map((x) => x.it);

export function sortList(list, sort, value) {
  return sort ? sortedBy(list, value, sort) : list;
}

export function sortState(storeKey, defaultSort = null) {
  let sort = defaultSort;
  try { sort = JSON.parse(viewStorage().getItem(storeKey) || 'null') ?? defaultSort; } catch { }
  return {
    get sort() { return sort; },
    toggle(key) {
      sort = { key, dir: sort?.key === key ? -sort.dir : 1 };
      try { viewStorage().setItem(storeKey, JSON.stringify(sort)); } catch { }
    },
  };
}

export function sortHeader(th, key, ss, onChange) {
  th.classList.add('sortable');
  th.title ||= t('Nach {column} sortieren', { column: th.textContent });
  if (ss.sort?.key === key) { th.classList.add('sorted'); th.append(el('span', `sort-arrow mdi mdi-menu-${ss.sort.dir > 0 ? 'up' : 'down'}`)); }
  th.addEventListener('click', () => { ss.toggle(key); onChange(); });
}

function sortRuns(items, value, sort, orderRuns) {
  if (!value || !sort) return items;
  let runs = [{ head: null, items: [] }];
  for (const it of items) { if (it?.group) runs.push({ head: it, items: [] }); else runs.at(-1).items.push(it); }
  for (const r of runs) r.items = sortedBy(r.items, value, sort);
  if (orderRuns) runs = orderRuns(runs, sort);
  return runs.flatMap((r) => (r.head ? [r.head, ...r.items] : r.items));
}

function spacerRow(px, span) {
  return el('tr', 'spacer', { 'aria-hidden': 'true' }, el('td', '', { colspan: span, style: `height:${px}px;padding:0;border:0` }));
}

function groupRow(g, span) {
  const head = el('div', 'group-head', { style: g.depth ? `margin-left:${g.depth * 16}px` : false },
    el('span', `group-toggle mdi ${g.collapsed ? 'mdi-chevron-down-circle-outline' : 'mdi-chevron-up-circle-outline'}`),
    g.icon ?? null,
    el('span', 'group-title', { text: singleLine(g.title) }),
    el('span', 'group-count', { text: `(${g.count})` }));
  const tr = el('tr', 'group-row', {}, el('td', '', { colspan: span }, head));
  tr.addEventListener('click', g.onToggle);
  if (g.onContext) tr.addEventListener('contextmenu', (e) => { e.preventDefault(); g.onContext(e); });
  return tr;
}

export function wireColumns(thead, st, columns, { width, setWidth, resetWidth, onChange, onSort, extras }) {
  const ac = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: ac.signal });
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const visibleCount = st.order.filter((k) => !st.hidden.has(k)).length;
  let dragKey = null;
  let resizing = false;
  let menu = null;
  let endResize = null;
  for (const th of thead.querySelectorAll('th[data-key]')) {
    const c = byKey.get(th.dataset.key);
    if (c.pinned) { if (onSort) on(th, 'click', () => onSort(c)); continue; }
    th.draggable = true;
    const grip = el('span', 'col-grip', { title: t('Breite ändern (Doppelklick: Standard)') });
    on(grip, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      resizing = true;
      const startX = e.clientX;
      const startW = width(th, c);
      try { grip.setPointerCapture(e.pointerId); } catch { }
      const move = (ev) => { st.widths[c.key] = Math.max(minDragOf(c), Math.round(startW + ev.clientX - startX)); setWidth(c); };
      const up = () => {
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', up);
        resizing = false;
        endResize = null;
        st.save();
      };
      endResize = up;
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
      grip.addEventListener('pointercancel', up);
    });
    on(grip, 'dblclick', (e) => { e.stopPropagation(); delete st.widths[c.key]; st.save(); resetWidth(c); });
    on(grip, 'click', (e) => e.stopPropagation());
    if (!c.fixedWidth) th.append(grip);

    if (onSort) on(th, 'click', () => onSort(c));
    on(th, 'dragstart', (e) => {
      if (resizing) { e.preventDefault(); return; }
      dragKey = c.key;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', c.title);
      th.classList.add('is-dragging');
    });
    on(th, 'dragend', () => {
      dragKey = null;
      thead.querySelectorAll('th').forEach((x) => x.classList.remove('is-dragging', 'drop-before', 'drop-after'));
    });
    on(th, 'dragover', (e) => {
      if (!dragKey || dragKey === c.key) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const r = th.getBoundingClientRect();
      const before = e.clientX < r.left + r.width / 2;
      th.classList.toggle('drop-before', before);
      th.classList.toggle('drop-after', !before);
    });
    on(th, 'dragleave', () => th.classList.remove('drop-before', 'drop-after'));
    on(th, 'drop', (e) => {
      if (!dragKey || dragKey === c.key) return;
      e.preventDefault();
      const r = th.getBoundingClientRect();
      const before = e.clientX < r.left + r.width / 2;
      st.order.splice(st.order.indexOf(dragKey), 1);
      st.order.splice(st.order.indexOf(c.key) + (before ? 0 : 1), 0, dragKey);
      dragKey = null;
      st.save();
      onChange();
    });
  }
  on(thead, 'contextmenu', (e) => {
    e.preventDefault();
    menu?.destroy();
    menu = openColumnMenu(e.clientX, e.clientY, st.order.map((k) => byKey.get(k)), st.hidden, (key) => {
      if (st.hidden.has(key)) st.hidden.delete(key);
      else if (visibleCount > 1) st.hidden.add(key);
      else return;
      st.save();
      onChange();
    }, extras?.() ?? [], () => { menu = null; }, e.target?.closest?.('dialog[open]') ?? document.body,
    typeof st.reset === 'function' ? { disabled: st.isDefault(), onClick: () => { st.reset(); onChange(); } } : null);
  });
  return {
    destroy() {
      endResize?.();
      menu?.destroy();
      ac.abort();
    },
  };
}

const MENU_OPEN_EVENT = 'openknx:col-menu-open';

function openColumnMenu(x, y, cols, hidden, onToggle, extras = [], onClose, host = document.body, reset = null) {
  document.dispatchEvent(new CustomEvent(MENU_OPEN_EVENT));
  const ac = new AbortController();
  const opts = (capture) => ({ signal: ac.signal, capture });
  const menu = el('div', 'col-menu', { role: 'menu' });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    ac.abort();
    menu.remove();
    onClose?.();
  };
  const entry = (label, on, onClick) => {
    const item = el('div', 'col-menu-item', { role: 'menuitemcheckbox', 'aria-checked': String(on) },
      el('span', `col-menu-check${on ? ' is-on' : ''}`, {}, on ? el('span', 'mdi mdi-check') : null),
      el('span', 'col-menu-text', { text: label }));
    item.addEventListener('click', () => { close(); onClick(); });
    menu.append(item);
  };
  for (const ex of extras) entry(ex.label, ex.on, ex.onClick);
  if (extras.length) menu.append(el('div', 'col-menu-sep', { role: 'separator' }));
  for (const c of cols) entry(c.title, !hidden.has(c.key), () => onToggle(c.key));
  if (reset) {
    menu.append(el('div', 'col-menu-sep', { role: 'separator' }));
    const item = el('div', `col-menu-item col-menu-reset${reset.disabled ? ' is-disabled' : ''}`, { role: 'menuitem', 'aria-disabled': reset.disabled ? 'true' : false },
      el('span', 'col-menu-check'),
      el('span', 'col-menu-text', { text: t('Standardeinstellung') }));
    item.addEventListener('click', () => { if (reset.disabled) return; close(); reset.onClick(); });
    menu.append(item);
  }
  host.append(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.round(Math.max(0, Math.min(x, innerWidth - r.width - 2)))}px`;
  menu.style.top = `${Math.round(Math.max(0, Math.min(y, innerHeight - r.height - 2)))}px`;
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) close(); }, opts(true));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }, opts(true));
  window.addEventListener('blur', close, opts(false));
  window.addEventListener('resize', close, opts(false));
  document.addEventListener('wheel', close, opts(true));
  document.addEventListener(MENU_OPEN_EVENT, close, opts(false));
  return { element: menu, destroy: close };
}
