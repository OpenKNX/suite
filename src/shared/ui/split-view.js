import { el } from './dom.js';
import { t } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { createSplitter } from './splitter.js';
import { createTabFit } from './tab-fit.js';
import { createToolbarFit } from './toolbar-fit.js';
import { centerRow } from './reveal-row.js';
import { renderMemory, releaseMemory, memoryCheck } from './memory-view.js';
import { deviceCharset } from './settings-view.js';
import { splitDirOf } from './split-button.js';
import { comBadge } from './ko-table.js';
import { developerModeOn, fallBackFromMemory } from '../platform/developer-mode.js';
import { createSearchBox, SEARCH_DELAY_MS } from './search-box.js';
import { deviceHistoryFields } from './device-search-fields.js';
import { deviceSearchText, deviceSearchSpecFor } from './device-search-state.js';
import { viewStorage } from '../platform/view-storage.js';
import { createTabScroll, tabScrollKey } from './view-scroll.js';

export const SPLIT_TABS = [
  { key: 'channels', title: N_('Kanäle'), icon: 'view-column-outline' },
  { key: 'coms', title: N_('Kommunikationsobjekte'), icon: 'swap-horizontal-bold' },
  { key: 'params', title: N_('Parameter'), icon: 'playlist-edit' },
  { key: 'memory', title: N_('Speicher'), icon: 'memory' },
];
const TAB_KEYS = SPLIT_TABS.map((st) => st.key);
export const TREE_TABS = new Set(['params', 'memory']);
const SPLIT_MIN = 90;
export const SPLIT_MIN_W = 300;

export function loadSplitOn() {
  try { return viewStorage().getItem('openknx.split') === '1'; } catch { return false; }
}
export function saveSplitOn(on) {
  try { viewStorage().setItem('openknx.split', on ? '1' : '0'); } catch { }
}
export function loadSplitDir() {
  try { return splitDirOf(viewStorage().getItem('openknx.split.dir')); } catch { return 'h'; }
}
export function saveSplitDir(dir) {
  try { viewStorage().setItem('openknx.split.dir', splitDirOf(dir)); } catch { }
}
export function loadSplitTab() {
  try {
    const saved = viewStorage().getItem('openknx.split.tab');
    if (TAB_KEYS.includes(saved)) return saved;
  } catch { }
  return 'coms';
}

const AREA_TOOLS = [
  { key: 'help', icon: 'help-circle', text: N_('Kontexthilfe'), title: N_('Kontexthilfe ein-/ausblenden') },
  { key: 'highlight', icon: 'marker', text: N_('Änderungen hervorheben'), title: N_('Geänderte Parameter, Seiten und Kommunikationsobjekte gelb hervorheben') },
  { key: 'reset', icon: 'restore', text: N_('Standardwerte'), title: N_('Alle Parameter auf Standardwerte zurücksetzen') },
  { key: 'recalc', icon: 'calculator-variant', text: N_('Neu berechnen'), title: N_('Alle Berechnungen der Applikation (ParameterCalculations) neu ausführen') },
];

export const PARAM_TOOL_PRIO = { help: 3, highlight: 2, reset: 1, recalc: 0 };

export function createTitlebarFit(bar) {
  for (const b of bar.querySelectorAll('.tool-btn[data-tool]')) if (PARAM_TOOL_PRIO[b.dataset.tool] !== undefined) b.dataset.fitPrio = String(PARAM_TOOL_PRIO[b.dataset.tool]);
  return createToolbarFit(bar, { room: () => bar.clientWidth, wrap: true });
}

