import { el } from './dom.js';
import { t } from './i18n.js';
import { createDialogFrame } from './dialog-frame.js';
import { createTableState, LOAD_DELAY_MS } from './loading-box.js';
import { clippedTip } from './clipped-tip.js';
import { hasModifier } from './keys.js';
import { NATURAL_BASE } from './collator.js';

const ROOT_ICONS = { home: 'home-outline', network: 'folder-network-outline' };
const rootName = (r) => r.name ?? (r.kind === 'home' ? t('Benutzerordner') : r.path);
const icon = (name) => el('span', `cat-tree-icon mdi mdi-${name}`, { 'aria-hidden': 'true' });
const label = (text) => el('span', 'cat-tree-label', { text });

export function openFolderDialog({ api, current = '', host = document.body } = {}) {
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  let req = 0;
  let data = null;
  let rows = [];
  let active = -1;

  const frame = createDialogFrame({ kind: 'question', size: 'l', title: t('Ordner auswählen'), icon: 'folder-open-outline', className: 'folder-dialog', onCancel: () => done(null) });
  const crumbs = el('nav', 'folder-dialog-crumbs', { 'aria-label': t('Pfad') });
  const roots = el('div', 'folder-dialog-roots', { role: 'group', 'aria-label': t('Laufwerke') });
  const list = el('div', 'folder-dialog-list', { role: 'listbox', tabindex: '0', 'aria-label': t('Ordner') });
  const error = el('div', 'folder-dialog-error', { role: 'alert', hidden: '' });
  const state = createTableState({ emptyCls: 'folder-dialog-empty', delay: LOAD_DELAY_MS });
  const more = el('p', 'folder-dialog-more', { text: t('Es werden nicht alle Ordner angezeigt.'), hidden: '' });
  const pane = el('div', 'folder-dialog-pane', {}, error, list, more, state.node);
  const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('Auswählen') });
  const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
  ok.disabled = true;

  function done(value) {
    if (closed) return;
    closed = true;
    state.destroy();
    frame.close();
    resolve(value);
  }

  const chosen = () => (rows[active] && !rows[active].up ? rows[active].path : data?.path ?? '');
  const showChosen = () => {
    frame.setStatus(chosen());
    frame.statusEl.title = chosen();
  };

  function select(i) {
    rows[active]?.node.classList.remove('selected');
    rows[active]?.node.setAttribute('aria-selected', 'false');
    active = i;
    const row = rows[active];
    if (row) {
      row.node.classList.add('selected');
      row.node.setAttribute('aria-selected', 'true');
      row.node.scrollIntoView?.({ block: 'nearest' });
      list.setAttribute('aria-activedescendant', row.node.id);
    } else list.removeAttribute('aria-activedescendant');
    showChosen();
  }

  function row(i, { name, path, up = false }) {
    const text = label(up ? t('Übergeordneter Ordner') : name);
    const node = el('div', 'cat-tree-item', { role: 'option', id: `folder-dialog-row-${i}`, 'aria-selected': 'false' }, icon(up ? 'arrow-up' : 'folder-outline'), text);
    clippedTip(node, text);
    node.addEventListener('click', () => select(i));
    node.addEventListener('dblclick', () => go(path));
    return { node, name, path, up };
  }

  function draw() {
    crumbs.replaceChildren(...data.crumbs.flatMap((c, i) => {
      const b = el('button', 'folder-dialog-crumb', { type: 'button', text: c.name, title: c.path });
      if (i === data.crumbs.length - 1) b.setAttribute('aria-current', 'location');
      b.addEventListener('click', () => go(c.path));
      return i ? [el('span', 'folder-dialog-sep mdi mdi-chevron-right', { 'aria-hidden': 'true' }), b] : [b];
    }));
    crumbs.scrollLeft = crumbs.scrollWidth;
    roots.replaceChildren(...data.roots.map((r) => {
      const here = r.path === data.path;
      const text = label(rootName(r));
      const b = el('button', `cat-tree-item${here ? ' selected' : ''}`, { type: 'button' }, icon(ROOT_ICONS[r.kind] ?? 'harddisk'), text);
      if (here) b.setAttribute('aria-current', 'true');
      clippedTip(b, text);
      b.addEventListener('click', () => go(r.path));
      return b;
    }));
    const entries = [...(data.parent ? [{ path: data.parent, up: true }] : []), ...data.folders];
    rows = entries.map((entry, i) => row(i, entry));
    list.replaceChildren(...rows.map((r) => r.node));
    more.hidden = !data.truncated;
    pane.scrollTop = 0;
    select(-1);
  }

  const showState = (loading) => state.sync({ loading, failed: !error.hidden, empty: data && !data.folders.length ? t('Keine Unterordner') : null });

  async function load(path, { fallback = false } = {}) {
    const my = ++req;
    const stale = () => closed || my !== req;
    error.hidden = true;
    showState(true);
    try {
      const answer = await api.settingsBackup.folders(path || undefined);
      if (stale()) return;
      data = answer;
      ok.disabled = false;
      draw();
    } catch (e) {
      if (stale()) return;
      if (fallback) { load(''); return; }
      error.textContent = e?.message ?? String(e);
      error.hidden = false;
      select(-1);
      pane.scrollTop = 0;
    }
    showState(false);
  }
  function go(path) {
    list.focus();
    load(path);
  }

  function jump(char) {
    for (let n = 1; n <= rows.length; n += 1) {
      const i = (active + n) % rows.length;
      if (!rows[i].up && NATURAL_BASE.compare(rows[i].name.charAt(0), char) === 0) { select(i); return true; }
    }
    return false;
  }

  list.addEventListener('keydown', (e) => {
    if (hasModifier(e) || !data) return;
    const last = rows.length - 1;
    const target = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last }[e.key];
    if (target !== undefined) { if (rows.length) select(target); }
    else if (e.key === 'Enter') { if (rows[active]) load(rows[active].path); }
    else if (e.key === 'Backspace') { if (data.parent) load(data.parent); }
    else if (e.key.length !== 1 || !jump(e.key)) return;
    e.preventDefault();
  });
  ok.addEventListener('click', () => done(chosen()));
  cancel.addEventListener('click', () => done(null));

  frame.body.append(crumbs, el('div', 'folder-dialog-browse', {}, roots, pane));
  frame.setButtons([ok, cancel]);
  frame.open(host);
  list.focus();
  load(current, { fallback: !!current });
  return result;
}
