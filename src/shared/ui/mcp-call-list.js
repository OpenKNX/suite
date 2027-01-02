import { el, NO_AUTOFILL } from './dom.js';
import { t } from './i18n.js';
import { compileQuery } from '../core/search-query.js';
import { createColumnTable } from './column-table.js';
import { createTableSelection } from './table-select.js';
import { createSearchBox } from './search-box.js';
import { createUiSelect } from './ui-select.js';
import { viewStorage } from '../platform/view-storage.js';
import { CALL_STATES, CALL_RANGES, callRangeOptions, appName, durationOf, runningText, timeText } from './mcp-call-text.js';

const icon = (name, attrs = {}) => el('span', `mdi mdi-${name}`, { 'aria-hidden': 'true', ...attrs });
export const callToolButton = (action, iconName, label) => el('button', 'tool-btn icon-only', { type: 'button', 'data-action': action, title: label, 'aria-label': label }, icon(iconName));
const idsOf = (list) => list.map((e) => `${e.id}:${e.count ?? 1}`).sort().join();

export function createCallList(host, { storeKey, scope = '', app = false, names, what = (e) => e.what, query, follow, onSelect, onChange }) {
  let tbl = null;
  let shownIds = '';
  let ownTop = null;
  const ac = new AbortController();
  const timeDir = () => (tbl?.sort?.key === 'time' ? tbl.sort.dir : 0);
  const scrollTo = (top) => {
    const was = host.scrollTop;
    host.scrollTop = top;
    ownTop = host.scrollTop === was ? null : host.scrollTop;
  };
  host.addEventListener('scroll', () => {
    const own = ownTop !== null && Math.abs(host.scrollTop - ownTop) < 1;
    ownTop = null;
    const dir = timeDir();
    if (own || !dir || !host.clientHeight) return;
    follow.on = dir < 0 ? host.scrollTop <= 4 : host.scrollTop + host.clientHeight >= host.scrollHeight - 4;
  }, { signal: ac.signal, passive: true });

  const columns = () => [
    { key: 'time', title: t('Zeit'), sample: '00:00:00', spare: false },
    ...(app ? [{ key: 'app', title: t('Werkzeug'), sample: t('Gerätemanager'), shrink: 'end', optional: 3, spare: false }] : []),
    { key: 'fn', title: t('Funktion'), sample: t('Grundfunktionen'), shrink: 'end', grow: 0, spare: false },
    { key: 'what', title: t('Was'), shrink: 'end', grow: 1, minWidth: 160 },
    { key: 'token', title: t('Token'), sample: 'Claude Code', optional: 1, spare: false },
    { key: 'ms', title: t('Dauer'), sample: '00:00 min', optional: 2, cls: 'mcp-num', spare: false },
  ];
  const row = (e) => {
    const state = CALL_STATES[e.state] ?? CALL_STATES.ok;
    const stateText = t(state.text ?? state.label);
    return {
      tr: el('tr', `mcp-log-row ${state.cls}`, { 'data-id': String(e.id) }),
      lead: icon(state.icon, { title: stateText, 'aria-label': stateText, role: 'img', 'aria-hidden': 'false' }),
      cells: { time: timeText(e.at), ...(app && { app: appName(e.app) }), fn: (e.count ? `${e.count}× ` : '') + names.nameOf(e.tool), what: what(e), token: e.token, ms: durationOf(e) },
    };
  };
  const value = (e, key) => ({
    time: `${e.state === 'run' ? 1 : 0}:${String(e.at).padStart(15, '0')}:${String(e.lastId ?? e.id).padStart(12, '0')}`,
    app: appName(e.app), fn: names.nameOf(e.tool), what: what(e), token: e.token,
    ms: e.state === 'run' ? Date.now() - e.at : (e.ms ?? -1),
  })[key];
  const config = (list) => ({
    storeKey, scope, cls: 'data-table mcp-log-table', columns: columns(), items: list, row, value, lead: true,
    defaultSort: { key: 'time', dir: -1 }, virtual: true, fit: true, emptyText: t('Keine Einträge.'),
    search: { query: query(), fields: { ...(app && { app: 'werkzeug' }), fn: 'funktion', what: 'was', token: 'token' } },
    onChange,
  });

  const sel = createTableSelection(host, {
    attr: 'data-id', multi: false,
    order: () => tbl.displayItems().map((e) => String(e.id)),
    keyHandlers: { virtual: () => tbl?.virt },
    onChange: ({ active }) => onSelect(active),
  });

  return {
    draw(list) {
      shownIds = idsOf(list);
      const top = host.scrollTop;
      const rowH = host.querySelector('tbody tr[data-id]')?.getBoundingClientRect().height ?? 0;
      const before = !follow.on && timeDir() && rowH ? tbl.displayItems().slice() : null;
      if (!tbl) tbl = createColumnTable(host, config(list));
      else tbl.update(config(list));
      const dir = timeDir();
      follow.direction?.(dir);
      let next = top;
      if (follow.on && dir) next = dir < 0 ? 0 : host.scrollHeight;
      else if (before && dir) {
        const at = new Map(tbl.displayItems().map((e, i) => [e.id, i]));
        for (let i = Math.floor(top / rowH); i < before.length; i++) {
          if (before[i].state === 'run' || !at.has(before[i].id)) continue;
          next = Math.max(0, top + (at.get(before[i].id) - i) * rowH);
          break;
        }
      }
      scrollTo(next);
      const first = tbl.table.querySelector('tbody tr[data-id]');
      if (first && !tbl.table.querySelector('tbody tr[data-id][tabindex="0"]')) first.tabIndex = 0;
      sel.sync();
    },
    stale: (list) => !tbl || idsOf(list) !== shownIds,
    tick(entries) {
      for (const e of entries) {
        if (e.state !== 'run') continue;
        const cv = tbl?.table.querySelector(`tbody tr[data-id="${CSS.escape(String(e.id))}"] td.c-ms > .cv`);
        if (cv) cv.textContent = runningText(e.at);
      }
    },
    destroy() { ac.abort(); sel.destroy(); tbl?.destroy(); },
  };
}