export function createSplitView(host, { tab: start, renderTab, badge = () => '', memory = () => true, maxHeight = () => Infinity, maxWidth = () => Infinity, standardWidth = () => 0, onSelect = () => {}, onTool = () => {}, beforeRender = () => {}, searchSpec = () => null, getSearch = () => '', setSearch = () => {}, resizable = true, dir = 'h' }) {
  let props = { renderTab, badge, memory, maxHeight, maxWidth, standardWidth, onSelect, onTool, beforeRender, searchSpec, getSearch, setSearch };
  let destroyed = false;
  let tab = TAB_KEYS.includes(start) ? start : loadSplitTab();
  let hiddenTab = null;

  const buttons = SPLIT_TABS.map((st) => {
    const b = el('button', st.key === tab ? 'active' : '', { type: 'button', role: 'tab', 'data-split-tab': st.key, title: t(st.title) },
      el('span', `mdi mdi-${st.icon}`), el('span', '', { text: t(st.title) }), el('span', 'tab-badge'));
    b.addEventListener('click', () => select(st.key));
    return b;
  });
  const nav = el('nav', 'split-tabs', { role: 'tablist' }, ...buttons);
  const tree = el('div', 'tree split-tree', { role: 'tree', 'data-tooltip-at': 'mouse' });
  const sidebar = el('aside', 'sidebar split-sidebar', {}, tree);
  const body = el('div', 'split-body');
  const helpBody = el('div', 'help-pane-body');
  const help = el('aside', 'help-pane split-help', { hidden: '' }, helpBody);
  const content = el('div', 'split-content', {}, body, help);
  const main = el('div', 'split-main', {}, sidebar, content);
  const title = el('div', 'device-title split-title nav-text');
  const tools = el('span', 'param-tools split-param-tools', { hidden: '' }, ...AREA_TOOLS.map((tl) => {
    const b = el('button', 'tool-btn', { type: 'button', 'data-tool': tl.key, title: t(tl.title) }, el('span', `mdi mdi-${tl.icon}`), el('span', 'tool-btn-text', { text: t(tl.text) }));
    b.addEventListener('click', () => { if (!destroyed) props.onTool(tl.key); });
    return b;
  }));
  const memTools = el('span', 'param-tools split-param-tools', { hidden: '' });
  const searchHost = el('div', 'search-box', { 'data-history': 'device', hidden: '' }, el('input', '', { type: 'text', placeholder: t('Suchen'), autocomplete: 'off', spellcheck: 'false' }));
  let searchShown = '';
  let searchSig = null;
  const searchBox = createSearchBox(searchHost, {
    theme: 'geraet', themeFields: deviceHistoryFields(),
    onChange: (v) => { if (destroyed) return; searchShown = v; props.setSearch(tab, v); render(true); },
    delay: () => (tab === 'memory' ? SEARCH_DELAY_MS : 0),
  });
  const head = el('div', 'device-titlebar split-titlebar', {}, title, tools, memTools, searchHost);
  host.replaceChildren(nav, head, main);
  const fit = createTabFit(nav);
  const headFit = createTitlebarFit(head);
  let curDir = null;
  let splitter = null;
  function setDir(next) {
    const d = splitDirOf(next);
    if (destroyed || d === curDir) return;
    curDir = d;
    host.classList.toggle('is-vertical', d === 'v');
    if (!resizable) return;
    splitter?.destroy();
    host.style.height = host.style.width = '';
    splitter = d === 'v'
      ? createSplitter(host, { key: 'split-w', edge: 'left', min: SPLIT_MIN_W, max: () => props.maxWidth(), standard: () => props.standardWidth() })
      : createSplitter(host, { key: 'split', edge: 'top', min: SPLIT_MIN, max: () => props.maxHeight() });
  }
  setDir(dir);
  const treeSplitter = createSplitter(sidebar, { key: 'split-tree', edge: 'right', min: 120, max: () => main.clientWidth - 240 });
  const helpSplitter = createSplitter(help, { key: 'split-help', edge: 'top', min: 60, max: () => content.clientHeight - 80 });

  function syncBadges() {
    if (destroyed) return;
    for (const b of buttons) {
      b.classList.toggle('active', b.dataset.splitTab === tab);
      b.hidden = b.dataset.splitTab === 'memory' && !props.memory();
      b.querySelector('.tab-badge').textContent = String(props.badge(b.dataset.splitTab) ?? '');
    }
    fit.withLabels(() => {
      for (const b of buttons) { b.children[1].style.minWidth = ''; b.style.minWidth = ''; }
      const labelW = buttons.map((b) => b.children[1].getBoundingClientRect().width);
      buttons.forEach((b, i) => { if (labelW[i]) b.children[1].style.minWidth = `${Math.ceil(labelW[i])}px`; });
      const tabW = buttons.map((b) => b.getBoundingClientRect().width);
      buttons.forEach((b, i) => { if (tabW[i]) b.style.minWidth = `${Math.ceil(tabW[i])}px`; });
    });
    fit.remeasure();
  }

  let searchTabNow = null;
  function syncSearch() {
    const spec = props.searchSpec(tab);
    const switched = searchTabNow !== (spec ? tab : null);
    searchTabNow = spec ? tab : null;
    if (searchHost.hidden === !!spec) searchHost.hidden = !spec;
    if (!spec) return;
    const sig = `${tab}|${spec.fields.map((f) => f.key).join(',')}|${spec.gaStyle ?? ''}`;
    if (sig !== searchSig) { searchSig = sig; searchBox.update(spec); }
    const want = props.getSearch(tab);
    if (switched || want !== searchShown) { searchShown = want; searchBox.set(want); }
  }

  function render(keepScroll = true) {
    if (destroyed) return;
    props.beforeRender();
    if (tab === 'memory' && !props.memory()) { hiddenTab = 'memory'; tab = 'params'; }
    else if (hiddenTab && props.memory() && tab === 'params') tab = hiddenTab;
    if (tab !== 'params') hiddenTab = null;
    syncBadges();
    if (!keepScroll) { body.scrollTop = 0; body.scrollLeft = 0; }
    sidebar.hidden = !TREE_TABS.has(tab);
    syncSearch();
    if (tab !== 'memory') memTools.hidden = true;
    props.renderTab(tab, body, keepScroll, memTools);
  }

  function select(key) {
    if (destroyed || !TAB_KEYS.includes(key)) return;
    const changed = key !== tab;
    hiddenTab = null;
    if (changed) {
      tab = key;
      try { viewStorage().setItem('openknx.split.tab', key); } catch { }
    }
    render(!changed);
    props.onSelect(key);
  }

  function setTab(key) {
    if (destroyed || !TAB_KEYS.includes(key)) return;
    hiddenTab = null;
    if (key === tab) return;
    tab = key;
    try { viewStorage().setItem('openknx.split.tab', key); } catch { }
  }

  return {
    body,
    tree,
    help,
    helpBody,
    title,
    tools,
    get tab() { return tab; },
    get hiddenTab() { return hiddenTab; },
    get dir() { return curDir; },
    select,
    setTab,
    render,
    setDir,
    syncBadges,
    update(next = {}) { props = { ...props, ...next }; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      fit.destroy();
      headFit.destroy();
      searchBox.destroy();
      treeSplitter.destroy();
      helpSplitter.destroy();
      splitter?.destroy();
      host.replaceChildren();
      host.style.height = host.style.width = '';
      host.classList.remove('is-vertical');
    },
  };
}

