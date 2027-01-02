import { el } from './dom.js';
import { t } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { createToolbarFit } from './toolbar-fit.js';
import { viewStorage } from '../platform/view-storage.js';
import { appName, groupCalls, matchesCall, callDetails, runningText } from './mcp-call-text.js';
import { createCallList, createCallControls, callToolButton } from './mcp-call-list.js';

const SEARCH_FIELDS = [
  { key: 'werkzeug', label: N_('Werkzeug'), kind: 'text' },
  { key: 'funktion', label: N_('Funktion'), kind: 'text' },
  { key: 'tool', label: N_('Tool'), kind: 'text' },
  { key: 'was', label: N_('Was'), kind: 'text' },
  { key: 'token', label: N_('Token'), kind: 'text' },
];
export const CALL_FILTERS = [
  { id: 'all', icon: 'format-list-bulleted', label: N_('Alle') },
  { id: 'run', icon: 'progress-clock', label: N_('Laufende') },
  { id: 'changes', icon: 'pencil-outline', label: N_('Änderungen') },
  { id: 'attention', icon: 'alert-circle-outline', label: N_('Fehler, Warnungen und Rückfragen'), tip: N_('Rückfrage an den Agenten, nicht ausgeführt') },
];

export function createCallPage({ entries, names, storeKey, scope, rangeKey, range, auto, filterKey = null, onSelected }) {
  let filter = 'all';
  try { const saved = filterKey && viewStorage().getItem(filterKey); if (CALL_FILTERS.some((f) => f.id === saved)) filter = saved; } catch { }
  let selected = null;
  let shown = '';
  let detailsNodes = null;

  const controls = createCallControls({ rangeKey, range, searchFields: SEARCH_FIELDS, auto, onChange: () => draw() });
  const filters = CALL_FILTERS.map((f) => {
    const b = callToolButton(`log-filter-${f.id}`, f.icon, t(f.label));
    if (f.tip) b.title = `${t(f.label)} – ${t(f.tip)}`;
    b.addEventListener('click', () => {
      filter = f.id;
      try { if (filterKey) viewStorage().setItem(filterKey, filter); } catch { }
      markFilters();
      draw();
    });
    return b;
  });
  const markFilters = () => filters.forEach((b, i) => { const on = CALL_FILTERS[i].id === filter; b.classList.toggle('is-pressed', on); b.setAttribute('aria-pressed', String(on)); });
  markFilters();

  const host = el('div', `mcp-log-host ${scope}`);
  const list = createCallList(host, { storeKey, scope: `.${scope}`, app: true, names, query: () => controls.query(), follow: controls.follow,
    onSelect: (id) => { selected = id; onSelected(); }, onChange: () => draw() });

  const valueOf = (e) => ({ werkzeug: appName(e.app), funktion: names.nameOf(e.tool), tool: e.tool, was: e.what, token: e.token });
  const items = () => groupCalls(entries()).filter((e) => matchesCall(e, { range: controls.range(), filter, kindOf: names.kindOf, query: controls.query(), value: valueOf(e) }));
  const chosen = () => (selected === null ? null : groupCalls(entries()).find((x) => x.id <= Number(selected) && Number(selected) <= (x.lastId ?? x.id)) ?? null);
  const signature = (e) => (e ? JSON.stringify(e) + names.nameOf(e.tool) : '');

  function draw() {
    list.draw(items());
    if (selected !== null && signature(chosen()) !== shown) onSelected();
  }

  const timer = setInterval(() => {
    if (!host.isConnected || host.closest('[hidden]')) return;
    if (list.stale(items())) { draw(); return; }
    list.tick(entries());
    const e = chosen();
    const d = e?.state === 'run' && detailsNodes?.map((n) => n.querySelector?.('.mcp-props-duration')).find(Boolean);
    if (d) d.textContent = runningText(e.at);
  }, 1000);

  let top = 0;
  host.addEventListener('scroll', () => { if (host.clientHeight) top = host.scrollTop; }, { passive: true });

  let fit = null;
  return {
    tools: [controls.autoScroll, el('span', 'tool-sep'), ...filters, el('span', 'spacer'), controls.rangeBox, controls.searchBox],
    host,
    fitToolbar(bar) { fit?.destroy(); fit = createToolbarFit(bar); },
    draw,
    mounted() {
      draw();
      if (!controls.follow.on) host.scrollTop = top;
    },
    details() {
      const e = chosen();
      shown = signature(e);
      detailsNodes = e ? callDetails(e, names) : null;
      return detailsNodes;
    },
    stats() {
      const all = entries().filter((e) => matchesCall(e, { range: controls.range() }));
      return CALL_FILTERS.map((f) => [t(f.label), all.filter((e) => matchesCall(e, { filter: f.id, kindOf: names.kindOf })).length]);
    },
    destroy() {
      clearInterval(timer);
      fit?.destroy();
      controls.destroy();
      list.destroy();
    },
  };
}
