import { el, NO_AUTOFILL } from './dom.js';
import { t, uiLang } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { createSearchBox } from './search-box.js';
import { createContextMenu } from './context-menu.js';
import { foldMenu, foldChanges, isFoldAction } from './fold-menu.js';
import { createViewFrame } from './side-nav.js';

const FIELDS = [
  { key: 'name', label: N_('Name'), kind: 'text' },
  { key: 'tool', label: N_('Tool'), kind: 'text' },
  { key: 'description', label: N_('Beschreibung'), kind: 'text' },
  { key: 'group', label: N_('Thema'), kind: 'text' },
];

const AREA_ICONS = { basics: 'tool:suite', editor: 'tool:editor', devices: 'tool:devices', virtual: 'tool:virtual' };

const word = (text) => (uiLang() === 'de' ? text?.de : text?.en) ?? text?.de ?? '';

function toNodes(view) {
  const group = (key, label, depth, parent, kids) => {
    const node = { key, label: word(label), depth, parent, children: [] };
    node.children = kids(node);
    return node;
  };
  const leaf = (action, depth, parent) => ({ key: `fn:${action.name}`, action, depth, parent });
  const topic = (prefix, x, depth, parent) => group(`${prefix}/${x.id}`, x.label, depth, parent, (node) => [
    ...(x.actions ?? []).map((a) => leaf(a, depth + 1, node)),
    ...(x.topics ?? []).map((sub) => topic(node.key, sub, depth + 1, node)),
  ]);
  return (view?.areas ?? []).map((area) => group(area.id, area.label, 0, null, (node) => area.topics.map((x) => topic(node.key, x, 1, node))));
}
const walk = (nodes, fn) => { for (const n of nodes) { fn(n); if (n.children) walk(n.children, fn); } };

const signature = (view) => JSON.stringify(view?.areas ?? [], (key, value) => (key === 'allowed' ? undefined : value)) + uiLang();

