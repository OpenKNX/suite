import { dptLabel } from '../core/logic.js';
import { sizeBits, singleLine } from '../core/format.js';
import { createDeviceQuery } from './device-search-fields.js';
import { deviceSearchText } from './device-search-state.js';
import { allObjs, hasCoTreeFlag, countComs } from '../core/model.js';
import { highlightOn } from './highlight-layer.js';
import { comKey } from '../core/group-addresses.js';
import { mapComKey, mapGaKey } from '../core/link-map-ops.js';
import { effectiveCom, comRef, changedComFields, comName, comFunctionText } from '../core/com-settings.js';
import { columnState, createColumnTable } from './column-table.js';
import { createContextMenu } from './context-menu.js';
import { setRefDrag } from './object-ref-drag.js';
import { COM_DRAG_TYPE, GA_DRAG_TYPE, MULTI_DRAG_TYPE, isGaDrag, isComDrag, isAssocDrag, isMultiDrag, gaDragIds } from './topology-tree.js';
import { linkText } from './link-drag.js';
import { linkSizeReason } from './link-next.js';
import { comLabel } from '../core/link-rules.js';
import { objectSizeBits } from '../core/dpt.js';
import { $, el, onDoubleClick } from './dom.js';
import { t } from './i18n.js';
import { gaTipContent } from './ga-tip.js';
import { setTip, refreshTip } from './tooltip.js';
import { isDeleteKey, isSelectAll, inField, mod } from './keys.js';
import { createRowNav, navTarget, syncTabStops } from './table-keys.js';
import { appTitle } from '../device/state.js';
import { uiSelect } from './ui-select.js';
import { N_ } from '../core/i18n.js';
import { koSecure } from '../core/group-security.js';
import { assocSecureCell } from './secure-shield.js';
import { bindLinkItemClick, linkOpenItems, runLinkOpen } from './link-item-click.js';
import { revealRow } from './reveal-row.js';
import { createTableSelection } from './table-select.js';
import { foldMenuItems, FOLD_TOGGLE, FOLD_EXPAND_ALL, FOLD_COLLAPSE_OTHERS } from './fold-menu.js';

const GA_TIP_DELAY = 0;

const KO_SEARCH_COLUMNS = { nr: 'nr', name: 'name', fn: 'funktion', desc: 'beschreibung', linked: 'verbunden', ga: 'ga', size: 'laenge', dpt: 'dpt', prio: 'prio' };
export const KO_COLUMNS = [
  { key: 'secure', title: N_('Sicherheit'), pinned: true, icon: 'shield' },
  { key: 'nr', title: N_('Nummer'), cls: 'nr' },
  { key: 'name', title: N_('Name') },
  { key: 'fn', title: N_('Objektfunktion') },
  { key: 'desc', title: N_('Beschreibung'), hidden: true },
  { key: 'linked', title: N_('Verbunden mit'), hidden: true },
  { key: 'ga', title: N_('Gruppenadressen'), hidden: true },
  { key: 'size', title: N_('Länge') },
  { key: 'c', title: N_('K'), tip: N_('Kommunikation'), cls: 'flag' },
  { key: 'r', title: N_('L'), tip: N_('Lesen'), cls: 'flag' },
  { key: 'w', title: N_('S'), tip: N_('Schreiben'), cls: 'flag' },
  { key: 't', title: N_('Ü'), tip: N_('Übertragen'), cls: 'flag' },
  { key: 'u', title: N_('A'), tip: N_('Aktualisieren'), cls: 'flag' },
  { key: 'dpt', title: N_('Datentyp') },
  { key: 'prio', title: N_('Priorität') },
  { key: 'i', title: N_('I'), tip: N_('Lesen bei Init'), cls: 'flag', hidden: true },
  { key: 'links', title: N_('Anzahl der Verknüpfungen'), hidden: true },
];
const PROJECT_COLS = { linked: { minWidth: 120 }, ga: { minWidth: 80 } };
export const koColumns = (mode) => KO_COLUMNS
  .filter((c) => !(mode === 'catalog' && ['linked', 'ga', 'links', 'secure'].includes(c.key)))
  .map((c) => {
    const o = { ...c, title: t(c.title), ...(c.tip ? { tip: t(c.tip) } : {}) };
    if (mode === 'project' && c.key in PROJECT_COLS) { delete o.hidden; Object.assign(o, PROJECT_COLS[c.key]); }
    return o;
  });

export const linkedNames = (gas) => gas.map((g) => g.name).filter(Boolean).join(', ');
const firstLinkedName = (gas) => gas[0]?.name || '';

