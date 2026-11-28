import { el } from './dom.js';
import { t } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { createColumnTable } from './column-table.js';
import { SECURE_COLUMN } from './project-pane.js';
import { assocSecureCell } from './secure-shield.js';
import { singleLine } from '../core/format.js';
import { compileQuery } from '../core/search-query.js';
import { createContextMenu } from './context-menu.js';
import { wireTableKeys } from './table-keys.js';
import { linkText } from './link-drag.js';
import { isGaDrag, gaDragIds } from './topology-tree.js';

const TUNNEL_ASSOC_COLUMNS = [
  SECURE_COLUMN,
  { key: 'ga', title: N_('Gruppenadresse') },
  { key: 'description', title: N_('Beschreibung') },
  { key: 'dpt', title: N_('Datentyp') },
  { key: 'central', title: N_('Zentralfunktion') },
];
const tcols = (cols) => cols.map((c) => ({ ...c, title: c.fixed ? c.title : t(c.title) }));
const gaKey = (a) => String(a ?? '').split(/[/.]/).map((x) => x.padStart(5, '0')).join('/');

export function createTunnelAssocs(host, { linkDrag = null, readonly = false, lock = null, onDropGas = null, onUnlink = null } = {}) {
  const box = el('div', 'tunnel-assocs', {});
  const list = el('div', 'tunnel-assocs-list');
  const empty = el('p', 'project-devices-empty');
  box.append(list, empty);
  host.replaceChildren(box);
  let table = null;
  let alive = true;
  let state = { rows: [], search: '' };
  let selected = null;
  const menu = createContextMenu();
  const isRO = () => (typeof readonly === 'function' ? !!readonly() : !!readonly);
  const lockOf = () => ((typeof lock === 'function' ? lock() : lock) ?? { disabled: false, title: '' });
  const editable = () => !isRO() && !lockOf().disabled && !!onUnlink;
  const canDrop = () => !isRO() && !lockOf().disabled && !!onDropGas;
  if (onDropGas) {
    box.addEventListener('dragover', (e) => {
      if (!canDrop() || !isGaDrag(e.dataTransfer)) return;
      const ok = linkDrag ? linkDrag.accept(e, linkText(state.label ?? '')) : (e.preventDefault(), true);
      box.classList.toggle('is-link-target', !!ok);
    });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('is-link-target'); });
    box.addEventListener('drop', (e) => {
      box.classList.remove('is-link-target');
      if (!canDrop() || !isGaDrag(e.dataTransfer) || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      const ids = gaDragIds(e.dataTransfer);
      if (ids.length) onDropGas(ids);
    });
  }
  const keys = wireTableKeys(list, {
    rowSel: 'tbody tr[data-ga]', readonly: () => !editable(),
    onDelete: (tr) => {
      if (!alive || !editable() || !tr.classList.contains('selected')) return false;
      onUnlink(tr.dataset.ga);
      return true;
    },
  });

  const SEARCH_FIELDS = ['address', 'name', 'description', 'dpt', 'central'].map((key) => ({ key, kind: 'text' }));
  function render() {
    if (!alive) return;
    const q = compileQuery(state.search ?? '', SEARCH_FIELDS, { named: false });
    const rows = q.empty ? state.rows : state.rows.filter((r) => q.match((k) => r[k]));
    const props = {
      storeKey: 'openknx.cols.tunnelassocs', cls: 'data-table project-devices-table project-assocs-table tunnel-assocs-table', columns: tcols(TUNNEL_ASSOC_COLUMNS), items: rows, lead: true, fitCells: true,
      emptyKeys: state.rows.some((r) => r.secure) ? null : new Set(['secure']),
      value: (r, k) => (k === 'ga' ? gaKey(r.address) : k === 'secure' ? (r.secure ? 1 : 0) : String(r[k] ?? '').toLocaleLowerCase('de')),
      defaultSort: { key: 'ga', dir: 1 },
      onChange: render,
      row: (r) => {
        const tr = el('tr', r.id === selected ? 'selected' : '', { 'data-ga': r.id, tabindex: '-1' });
        const select = () => { selected = r.id; for (const x of list.querySelectorAll('tr[data-ga]')) x.classList.toggle('selected', x === tr); };
        tr.addEventListener('click', select);
        tr.addEventListener('contextmenu', (e) => {
          if (!editable()) return;
          e.preventDefault();
          select();
          menu.open([{ action: 'unlink', icon: 'link-variant-off', label: t('Trennen'), shortcut: 'delete' }], e.clientX, e.clientY, (action) => { if (action === 'unlink') onUnlink(r.id); });
        });
        return {
          tr,
          cells: { secure: r.secure ? assocSecureCell() : '', ga: singleLine(`${r.address} ${r.name ?? ''}`.trim()), description: r.description ?? '', dpt: r.dpt ?? '', central: r.central ?? '' },
          lead: el('span', 'mdi mdi-view-grid-outline is-ga'),
        };
      },
    };
    if (table) table.update(props); else table = createColumnTable(list, props);
    box.title = lockOf().disabled ? lockOf().title : '';
    empty.textContent = state.rows.length ? t('Keine Assoziation passt zur Suche.') : !canDrop() ? t('Keine Assoziationen.') : t('Keine Assoziationen – Gruppenadressen per Drag & Drop mit dem Tunnel verknüpfen.');
    empty.hidden = rows.length > 0;
    list.append(empty);
  }

  return {
    attached: () => box.parentNode === host,
    update(next = {}) { state = { ...state, ...next }; render(); },
    destroy() { alive = false; keys.destroy?.(); menu.destroy?.(); table?.destroy?.(); table = null; box.remove(); },
  };
}
