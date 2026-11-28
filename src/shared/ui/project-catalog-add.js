import { el } from './dom.js';
import { t } from './i18n.js';
import { createCatalogAddDialog } from './catalog-add-dialog.js';
import { ADD_VIEWS, addTargets, pickTarget, viewLabel, initialChoice, parseAddState } from './catalog-add-targets.js';
import { rootOf } from './project-kit.js';
import { viewStorage } from '../platform/view-storage.js';

const ADD_STATE_KEY = 'openknx.catalogAdd';

export function createProjectCatalogAdd(sh) {
  const { ctx, P, RO } = sh;
  const { panesOf } = sh;
  const addDevices = (...a) => sh.addDevices(...a);

  const loadState = () => { try { return parseAddState(viewStorage().getItem(ADD_STATE_KEY)); } catch { return parseAddState(null); } };
  const saveState = (view, value, saved) => {
    try { viewStorage().setItem(ADD_STATE_KEY, JSON.stringify({ view, targets: { ...saved.targets, [view]: value } })); } catch { }
  };

  const marked = () => ctx.catalog.selection?.({ unlocked: true }) ?? [];

  const otherPanes = (d) => panesOf(d).filter((p) => p.panel !== 'products');

  async function openAddDialog(x) {
    const d = rootOf(x ?? P.data.get(P.active));
    const items = marked();
    if (!d || !items.length || sh.frozen(d)) return null;
    const others = otherPanes(d);
    const saved = loadState();
    const start = initialChoice(d.project, { sel: others[0]?.sel, saved });
    const views = ADD_VIEWS.map((v) => ({ value: v, label: viewLabel(v, t) }));
    const dlg = createCatalogAddDialog(document.body, {
      products: items.map((it) => ({ name: it.name, order: it.order })),
      views, view: start.view, value: start.value, count: 1,
      targetsOf: (view) => addTargets(d.project, view, t),
      onViewChange: (view) => dlg.update({ value: pickTarget(addTargets(d.project, view, t), saved.targets[view])?.value ?? null }),
    });
    const res = await dlg.result;
    if (!res) return null;
    const hit = addTargets(d.project, res.view, t).find((e) => e.value === res.value);
    if (!hit) return null;
    saveState(res.view, res.value, saved);
    const wanted = res.view === 'topology' ? 'topology' : 'buildings';
    const pane = others.find((p) => p.panel === wanted) ?? others[0] ?? null;
    const list = items.flatMap((it) => Array.from({ length: res.count }, () => it));
    return addDevices(pane ?? d, { items: list, ...hit.target, stay: !pane });
  }

  function addButton() {
    if (P.addBtn) return P.addBtn;
    const b = el('button', 'tool-btn', { type: 'button', id: 'catalog-add-devices', 'data-action': 'add-devices' },
      el('span', 'mdi mdi-plus-box-multiple-outline'), el('span', 'tool-btn-text', { text: t('Zum Projekt hinzufügen …') }));
    b.dataset.fitPrio = '4';
    b.addEventListener('click', () => { if (!b.disabled) openAddDialog(); });
    P.addBtn = b;
    return b;
  }
  function syncAddButton() {
    const b = P.addBtn;
    const d = P.data.get(P.active);
    if (!b || !b.isConnected || !d) return;
    const all = ctx.catalog.selection?.() ?? [];
    const items = marked();
    b.disabled = !items.length || sh.frozen(d);
    b.title = sh.frozen(d) ? t('Das Projekt wird in einem anderen Fenster bearbeitet – hier nur lesen.')
      : all.length && !items.length ? (all.find((m) => m.lockTitle)?.lockTitle ?? '')
        : !items.length ? t('Zum Hinzufügen zuerst Produkte im Katalog markieren')
          : t('Markierte Produkte als Geräte zum Projekt hinzufügen (Anzahl und Ziel wählen)');
  }

  function placeAddButton(catalog) {
    if (RO) return;
    const btn = addButton();
    if (!btn.isConnected) {
      const bar = catalog.querySelector('.cat-toolbar');
      const take = bar?.querySelector('#catalog-take');
      const del = bar?.querySelector('#catalog-delete');
      if (take) take.before(btn); else if (del) del.after(btn); else bar?.querySelector('.spacer')?.before(btn);
    }
    syncAddButton();
  }

  return { openAddDialog, addButton, syncAddButton, placeAddButton };
}