export function linkedGas(pl, key) {
  return (pl?.links?.[key] ?? []).map((id) => ({ id, text: pl.gaText(id), name: pl.gaName(id) ?? '' })).filter((g) => g.text);
}

export function linkMenu(linked, ko, { linkOff = '' } = {}) {
  const items = [
    { action: 'link', icon: 'link-variant', label: t('Verbinden mit…'), disabled: !!linkOff, title: linkOff || undefined },
    { action: 'unlink', icon: 'link-variant-off', label: t('Alle trennen'), shortcut: 'delete', disabled: !linked },
  ];
  if (!ko) return items;
  return [...items, { separator: true },
    { action: 'copy-ko', icon: 'content-copy', label: t('Kopieren'), shortcut: 'mod+c', disabled: !!ko.copyOff, title: ko.copyOff || undefined },
    { action: 'paste-ko', icon: 'content-paste', label: t('Einfügen'), shortcut: 'mod+v', disabled: !!ko.pasteOff, title: ko.pasteOff || undefined }];
}

export function comBadge(state, total) {
  const n = selectedComs(state).length;
  return n > 1 ? `${n} / ${total}` : String(total);
}
export function selectedComs(state) {
  const hl = state?.highlightCo?.split('@')[0];
  if (!hl) return [];
  const sel = Array.isArray(state.comSel) ? state.comSel : [];
  return sel.includes(hl) ? sel : [hl];
}

function dptSelect(o, pl, vs, rerender) {
  const items = pl.dptItems(o);
  const sel = uiSelect('cell-select', { 'aria-label': t('Datentyp') },
    items.map((x) => ({ value: x.value ?? '', label: `${x.level ? '\u00a0\u00a0' : ''}${x.label}`, disabled: x.value === null || x.value === undefined, selected: x.value === (o.own?.dpt ? o.dpt : (o.dpt ?? '')) })));
  const done = (commit) => {
    if (vs.dptEdit !== o.id) return;
    vs.dptEdit = null;
    if (commit && sel.value !== (o.dpt ?? '')) pl.setDpt(o, sel.value);
    else rerender();
  };
  sel.addEventListener('change', () => done(true));
  sel.addEventListener('blur', () => { if (sel.isOpen()) return; if (sel.isConnected) done(false); else if (vs.dptEdit === o.id) vs.dptEdit = null; });
  sel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } });
  sel.addEventListener('click', (e) => e.stopPropagation());
  sel.addEventListener('dblclick', (e) => e.stopPropagation());
  queueMicrotask(() => { if (sel.isConnected) sel.focus(); });
  return sel;
}

