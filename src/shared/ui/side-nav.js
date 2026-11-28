import { el } from './dom.js';
import { createSplitter } from './splitter.js';
import { tabDirection } from './keys.js';
import { createToolbarFit } from './toolbar-fit.js';

export function tabStops(root) {
  const laidOut = root.getClientRects().length > 0;
  return [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]')]
    .filter((n) => !n.disabled && n.tabIndex >= 0 && !n.hidden && (!laidOut || n.getClientRects().length > 0));
}

export function createViewFrame({ icon, title, items, selected = null, onSelect, tools = [], cls = '' }) {
  let current = selected ?? items[0]?.id ?? null;
  const rows = items.map((x) => {
    const row = el('div', 'cat-tree-item view-nav-item', { role: 'tab', 'data-area': x.id },
      el('span', `cat-tree-icon mdi mdi-${x.icon}`, { 'aria-hidden': 'true' }), el('span', 'cat-tree-label', { text: x.title }));
    row.addEventListener('click', () => { list.focus({ preventScroll: true }); pick(x.id); });
    return row;
  });
  const list = el('div', 'view-nav-list', { role: 'tablist', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': title }, ...rows);
  list.addEventListener('keydown', (e) => {
    const i = items.findIndex((x) => x.id === current);
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    pick(items[Math.max(0, Math.min(items.length - 1, next))].id);
  });
  function select(id) {
    current = id;
    rows.forEach((r) => { const on = r.dataset.area === id; r.classList.toggle('selected', on); r.setAttribute('aria-selected', String(on)); });
  }
  let navPicked = false;
  function pick(id) {
    navPicked = true;
    select(id);
    onSelect?.(id);
  }
  select(current);
  const toolbar = el('div', 'cat-toolbar view-toolbar', {}, ...tools);
  const toolFit = createToolbarFit(toolbar);
  const main = el('section', 'cat-main view-main');
  const head = el('div', 'cat-pane-head view-head', {}, el('span', `mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('span', 'cat-pane-title', { text: title }));
  const nav = el('aside', 'cat-tree-pane view-nav', {}, list);
  const body = el('div', 'cat-body', {}, nav, main);
  const element = el('div', `view-frame ${cls}`.trim(), {}, el('div', 'cat-top', {}, head, toolbar), body);
  const syncHead = () => { head.style.width = nav.style.width; };
  const splitter = createSplitter(nav, { key: 'view-nav', edge: 'right', min: 120, max: () => body.clientWidth - 240, onResize: syncHead });
  syncHead();
  const restoreNavFocus = (prev) => {
    if (prev?.navPicked && element.isConnected) list.focus({ preventScroll: true });
  };
  const onTab = (e) => {
    const dir = tabDirection(e);
    if (!dir || e.defaultPrevented) return;
    const active = document.activeElement;
    const tools = tabStops(toolbar);
    const content = tabStops(main);
    let target = null;
    if (dir > 0) {
      if (active === list) target = tools[0] ?? content[0];
      else if (tools.length && active === tools.at(-1)) target = content[0];
    } else if (active === content[0] && main.contains(active)) target = tools.at(-1) ?? list;
    else if (tools.length && active === tools[0]) target = list;
    if (!target) return;
    e.preventDefault();
    target.focus();
  };
  element.addEventListener('keydown', onTab);
  return { element, main, toolbar, select, restoreNavFocus, get navPicked() { return navPicked; }, destroy: () => { element.removeEventListener('keydown', onTab); toolFit.destroy(); splitter.destroy(); } };
}