export function createCallControls({ rangeKey, range: standard, searchFields, auto, onChange }) {
  let query = compileQuery('', searchFields);
  let range = standard;
  try { const saved = viewStorage().getItem(rangeKey); if (CALL_RANGES[saved]) range = saved; } catch { }

  const autoScroll = callToolButton('log-autoscroll', 'transfer-up', t('Auto-Scroll'));
  const mark = () => { autoScroll.classList.toggle('is-pressed', auto.on); autoScroll.setAttribute('aria-pressed', String(auto.on)); };
  mark();
  const follow = { get on() { return auto.on; }, set on(v) { auto.on = v; mark(); },
    direction(dir) { autoScroll.firstChild.className = `mdi mdi-transfer-${dir > 0 ? 'down' : 'up'}`; autoScroll.disabled = !dir; } };
  autoScroll.addEventListener('click', () => { follow.on = !follow.on; if (follow.on) onChange(); });
  const rangeSelect = createUiSelect(null, {
    cls: 'tool-select home-sort-select', attrs: { 'aria-label': t('Zeitraum'), title: t('Zeitraum'), 'data-action': 'log-range' }, value: range, options: callRangeOptions(),
  });
  rangeSelect.element.addEventListener('change', () => {
    range = rangeSelect.element.value;
    try { viewStorage().setItem(rangeKey, range); } catch { }
    onChange();
  });
  const searchBox = el('div', 'search-box', {}, el('input', '', { type: 'text', placeholder: t('Suchen'), 'aria-label': t('Protokoll durchsuchen'), spellcheck: 'false', 'data-field': 'mcp-log-search', ...NO_AUTOFILL }));
  const search = createSearchBox(searchBox, { theme: 'mcp-log', fields: searchFields, onChange: (v, q) => { query = q ?? compileQuery(v, searchFields); onChange(); } });

  return {
    autoScroll,
    follow,
    rangeBox: el('span', 'home-sort', {}, rangeSelect.element),
    searchBox,
    query: () => query,
    range: () => range,
    destroy() { search.destroy(); },
  };
}