export function createKoTable(ctx) {
  const deviceQuery = createDeviceQuery();
  const tables = new Map();
  const sels = new Map();
  const menu = createContextMenu();
  let menuSlot = null;
  function releaseComs(slot) {
    tables.get(slot)?.destroy();
    tables.delete(slot);
    sels.get(slot)?.destroy();
    sels.delete(slot);
    if (menuSlot === slot) { menu.close(); menuSlot = null; }
  }

  function wireLinks(tr, o, { pl, label, slot, dragged, menuComs, info, select, marked, dptEdit, mapSources, mapTargets, gasFit }) {
    tr.draggable = true;
    tr.addEventListener('dragstart', (e) => {
      const coms = dragged();
      const own = info(o);
      const map = coms.length >= 2 && pl.mapDrop ? mapSources() : [];
      pl.drag.start(e, { type: COM_DRAG_TYPE, data: JSON.stringify({ prj: pl.prj, dev: pl.dev, com: own.com, number: own.number, coms, ...(map.length >= 2 && { map }) }),
        icon: 'swap-horizontal', iconCls: 'is-com' });
      if (map.length >= 2) e.dataTransfer.setData(MULTI_DRAG_TYPE, JSON.stringify({ title: pl.devTitle ?? '', head: pl.devHead }));
    });
    tr.addEventListener('dragover', (e) => {
      if (!isGaDrag(e.dataTransfer) && !(isComDrag(e.dataTransfer) && !isAssocDrag(e.dataTransfer))) return;
      if (pl.drag.accept(e, linkText(label), { selected: isGaDrag(e.dataTransfer) && marked().length > 0 })) tr.classList.add('is-link-target');
      else tr.classList.remove('is-link-target');
    });
    tr.addEventListener('dragleave', (e) => { if (!tr.contains(e.relatedTarget)) tr.classList.remove('is-link-target'); });
    tr.addEventListener('drop', (e) => {
      tr.classList.remove('is-link-target');
      if (isComDrag(e.dataTransfer) && !isGaDrag(e.dataTransfer)) {
        if (isAssocDrag(e.dataTransfer)) return;
        if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (isMultiDrag(e.dataTransfer) && pl.mapDrop) { pl.mapDrop({ dt: e.dataTransfer, ...mapTargets() }); return; }
        pl.dropCom?.(e.dataTransfer, info(o));
        return;
      }
      if (!isGaDrag(e.dataTransfer) || e.ctrlKey || e.shiftKey || e.metaKey) return;
      if (!e.altKey && isMultiDrag(e.dataTransfer) && pl.mapDrop) {
        const tg = mapTargets(true);
        if (tg) { e.preventDefault(); pl.mapDrop({ dt: e.dataTransfer, ...tg }); return; }
        const ids = gaDragIds(e.dataTransfer);
        if (ids.length >= 2 && !gasFit(ids)) { e.preventDefault(); pl.mapDrop({ dt: e.dataTransfer, ...mapTargets() }); return; }
      }
      const coms = e.altKey ? marked() : [info(o)];
      if (!coms.length) return;
      e.preventDefault();
      const gas = gaDragIds(e.dataTransfer);
      if (gas.length) pl.link({ coms, gas });
    });
    tr.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      select(e, { keep: true });
      menuSlot = slot;
      const coms = menuComs();
      const linked = coms.reduce((n, c) => n + c.gas, 0);
      const own = info(o);
      const ko = pl.koClip ? { copyOff: own.gas ? '' : t('Kommunikationsobjekt {nr} hat keine Gruppenadressen.', { nr: own.number }), pasteOff: pl.koClip() } : undefined;
      const dptCell = dptEdit && e.target.closest?.('td.c-dpt');
      menu.open([...(dptCell ? [{ action: 'edit-dpt', icon: 'pencil', label: t('Datentyp bearbeiten'), gesture: 'dblclick' }, { separator: true }] : []), ...linkMenu(linked, ko, { linkOff: linkSizeReason(coms) })], e.clientX, e.clientY, (action) => {
        if (action === 'edit-dpt') dptEdit();
        else if (action === 'link') pl.openLinkDialog(coms);
        else if (action === 'unlink') pl.unlinkAll(coms.filter((c) => c.gas));
        else if (action === 'copy-ko') pl.copyKo(own);
        else if (action === 'paste-ko') pl.pasteKo(own);
      }, { target: e.target });
    });
  }

  function readonlyOpenMenu(sp, open, label, slot, pre) {
    sp.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pre?.(e);
      menuSlot = slot;
      menu.open(linkOpenItems(label).filter((x) => !x.separator), e.clientX, e.clientY, (action) => { runLinkOpen(action, open); }, { target: e.target });
    });
  }

  function renderComsContent(host = $('#content'), { state = ctx.S, slot = 'main', search = deviceSearchText(ctx, 'main', 'coms'), rerender = () => ctx.render(true), syncBadge = null } = {}) {
    const many = slot === 'main' ? ctx.multiDevices?.() : null;
    if (many) { renderMultiComs(host, many, slot, search); return; }
    const vs = state;
    const st = ctx.S;
    const nameOf = (o) => comName(st.model, st.values, o);
    const fnOf = (o) => comFunctionText(st.model, st.values, o);
    const pl = ctx.projectLinks?.(slot) ?? null;
    const changed = new Map();
    const eff = (o) => {
      if (!pl?.coms) return o;
      const e = effectiveCom(o, pl.coms[comRef(st.appId, o.id)]);
      if (highlightOn(ctx, slot)) changed.set(o.id, changedComFields(o, e));
      return e;
    };
    const keyOf = (o) => comKey(st.appId, o.oid) ?? o.oid;
    const gasMemo = new Map();
    const gasOf = (o) => {
      if (!pl) return [];
      if (!gasMemo.has(o.id)) gasMemo.set(o.id, linkedGas(pl, keyOf(o)));
      return gasMemo.get(o.id);
    };
    const secureMemo = new Map();
    const secureOf = (o) => {
      if (!pl?.gaSecure) return false;
      if (!secureMemo.has(o.id)) secureMemo.set(o.id, koSecure({ parked: pl.secure.parked, secure: pl.secure.device, gas: (pl.links?.[keyOf(o)] ?? []).map(pl.gaSecure).filter(Boolean) }));
      return secureMemo.get(o.id);
    };
    const prio = { Low: t('Niedrig'), High: t('Hoch'), Alert: t('Alarm') };
    const prioText = (o) => prio[pl ? o.prio || 'Low' : o.prio] ?? o.prio ?? '';
    const q = deviceQuery('coms', search, { project: !!pl, gaStyle: pl?.gaStyle }, slot);
    const none = (v) => (v === '' || v === undefined || v === null ? undefined : v);
    const koValue = (o, k) => {
      switch (k) {
        case 'nr': return String(o.number);
        case 'name': return none(nameOf(o));
        case 'funktion': return none(fnOf(o));
        case 'beschreibung': return none(o.desc);
        case 'dpt': return o.dpt ? [o.dpt, dptLabel(o.dpt), ...(pl?.dptText ? [pl.dptText(o.dpt)] : [])] : undefined;
        case 'ga': { const l = gasOf(o).map((g) => g.text); return l.length ? l : undefined; }
        case 'verbunden': { const l = gasOf(o).map((g) => g.name).filter(Boolean); return l.length ? l : undefined; }
        case 'flags': return none(['c', 'r', 'w', 't', 'u', 'i'].filter((f) => o.flags[f]).map((f) => t(KO_COLUMNS.find((c) => c.key === f).title)).join(' '));
        case 'laenge': return none(o.size);
        case 'prio': return none(prioText(o));
        default: return undefined;
      }
    };
    const match = (o) => !q || q.match((k) => koValue(o, k));
    const byNumber = (list) => list.map(eff).filter(match).sort((x, y) => x.number - y.number);
    vs.comCollapsed ??= new Set();
    st.useCoFlag ??= hasCoTreeFlag(st.model.dynamic);
    const root = { key: 'root', title: appTitle(st), icon: null, ...ctx.buildComTree(st.model.dynamic, st.useCoFlag) };
    const grouped = columnState('openknx.cols.coms', koColumns(pl ? 'project' : 'catalog')).grouped;
    const items = byNumber(grouped ? root.objs : allObjs(root));
    const groupKeys = [];
    if (grouped) (function walk(groups, path) {
      for (const g of groups) {
        const trail = [...path, g.title];
        const own = byNumber(g.objs);
        if (own.length) {
          const collapsed = vs.comCollapsed.has(g.key);
          groupKeys.push(g.key);
          items.push({ group: {
            title: trail.join(' > '), count: own.length, depth: 0, collapsed,
            nr: { min: own[0].number, max: own.at(-1).number },
            onToggle: () => { if (collapsed) vs.comCollapsed.delete(g.key); else vs.comCollapsed.add(g.key); rerender(); },
            onContext: (e) => {
              menuSlot = slot;
              menu.open(foldMenuItems({ foldable: true, open: !collapsed }), e.clientX, e.clientY, (action) => {
                if (action === FOLD_TOGGLE) { if (collapsed) vs.comCollapsed.delete(g.key); else vs.comCollapsed.add(g.key); }
                else if (action === FOLD_EXPAND_ALL) vs.comCollapsed.clear();
                else { for (const k of groupKeys) vs.comCollapsed.add(k); if (action === FOLD_COLLAPSE_OTHERS) vs.comCollapsed.delete(g.key); }
                rerender();
              }, { target: e.target });
            },
          } });
          if (!collapsed) items.push(...own);
        }
        walk(g.groups, trail);
      }
    })(root.groups, []);

    const sel = new Set(pl ? selectedComs(vs) : [vs.highlightCo?.split('@')[0]].filter(Boolean));
    const byId = new Map(items.filter((x) => !x.group).map((x) => [x.id, x]));
    const art = el('article', 'page page--table');
    const reveal = (row) => revealRow(row);
    const comTotal = () => (st === ctx.S ? ctx.countComs(st.model.dynamic) : countComs(st.model, st.values, st.model.dynamic));
    let ts = null;
    let pulling = false;
    let handled = false;
    const pull = () => {
      if (!ts) return;
      const hl = vs.highlightCo?.split('@')[0] ?? null;
      pulling = true;
      try {
        const list = pl ? selectedComs(vs) : hl ? [hl] : [];
        ts.set({ ids: list, active: hl, anchor: hl ? (list.includes(vs.comAnchor) ? vs.comAnchor : hl) : null });
      } finally { pulling = false; }
    };
    const keepSelect = (id, context, only = false) => {
      pull();
      handled = false;
      const was = ts.has(id);
      if (only) ts.click(id); else if (was || context) ts.contextSelect(id); else ts.click(id);
      if ((only || !handled) && (was || context)) reselect(true);
    };
    const reselect = (props = false) => {
      if (vs.dptEdit) { rerender(); return; }
      const now = new Set(pl ? selectedComs(vs) : [vs.highlightCo?.split('@')[0]].filter(Boolean));
      const rows = [...art.querySelectorAll('tr[data-ref]')];
      for (const r of rows) { const on = now.has(r.dataset.ref); if (r.classList.contains('selected') !== on) r.classList.toggle('selected', on); }
      if (pl) syncTabStops(art, 'tr[data-ref]');
      if (slot === 'main') { const badge = document.getElementById('badge-coms'); if (badge) badge.textContent = comBadge(vs, comTotal()); } else syncBadge?.();
      if (pl && slot === 'main') ctx.noteUpperSel?.(st);
      const hl = vs.highlightCo?.split('@')[0];
      const lead = rows.find((r) => r.dataset.ref === hl && r.classList.contains('selected'));
      if (art.contains(document.activeElement) && lead && document.activeElement !== lead) lead.focus({ preventScroll: true });
      reveal(lead ?? art.querySelector('tr.selected'));
      if (props && pl) {
        if (lead) vs.areaFocus = { kind: 'com', id: lead.dataset.ref };
        ctx.syncFocus?.();
        ctx.renderProps?.();
      }
    };
    const infoOf = (x) => ({ com: keyOf(x), number: x.number, label: comLabel({ number: x.number, text: nameOf(x), fn: fnOf(x) }), name: nameOf(x), fn: fnOf(x), bits: objectSizeBits(x.size), gas: gasOf(x).length });
    const mapItem = ({ o, group }) => ({
      key: mapComKey(pl.dev, keyOf(o)), kind: 'com', number: o.number, texts: [nameOf(o), fnOf(o)], context: [group, pl.devName].filter(Boolean),
      dpt: o.dpt || '', bits: objectSizeBits(o.size), flags: { ...o.flags }, linked: gasOf(o).map((g) => g.text), linkedKeys: gasOf(o).map((g) => mapGaKey(g.id)), app: st.appId,
      ref: { kind: 'com', dev: pl.dev, com: keyOf(o) },
    });
    const shownRows = () => {
      let group = '';
      const out = [];
      for (const it of tables.get(slot)?.displayItems() ?? items) {
        if (it.group) { group = it.group.title; continue; }
        out.push({ o: it, group });
      }
      return out;
    };
    const nav = createRowNav(art, 'tr[data-ref]');
    if (pl) {
      art.addEventListener('keydown', (e) => {
        const tgt = e.target;
        if (e.defaultPrevented || !(tgt === art || tgt.matches?.('tr[data-ref]')) || inField(tgt)) return;
        const rows = [...art.querySelectorAll('tr[data-ref]')];
        const cur = tgt.matches?.('tr[data-ref]') ? tgt : rows.find((r) => r.classList.contains('selected')) ?? null;
        const go = navTarget(e, rows, cur);
        if (go) { e.preventDefault(); nav.go(go.tr, go.shift, e.repeat); return; }
        if (!['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) nav.flush();
        if (!isSelectAll(e)) return;
        e.preventDefault();
        if (!rows.length) return;
        pull();
        ts.selectAll(cur ?? rows[0]);
      });
      art.addEventListener('focusin', () => syncTabStops(art, 'tr[data-ref]'));
      art.addEventListener('pointerdown', () => nav.cancel(), { capture: true });
      art.addEventListener('focusout', (e) => { if (!art.contains(e.relatedTarget)) nav.cancel(); });
    }
    if (pl && !pl.readonly && pl.mapDrop) {
      const free = (e) => !e.target.closest?.('tr[data-ref]');
      art.addEventListener('dragover', (e) => {
        const dt = e.dataTransfer;
        const ok = isMultiDrag(dt) && (isGaDrag(dt) || (isComDrag(dt) && !isAssocDrag(dt))) && free(e) && pl.drag.accept(e, linkText(pl.devTitle || t('Kommunikationsobjekte')));
        art.classList.toggle('is-link-target', !!ok);
      }, true);
      art.addEventListener('dragleave', (e) => { if (!art.contains(e.relatedTarget)) art.classList.remove('is-link-target'); }, true);
      art.addEventListener('drop', (e) => {
        art.classList.remove('is-link-target');
        const dt = e.dataTransfer;
        if (!free(e) || !isMultiDrag(dt) || !(isGaDrag(dt) || (isComDrag(dt) && !isAssocDrag(dt))) || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        pl.mapDrop({ dt, targets: shownRows().map(mapItem), targetTitle: pl.devHead ?? pl.devTitle, offsetStart: null });
      }, true);
    }
    if (pl && !pl.readonly && pl.copyKo) {
      art.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        if (e.defaultPrevented || !mod(e) || e.shiftKey || e.altKey || (k !== 'c' && k !== 'v')) return;
        if (!(e.target === art || e.target.matches?.('tr[data-ref]')) || inField(e.target)) return;
        const sel = window.getSelection?.();
        if (sel?.toString() && !(e.target !== art && sel.anchorNode && !art.contains(sel.anchorNode))) return;
        const o = byId.get(vs.highlightCo) ?? byId.get(selectedComs(vs)[0]);
        if (!o) return;
        e.preventDefault();
        e.stopPropagation();
        nav.flush();
        if (k === 'c') pl.copyKo(infoOf(o)); else pl.pasteKo(infoOf(o));
      });
    }
    if (pl && !pl.readonly) {
      art.addEventListener('keydown', (e) => {
        if (!isDeleteKey(e) || e.defaultPrevented || !(e.target === art || e.target.matches?.('tr'))) return;
        nav.flush();
        const coms = selectedComs(vs).map((id) => byId.get(id)).filter(Boolean).map(infoOf).filter((c) => c.gas);
        if (!coms.length) return;
        e.preventDefault();
        pl.unlinkAll(coms);
      });
    }
    const prioRank = { Low: 0, High: 1, Alert: 2 };
    const hadFocus = host.contains(document.activeElement);
    releaseComs(slot);
    ts = createTableSelection(art, {
      attr: 'data-ref', rowSel: 'tr[data-ref]', multi: !!pl, keys: false,
      paint: () => {},
      onChange: ({ ids, active, anchor, source }) => {
        if (pulling) return;
        vs.comSel = ids; vs.comAnchor = anchor; vs.highlightCo = active;
        handled = true;
        reselect(source === 'select-all' || source === 'context');
      },
    });
    sels.set(slot, ts);
    for (const ev of ['mousedown', 'click', 'contextmenu']) art.addEventListener(ev, pull, true);
    pull();
    tables.set(slot, createColumnTable(art, {
      storeKey: 'openknx.cols.coms', cls: 'data-table', columns: koColumns(pl ? 'project' : 'catalog'), items, lead: true,
      search: q ? { query: q, fields: KO_SEARCH_COLUMNS } : null,
      defaultSort: { key: 'nr', dir: 1 }, grouping: t('Nach Kanälen gruppieren'),
      orderRuns: (runs, sort) => {
        if (sort.key !== 'nr') return runs;
        const key = (r) => (sort.dir > 0 ? r.head.group.nr.min : r.head.group.nr.max);
        return [...runs.filter((r) => !r.head), ...runs.filter((r) => r.head).sort((x, y) => (key(x) - key(y)) * sort.dir)];
      },
      value: (o, k) => {
        if (k === 'nr') return o.number;
        if (k === 'secure') return secureOf(o) ? 1 : 0;
        if (k === 'name') return nameOf(o);
        if (k === 'fn') return fnOf(o);
        if (k === 'size') return sizeBits(o.size);
        if (k === 'prio') return prioRank[o.prio] ?? 0;
        if (k === 'dpt') return o.dpt || '';
        if (k in o.flags) return o.flags[k] ? 0 : 1;
        if (pl && k === 'ga') return gasOf(o).map((g) => g.text).join(', ');
        if (pl && k === 'linked') return firstLinkedName(gasOf(o));
        if (pl && k === 'links') return gasOf(o).length;
        return o[k] ?? '';
      },
      onChange: () => rerender(),
      row: (o) => {
        if (o.group) return { group: o.group };
        const f = o.flags;
        const tr = el('tr', sel.has(o.id) ? 'selected' : '', { 'data-ref': o.id, 'data-name': o.name });
        const select = (e, opt) => keepSelect(o.id, e?.type === 'contextmenu', !!opt?.only);
        if (pl && !pl.readonly && pl.dptItems) onDoubleClick(tr, (e) => { if (e.target.closest?.('td.c-dpt')) vs.dptEdit = o.id; });
        let dpt = el('span', '', { text: pl?.dptText ? pl.dptText(o.dpt) : dptLabel(o.dpt), title: o.dpt || false });
        if (pl && !pl.readonly && pl.dptItems) {
          if (vs.dptEdit === o.id) dpt = dptSelect(o, pl, vs, rerender);
        }
        const gas = gasOf(o);
        if (pl) tr.tabIndex = -1;
        if (pl && !pl.readonly) {
          const info = infoOf;
          const chosen = () => { const ids = selectedComs(vs); return ids.includes(o.id) ? ids.map((id) => byId.get(id)).filter(Boolean) : [o]; };
          const menuComs = () => chosen().map(info);
          const marked = () => selectedComs(vs).map((id) => byId.get(id)).filter(Boolean).map(info);
          const mapSources = () => { const on = new Set(chosen().map((x) => x.id)); return shownRows().filter((r) => on.has(r.o.id)).map(mapItem); };
          const mapTargets = (only = false) => {
            const rows = shownRows();
            const ids = selectedComs(vs);
            if (ids.length >= 2 && ids.includes(o.id)) return { targets: rows.filter((r) => ids.includes(r.o.id)).map(mapItem), targetTitle: pl.devHead ?? pl.devTitle, offsetStart: null };
            return only ? null : { targets: rows.map(mapItem), targetTitle: pl.devHead ?? pl.devTitle, offsetStart: o.number };
          };
          wireLinks(tr, o, { pl, label: comLabel({ number: o.number, text: nameOf(o), fn: fnOf(o) }), slot, dragged: menuComs, menuComs, info, select, marked, mapSources, mapTargets, gasFit: (ids) => pl.gasFit(ids, mapItem({ o, group: '' })),
            dptEdit: pl.dptItems ? () => { vs.dptEdit = o.id; rerender(); } : null });
        }
        if (pl?.dragRef) {
          tr.draggable = true;
          tr.addEventListener('dragstart', (e) => {
            const ref = pl.dragRef(o);
            if (ref) setRefDrag(e.dataTransfer, ref); else if (!e.dataTransfer.types.length) e.preventDefault();
          });
        }
        const live = !!pl && !pl.readonly;
        const refDrag = (e, x) => { const ref = pl.dragRef?.(x); if (ref) setRefDrag(e.dataTransfer, ref); };
        const gaMenu = (sp, x, g, i, openGa, sub) => {
          sp.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            select(e, { only: true });
            menuSlot = slot;
            const own = infoOf(x);
            const cur = sp.isConnected ? sp : host.querySelector(`tr[data-ref="${CSS.escape(x.id)}"] ${sub}`) ?? sp;
            cur.classList.add('is-menu');
            menu.open([
              { header: true, icon: 'view-grid-outline', iconCls: 'is-ga', label: `${g.text} ${g.name ?? ''}`.trim() },
              { separator: true },
              ...linkOpenItems(t('Öffnen')),
              { action: 'send', icon: 'send-outline', label: t('Sendend setzen'), disabled: i === 0 },
              { action: 'unlink', icon: 'link-variant-off', label: t('Trennen') },
              { action: 'copy-ga', icon: 'content-copy', label: t('Kopieren') },
            ], e.clientX, e.clientY, (action) => {
              if (runLinkOpen(action, openGa)) return;
              if (action === 'send') pl.sendGa(own, g.id);
              else if (action === 'unlink') pl.unlinkGa(own, g.id);
              else if (action === 'copy-ga') pl.copyGa(own, g.id);
            }, { target: e.target, onClose: () => cur.classList.remove('is-menu') });
            if (!menu.element) cur.classList.remove('is-menu');
          });
        };
        const linkedCell = (x, list) => {
          const name = singleLine(firstLinkedName(list));
          if (!name) return '';
          const sp = el('span', `ko-link-item is-ga-obj ${live ? 'is-live' : 'is-open'}`, { text: name });
          const openFirst = (opt) => (opt ? pl.openGa?.(list[0].id, opt) : pl.openGa?.(list[0].id));
          bindLinkItemClick(sp, openFirst, () => select({}, { only: true }));
          if (!live) readonlyOpenMenu(sp, openFirst, t('Öffnen'), slot, (e) => select(e, { only: true }));
          if (live) {
            gaMenu(sp, x, list[0], 0, openFirst, '.c-linked .ko-link-item');
            sp.draggable = true;
            sp.addEventListener('dragstart', (e) => {
              e.stopPropagation();
              const own = infoOf(x);
              pl.drag.start(e, { type: COM_DRAG_TYPE, data: JSON.stringify({ prj: pl.prj, dev: pl.dev, com: own.com, number: own.number, coms: [own] }),
                icon: 'swap-horizontal', iconCls: 'is-com' });
              refDrag(e, x);
            });
          }
          return sp;
        };
        const gaTip = (sp, x, g) => {
          if (!pl?.gaAssocs) return;
          const redraw = () => refreshTip(sp);
          const own = keyOf(x);
          sp.addEventListener('pointerenter', () => pl.gaAssocs(g.id, { onLoad: redraw, retry: true }));
          setTip(sp, () => gaTipContent({ text: g.text, name: g.name, dpt: pl.gaDpt?.(g.id), res: pl.gaAssocs(g.id, { onLoad: redraw }),
            skip: (r) => r.dev === pl.dev && r.com === own }), { delay: GA_TIP_DELAY, at: 'element' });
        };
        const gaCell = (x, list) => {
          if (!list.length) return '';
          const wrap = el('span', 'ko-ga-list');
          list.forEach((g, i) => {
            if (i) wrap.append(', ');
            const sp = el('span', `ko-link-item is-ga-obj ${live ? 'is-live' : 'is-open'}`, { text: g.text, 'data-ga': g.id });
            const openGa = (opt) => (opt ? pl.openGa?.(g.id, opt) : pl.openGa?.(g.id));
            bindLinkItemClick(sp, openGa, () => select({}, { only: true }));
            gaTip(sp, x, g);
            if (!live) readonlyOpenMenu(sp, openGa, t('Öffnen'), slot, (e) => select(e, { only: true }));
            if (live) {
              sp.draggable = true;
              sp.addEventListener('dragstart', (e) => {
                e.stopPropagation();
                pl.drag.start(e, { type: GA_DRAG_TYPE, data: JSON.stringify([g.id]), icon: 'view-grid-outline', iconCls: 'is-ga' });
                refDrag(e, x);
              });
              gaMenu(sp, x, g, i, openGa, `.c-ga .ko-link-item[data-ga="${g.id}"]`);
            }
            wrap.append(sp);
          });
          return wrap;
        };
        return {
          tr,
          changed: changed.get(o.id),
          lead: el('span', 'mdi mdi-swap-horizontal'),
          cells: {
            nr: o.number, secure: secureOf(o) ? assocSecureCell() : '',
            name: nameOf(o), fn: fnOf(o), desc: o.desc, size: o.size,
            c: f.c ? t('K') : '-', r: f.r ? t('L') : '-', w: f.w ? t('S') : '-', t: f.t ? t('Ü') : '-', u: f.u ? t('A') : '-', i: f.i ? t('I') : '-',
            dpt, prio: prioText(o),
            linked: linkedCell(o, gas), ga: gaCell(o, gas), links: pl ? String(gas.length) : '',
          },
        };
      },
    }));
    host.replaceChildren(art);
    if (pl) syncTabStops(art, 'tr[data-ref]');
    const hl = vs.highlightCo?.split('@')[0];
    const lead = [...art.querySelectorAll('tr[data-ref]')].find((r) => r.dataset.ref === hl && r.classList.contains('selected'));
    if (hadFocus) (lead ?? art.querySelector('tr.selected'))?.focus({ preventScroll: true });
    reveal(lead ?? host.querySelector('tr.selected'));
  }

  function renderMultiComs(host, many, slot, search = '') {
    releaseComs(slot);
    const q = deviceQuery('coms', search, { project: true, gaStyle: ctx.projectLinks?.(slot)?.gaStyle }, slot);
    const valueOf = (o, k) => {
      const none = (v) => (v === '' || v == null ? undefined : v);
      switch (k) {
        case 'nr': return String(o.number);
        case 'name': return none(o.name);
        case 'funktion': return none(o.fn);
        case 'ga': { const l = o.gas.map((g) => g.text); return l.length ? l : undefined; }
        case 'verbunden': { const l = o.gas.map((g) => g.name).filter(Boolean); return l.length ? l : undefined; }
        default: return undefined;
      }
    };
    const rows = many.comRows().filter((o) => !q || q.match((k) => valueOf(o, k)));
    const art = el('article', 'page page--table multi-device-coms');
    const columns = [
      { key: 'dev', title: t('Gerät') }, { key: 'nr', title: t('Nummer'), cls: 'nr' }, { key: 'name', title: t('Name') }, { key: 'fn', title: t('Objektfunktion') },
      { key: 'ga', title: t('Gruppenadressen'), minWidth: 80 }, { key: 'linked', title: t('Verbunden mit'), minWidth: 120 },
    ];
    const gaText = (o) => o.gas.map((g) => g.text).join(', ');
    tables.set(slot, createColumnTable(art, {
      storeKey: 'openknx.cols.multicoms', cls: 'data-table', columns, items: rows, lead: true, defaultSort: { key: 'dev', dir: 1 },
      search: q ? { query: q, fields: { nr: 'nr', name: 'name', fn: 'funktion', ga: 'ga', linked: 'verbunden' } } : null,
      value: (o, k) => (k === 'nr' ? o.number : k === 'dev' ? `${o.devNr || 'zzz'} ${o.dev}` : k === 'ga' ? gaText(o) : k === 'linked' ? firstLinkedName(o.gas) : o[k] ?? ''),
      onChange: () => ctx.render(true),
      row: (o) => ({ tr: el('tr', '', { 'data-ref': o.id, 'data-name': o.name }), lead: el('span', 'mdi mdi-swap-horizontal'), cells: { dev: o.dev, nr: o.number, name: o.name, fn: o.fn, ga: gaText(o), linked: firstLinkedName(o.gas) } }),
    }));
    host.replaceChildren(art);
  }

  return { renderComsContent, releaseComs };
}