export function createMcpFunctions({ onChange, area = null, onArea = () => {} }) {
  let current = area;
  let view = null;
  let roots = [];
  let sig = '';
  const rows = new Map();
  const closed = new Set();
  const known = new Set();
  let searchClosed = new Set();
  let query = null;
  let active = null;
  const menu = createContextMenu();
  const ac = new AbortController();

  const searchBox = el('div', 'search-box', {}, el('input', '', { type: 'text', placeholder: t('Suchen'), 'aria-label': t('Funktionen suchen'), spellcheck: 'false', 'data-field': 'mcp-search', ...NO_AUTOFILL }));
  const button = (action, icon, label, run, prio) => {
    const b = el('button', 'tool-btn', { type: 'button', 'data-action': action, 'data-fit-prio': String(prio), title: label }, el('span', `mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('span', 'tool-btn-text', { text: label }));
    b.addEventListener('click', run);
    return b;
  };
  const expand = button('mcp-expand', 'unfold-more-horizontal', t('Alle aufklappen'), () => { folded().clear(); draw(); }, 2);
  const collapse = button('mcp-collapse', 'unfold-less-horizontal', t('Alle zuklappen'), () => { walk(roots, (n) => { if (n.children) folded().add(n.key); }); draw(); }, 1);
  const reset = button('mcp-default', 'restore', t('Standardwert'), () => {
    const change = Object.fromEntries(changeable().map((a) => [a.name, null]));
    if (Object.keys(change).length) onChange(change);
  }, 0);
  reset.title = t('Auf Standardwerte zurücksetzen');

  const loading = el('p', 'settings-hint', { 'data-state': 'loading', text: t('Die Freigaben werden gelesen …') });
  const damaged = el('p', 'settings-hint is-error', { 'data-state': 'damaged', role: 'alert', hidden: true, text: t('Die MCP-Freigaben waren nicht lesbar, deshalb ist alles ausgeschaltet. Beim nächsten Speichern wird die beschädigte Datei beiseitegelegt.') });
  const failed = el('p', 'settings-hint is-error', { 'data-error': 'mcp-access', role: 'alert', hidden: true });
  const none = el('p', 'settings-hint', { 'data-state': 'no-hit', hidden: true, text: t('Keine Treffer.') });
  const headBox = el('input', 'ui-checkbox', { type: 'checkbox', 'aria-label': t('Alle angezeigten Funktionen'), title: t('Alle angezeigten Funktionen') });
  headBox.addEventListener('change', () => { toggle(shownLeaves()); draw(); });
  const headCount = el('span', 'mcp-count');
  const head = el('div', 'mcp-head', { hidden: true }, el('span', 'mcp-head-name', {}, headBox, el('span', '', { text: t('Funktion') })), el('span', '', { text: t('Tool') }), el('span', '', { text: t('Kurzbeschreibung') }), headCount);
  const tree = el('div', 'mcp-tree', { role: 'tree', 'aria-label': t('Funktionen') });
  const frame = createViewFrame({ icon: 'format-list-checks', title: t('Funktionen'), items: [], cls: 'mcp-view', tools: [expand, collapse, reset, el('span', 'spacer'), searchBox], onSelect: (id) => { choose(id); onArea(id); } });
  const { element } = frame;
  frame.main.append(el('div', 'mcp-view-body', {}, loading, damaged, failed, none, head, tree));

  const folded = () => (query ? searchClosed : closed);
  const matches = (node) => {
    if (!query) return true;
    const path = [];
    for (let p = node.parent; p; p = p.parent) path.push(p.label);
    const a = node.action;
    return query.match((key) => ({ name: word(a.short), tool: a.name, description: [word(a.label), word(a.hint)], group: path }[key]));
  };
  const leaves = (node) => (node.action ? (matches(node) ? [node] : []) : node.children.flatMap(leaves));
  const rootOf = (node) => { let n = node; while (n.parent) n = n.parent; return n; };
  const inArea = (node) => !!query || rootOf(node).key === current;
  const isBar = (node) => !query && !node.parent;
  const shownLeaves = () => roots.filter(inArea).flatMap(leaves);
  const changeable = (list = shownLeaves()) => list.map((n) => n.action).filter((a) => !a.fixed && a.allowed !== a.default);

  function toggle(list, single = false) {
    const free = list.map((n) => n.action).filter((a) => !a.fixed);
    if (!free.length) return;
    const on = single ? !free[0].allowed : !free.every((a) => a.allowed);
    onChange(Object.fromEntries(free.filter((a) => a.allowed !== on).map((a) => [a.name, on])));
  }
  const toggleNode = (node) => toggle(leaves(node), !!node.action);
  function choose(id) {
    const same = current === id;
    current = id;
    if (query) { const at = rows.get(id)?.row; if (at && !at.hidden) tree.parentElement.scrollTop = at.offsetTop - head.offsetHeight; return; }
    if (same) return;
    draw();
    tree.parentElement.scrollTop = 0;
  }
  function setOpen(node, open) {
    if (open) folded().delete(node.key); else folded().add(node.key);
    draw();
  }

  const navCounts = new Map();
  function build() {
    rows.clear();
    if (!roots.some((n) => n.key === current)) current = roots[0]?.key ?? null;
    let last;
    for (const n of roots) {
      frame.setItem({ id: n.key, icon: AREA_ICONS[n.key] ?? 'puzzle-outline', title: n.label }, last);
      last = n.key;
      const item = element.querySelector(`.view-nav-item[data-area="${CSS.escape(n.key)}"]`);
      if (!navCounts.has(n.key)) { navCounts.set(n.key, el('span', 'mcp-count')); item.append(navCounts.get(n.key)); }
    }
    if (current) frame.select(current);
    const parts = [];
    walk(roots, (node) => {
      const group = !!node.children;
      const box = el('input', 'ui-checkbox', { type: 'checkbox', tabindex: '-1', 'aria-hidden': 'true' });
      const row = el('div', `mcp-row ${group ? 'is-group' : 'is-leaf'}${node.depth === 0 ? ' is-area' : ''}`, { role: 'treeitem', 'data-key': node.key, 'aria-level': String(node.depth + 1), tabindex: '-1' }, box);
      if (group) row.prepend(el('span', 'mcp-twist mdi mdi-chevron-right', { 'aria-hidden': 'true' }));
      let count = null;
      let tip = '';
      if (group) {
        count = el('span', 'mcp-count');
        row.append(el('span', 'mcp-name', { text: node.label }), count);
      } else {
        const a = node.action;
        const name = el('span', 'mcp-name', { text: word(a.short) });
        const hint = word(a.hint);
        row.append(name, el('code', 'mcp-tool', { text: a.name }), el('span', 'mcp-hint', { text: hint }));
        tip = [word(a.short), a.name, word(a.label)].filter(Boolean).join('\n');
      }
      box.addEventListener('change', () => { focusRow(node.key); toggleNode(node); draw(); });
      rows.set(node.key, { node, row, box, count, tip });
      parts.push(row);
    });
    tree.replaceChildren(...parts);
  }

  const visibleKeys = () => [...rows.values()].filter((r) => !r.row.hidden).map((r) => r.node.key);
  function tabStop() {
    const keys = visibleKeys();
    if (!keys.includes(active)) active = keys[0] ?? null;
    for (const [key, r] of rows) r.row.tabIndex = key === active ? 0 : -1;
  }
  function focusRow(key) {
    active = key;
    tabStop();
    rows.get(key)?.row.focus();
  }

  function draw() {
    const all = shownLeaves().map((n) => n.action);
    for (const { node, row, box, count, tip } of rows.values()) {
      let hidden = !inArea(node) || isBar(node);
      for (let p = node.parent; p; p = p.parent) hidden ||= !isBar(p) && folded().has(p.key);
      const list = leaves(node).map((n) => n.action);
      row.hidden = hidden || !list.length;
      row.style.setProperty('--depth', String(query ? node.depth : Math.max(0, node.depth - 1)));
      const on = list.filter((a) => a.allowed).length;
      const mixed = on > 0 && on < list.length;
      box.checked = on === list.length && on > 0;
      box.indeterminate = mixed;
      const fixed = list.length > 0 && list.every((a) => a.fixed);
      box.disabled = fixed;
      row.title = [tip, fixed ? t('Immer an, solange MCP aktiv ist') : ''].filter(Boolean).join('\n');
      row.setAttribute('aria-checked', mixed ? 'mixed' : String(box.checked));
      row.setAttribute('aria-disabled', String(box.disabled));
      if (node.children) {
        row.setAttribute('aria-expanded', String(!folded().has(node.key)));
        count.textContent = t('{n} von {total}', { n: on, total: list.length });
      }
    }
    const on = all.filter((a) => a.allowed).length;
    headBox.checked = on > 0 && on === all.length;
    headBox.indeterminate = on > 0 && on < all.length;
    headBox.disabled = all.every((a) => a.fixed);
    headCount.textContent = t('{n} von {total}', { n: on, total: all.length });
    for (const [id, count] of navCounts) {
      const list = [];
      walk(roots.filter((n) => n.key === id), (n) => { if (n.action) list.push(n.action); });
      count.textContent = t('{n} von {total}', { n: list.filter((a) => a.allowed).length, total: list.length });
    }
    tree.classList.toggle('is-off', !!view && !view.active);
    none.hidden = !query || all.length > 0;
    head.hidden = !all.length;
    reset.disabled = !changeable().length;
    expand.disabled = !view;
    collapse.disabled = !view;
    tabStop();
  }

  const search = createSearchBox(searchBox, {
    history: false, fields: FIELDS, builder: false, named: false,
    onChange: (value, compiled) => { query = value.trim() ? compiled : null; searchClosed = new Set(); draw(); },
  });

  const rowOf = (target) => rows.get(target.closest?.('.mcp-row')?.dataset.key);
  tree.addEventListener('click', (e) => {
    const hit = rowOf(e.target);
    if (!hit || e.target === hit.box) return;
    if (!hit.row.contains(document.activeElement)) focusRow(hit.node.key);
    if (hit.node.children) setOpen(hit.node, folded().has(hit.node.key));
    else if (e.target.closest('.mcp-name')) { toggleNode(hit.node); draw(); }
  });
  tree.addEventListener('focusin', (e) => { const hit = rowOf(e.target); if (hit) { active = hit.node.key; tabStop(); } });
  tree.addEventListener('keydown', (e) => {
    const hit = rowOf(e.target);
    if (!hit || e.ctrlKey || e.metaKey || e.altKey) return;
    const { node } = hit;
    const keys = visibleKeys();
    const at = keys.indexOf(node.key);
    const open = !!node.children && !folded().has(node.key);
    const go = (key) => { if (key) focusRow(key); };
    const move = {
      ArrowDown: () => go(keys[at + 1]),
      ArrowUp: () => go(keys[at - 1]),
      Home: () => go(keys[0]),
      End: () => go(keys[keys.length - 1]),
      ArrowRight: () => { if (node.children) { if (open) go(keys[at + 1]); else setOpen(node, true); } },
      ArrowLeft: () => { if (open) setOpen(node, false); else if (node.parent && !isBar(node.parent)) go(node.parent.key); },
      ' ': () => { toggleNode(node); draw(); },
      Enter: () => { if (node.children) setOpen(node, !open); else { toggleNode(node); draw(); } },
    }[e.key];
    if (!move) return;
    e.preventDefault();
    move();
  });
  tree.addEventListener('contextmenu', (e) => {
    const hit = rowOf(e.target);
    if (!hit) return;
    const path = [];
    for (let n = hit.node; n && !isBar(n); n = n.parent) path.unshift(n.key);
    const foldables = () => [...rows.values()].filter((r) => r.node.children && inArea(r.node) && !isBar(r.node)).map(({ node }) => {
      const p = [];
      for (let n = node; n && !isBar(n); n = n.parent) p.unshift(n.key);
      return { key: node.key, path: p, open: !folded().has(node.key) };
    });
    const items = foldMenu(foldables(), hit.node.key, path);
    if (!items.length) return;
    e.preventDefault();
    focusRow(hit.node.key);
    menu.open(items, e.clientX, e.clientY, (action) => {
      if (!isFoldAction(action)) return;
      for (const key of foldChanges(foldables(), action, hit.node.key, path)) { if (folded().has(key)) folded().delete(key); else folded().add(key); }
      draw();
      focusRow(hit.node.key);
    }, { target: e.target });
  }, { signal: ac.signal });
  draw();

  return {
    element,
    update(next, { error = '' } = {}) {
      view = next;
      loading.hidden = !!view || !!error;
      damaged.hidden = !view?.damaged;
      failed.hidden = !error;
      failed.textContent = error;
      const s = signature(view);
      if (s !== sig) {
        const hadFocus = tree.contains(document.activeElement);
        sig = s;
        roots = toNodes(view);
        walk(roots, (n) => { if (n.children && !known.has(n.key)) { known.add(n.key); closed.add(n.key); } });
        build();
        draw();
        if (hadFocus) rows.get(active)?.row.focus();
        return;
      }
      const actions = new Map();
      walk(toNodes(view), (n) => { if (n.action) actions.set(n.key, n.action); });
      walk(roots, (n) => { if (n.action) n.action.allowed = actions.get(n.key).allowed; });
      draw();
    },
    setArea(id) { if (id && (!roots.length || roots.some((n) => n.key === id))) { choose(id); if (roots.length) frame.select(id); } },
    areaTitle: () => roots.find((n) => n.key === current)?.label ?? '',
    destroy() { ac.abort(); search.destroy(); menu.destroy(); frame.destroy(); },
  };
}