const KEEP_SCROLL = ['.mem-dump', '.mem-list'];

export function createSplitPane(ctx) {
  const withOwner = (st, fn) => { const prev = ctx.S; ctx.S = st; try { return fn(); } finally { ctx.S = prev; } };
  const areas = new Set();

  function createSplitArea(host, { resizable = true, dir = () => 'h' } = {}) {
    let view = null;
    let owner = null;
    let ac = null;
    let alive = true;
    let fresh = false;
    const tabScroll = createTabScroll({
      memo: (st) => ctx.tabScrollMemo?.(st, 'split') ?? null,
      hosts: () => ({ content: view?.body, pages: view?.tree, memDump: view?.body?.querySelector('.mem-dump'), memList: view?.body?.querySelector('.mem-list') }),
    });

    function renderHelp() {
      if (!view || !owner) return;
      ctx.fillHelpPane?.(view.help, view.helpBody, owner, owner.split);
      ctx.syncToolsOf?.(view.tools, owner, owner.split, 'split');
    }

    function renderTab(key, body, keepScroll, memTools) {
      const cleared = withOwner(owner, () => {
        const vs = ctx.S.split;
        if (vs.tab !== key) delete vs.hiddenTab;
        vs.tab = key;
        if (key === 'memory') followParamMemory(vs.mem);
        ctx.renderTree('split');
        const jump = key === 'memory' && vs.mem.scrollToSel;
        const scrollers = () => [body, ...KEEP_SCROLL.map((s) => body.querySelector(s))];
        const kept = keepScroll ? scrollers().map((e) => e && [e.scrollTop, e.scrollLeft]) : [];
        const rerender = () => view?.render();
        if (key !== 'coms') ctx.releaseComs('split');
        if (key !== 'memory') releaseMemory(body);
        if (key === 'coms') ctx.renderComsContent(body, { state: vs, slot: 'split', search: deviceSearchText(ctx, 'split', 'coms'), rerender, syncBadge: () => view?.syncBadges() });
        else if (key === 'memory') {
          renderMemory(body, ctx.S.model, ctx.S.values, vs.mem, rerender, { charset: deviceCharset(ctx), actions: ctx.memoryActions?.(ctx.S), check: memoryCheck(ctx), tools: memTools, search: deviceSearchText(ctx, 'split', 'memory') });
        }
        else if (key === 'params') ctx.renderParamsContent(body, 'split');
        else {
          ctx.renderChannelsContent(body, {
            state: vs, search: '', rerender,
            onOpenPage: (id) => { vs.selected.params = id; view?.select('params'); withOwner(owner, () => { ctx.render(true); tabScroll.cancel(); ctx.centerParamPage?.('split'); }); },
          });
        }
        if (!jump) scrollers().forEach((e, i) => { if (e && kept[i]) [e.scrollTop, e.scrollLeft] = kept[i]; });
        tabScroll.shown(owner, key, tabScrollKey(owner, vs), { restore: (!keepScroll || fresh) && !jump });
        fresh = false;
        if (key === 'coms' && vs.revealCo) { const id = vs.revealCo; vs.revealCo = null; tabScroll.cancel(); centerRow([...body.querySelectorAll('tr[data-ref]')].find((r) => r.dataset.ref === id)); }
        if (view) ctx.showNavTitle?.(view.title, vs);
        return ctx.noteAreaContext?.('split') ?? false;
      });
      if (cleared && owner === ctx.S) ctx.renderProps?.();
      renderHelp();
    }

    function render(keepScroll = true) {
      if (!alive || !ctx.S?.model) return;
      if (view && owner !== ctx.S) release();
      host.hidden = false;
      const vs = ctx.S.split;
      fallBackFromMemory(vs, developerModeOn(ctx));
      vs.used = true;
      if (!vs.expanded) { vs.expanded = new Set(ctx.S.expanded); vs.expandedInit = !!ctx.S.expandedInit; }
      if (!view) {
        owner = ctx.S;
        fresh = true;
        ac = new AbortController();
        const st = owner;
        const device = () => document.getElementById('device');
        view = createSplitView(host, {
          tab: vs.tab, renderTab, resizable,
          beforeRender: () => tabScroll.hold(), dir: dir(), memory: () => developerModeOn(ctx),
          searchSpec: (k) => withOwner(st, () => deviceSearchSpecFor(ctx, k, 'split')),
          getSearch: (k) => deviceSearchText(ctx, 'split', k),
          setSearch: (k, v) => ctx.deviceSearchText?.set('split', k, v),
          badge: (k) => withOwner(st, () => (k === 'coms' ? comBadge(ctx.S.split, ctx.countComs(ctx.S.model.dynamic)) : k === 'channels' ? ctx.buildChannels().length : '')),
          maxHeight: () => (device()?.clientHeight ?? 0) - 200,
          maxWidth: () => (device()?.clientWidth ?? 0) - SPLIT_MIN_W,
          standardWidth: () => Math.floor((device()?.clientWidth ?? 0) / 2),
          onSelect: () => withOwner(st, () => { delete st.split.hiddenTab; ctx.notePanelTab?.(st, 'split'); ctx.setActiveArea('split', true); ctx.renderHelpPane(); ctx.paintHighlights('split'); ctx.scheduleSave(); ctx.syncDeviceHash?.(st, 'split'); }),
          onTool: (key) => (key === 'help' ? ctx.toggleHelp?.('split') : key === 'highlight' ? ctx.toggleHighlight?.('split') : key === 'recalc' ? ctx.recalcValues?.(st) : ctx.resetValues?.(st)),
        });
        const { signal } = ac;
        host.addEventListener('pointerdown', () => { if (ctx.S === st) ctx.setActiveArea('split'); }, { signal });
        view.title.addEventListener('click', () => { if (!globalThis.getSelection?.()?.toString()) withOwner(st, () => { tabScroll.cancel(); ctx.centerNavTitle?.('split'); }); }, { signal });
        view.body.addEventListener('click', (e) => { if (ctx.S === st) ctx.contentFocus(e, 'split'); });
        view.body.addEventListener('focusin', (e) => { if (ctx.S === st) ctx.contentFocus(e, 'split'); });
        view.body.addEventListener('focusout', (e) => { if (ctx.S === st) ctx.paramLeave(e, 'split'); });
        host.addEventListener('scroll', () => tabScroll.note(), { capture: true, passive: true, signal });
      }
      view.setDir(dir());
      view.render(keepScroll);
    }

    function release() {
      tabScroll.cancel();
      if (view) { withOwner(owner, () => ctx.releaseComs('split')); releaseMemory(view.body); }
      view?.destroy();
      ac?.abort();
      view = null;
      owner = null;
      ac = null;
      host.hidden = true;
    }

    const area = {
      host,
      render,
      release,
      renderHelp,
      setTab: (key) => view?.setTab(key),
      destroy() { if (!alive) return; release(); alive = false; areas.delete(area); host.remove(); },
      get owner() { return owner; },
      get tab() { return view?.tab ?? null; },
      get hiddenTab() { return view?.hiddenTab ?? null; },
      get tree() { return view?.tree ?? null; },
      get body() { return view?.body ?? null; },
      get alive() { return alive; },
      get help() { return view?.help ?? null; },
    };
    areas.add(area);
    return area;
  }

  function renderSplitHelp() { for (const a of areas) a.renderHelp(); }
  const splitOwners = () => [...areas].map((a) => a.owner).filter(Boolean);

  let catalogArea = null;
  const catalogSplit = () => {
    const host = document.getElementById('split-pane');
    if (catalogArea && catalogArea.host !== host) { catalogArea.destroy(); catalogArea = null; }
    if (!catalogArea && host) catalogArea = createSplitArea(host, { resizable: true, dir: () => ctx.splitDir ?? 'h' });
    return catalogArea;
  };
  const areaOf = (st) => (st?.prj ? ctx.projectSplitArea?.(st) ?? null : catalogSplit());
  const ownArea = () => { const a = areaOf(ctx.S); return a?.owner && a.owner === ctx.S ? a : null; };

  function renderSplit(keepScroll = true) {
    const st = ctx.S;
    if (st?.prj) {
      catalogArea?.release();
      if (ctx.splitShown()) ctx.projectSplitArea?.(st)?.render(keepScroll);
      return;
    }
    const area = catalogSplit();
    if (!area) return;
    if (!ctx.splitShown()) { area.release(); return; }
    area.render(keepScroll);
  }

  function releaseSplit() { catalogArea?.release(); }

  function refreshSplit() {
    const a = ownArea();
    if (a && a.tab !== 'params') a.render();
  }

  function focusParamMemory(ref) {
    const pid = ctx.S.model?.params[ref]?.pid;
    if (!pid) return;
    ctx.S.memLink = { pid, seg: ctx.S.model.memParams?.[pid]?.seg ?? null };
    if (ctx.mainShown?.() !== false && ctx.S.tab === 'memory' && followParamMemory(ctx.S.mem)) { ctx.renderMainContent(); ctx.renderTree(); ctx.renderTitle(); ctx.pullDeviceHash?.(ctx.S, 'main'); }
    const a = ownArea();
    if (a?.tab === 'memory' && followParamMemory(ctx.S.split.mem)) { a.render(); ctx.pullDeviceHash?.(ctx.S, 'split'); }
  }

  function followParamMemory(mem) {
    const link = ctx.S.memLink;
    if (!link || mem.link === link) return false;
    mem.link = link;
    if (mem.sel === link.pid) return false;
    mem.sel = link.pid;
    mem.byte = null;
    mem.scrollToSel = true;
    if (link.seg) mem.seg = link.seg;
    return true;
  }

  const splitTree = () => ownArea()?.tree ?? null;
  const splitBody = () => ownArea()?.body ?? null;

  const setSplitTab = (st, key) => { if (catalogArea?.owner === st) catalogArea.setTab(key); };

  return { createSplitArea, renderSplit, releaseSplit, refreshSplit, renderSplitHelp, splitOwners, splitTree, splitBody, focusParamMemory, followParamMemory, setSplitTab };
}
