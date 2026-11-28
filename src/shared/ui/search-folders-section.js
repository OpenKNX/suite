import { el } from './dom.js';
import { t } from './i18n.js';
import { collatorFor } from './collator.js';
import { ask } from './dialog.js';
import { askSearchFolder, folderKindLabel } from './search-folder-dialog.js';
import { FOLDER_KINDS, folderLabel } from '../core/search-folders.js';

const kindRank = (kind) => { const i = FOLDER_KINDS.indexOf(kind); return i < 0 ? FOLDER_KINDS.length : i; };
const NAME_ORDER = collatorFor(undefined, { sensitivity: 'base' });
const byKindAndName = (a, b) => kindRank(a.kind) - kindRank(b.kind) || NAME_ORDER.compare(folderLabel(a, t), folderLabel(b, t));

export function renderSearchFoldersSection(ctx, { sectionHead }) {
  const api = () => ctx.config.api.searchFolders;
  const list = el('div', 'settings-search-folders-list', { role: 'list' });
  const state = { items: [], loaded: false, error: '' };
  const fail = (e) => ctx.setStatus?.(e?.message ?? String(e), true);

  function draw() {
    if (state.error) { list.replaceChildren(el('p', 'settings-hint is-error', { text: state.error })); return; }
    if (!state.items.length) {
      list.replaceChildren(el('p', 'settings-hint', { 'data-empty': 'search-folders',
        text: state.loaded ? t('Noch keine eigenen Suchordner angelegt. Man legt sie auch per Rechtsklick auf „Suchordner“ im Baum an.') : t('Suchordner werden gelesen …') }));
      return;
    }
    list.replaceChildren(...[...state.items].sort(byKindAndName).map((f) => {
      const edit = el('button', 'tool-btn icon-only', { type: 'button', 'data-action': 'edit-search-folder', title: t('Suchordner bearbeiten'), 'aria-label': t('Suchordner bearbeiten') }, el('span', 'mdi mdi-pencil-outline'));
      const del = el('button', 'tool-btn icon-only', { type: 'button', 'data-action': 'remove-search-folder', title: t('Suchordner löschen'), 'aria-label': t('Suchordner löschen') }, el('span', 'mdi mdi-delete-outline'));
      edit.addEventListener('click', () => editFolder(f));
      del.addEventListener('click', () => removeFolder(f));
      return el('div', 'settings-search-folder', { role: 'listitem', 'data-search-folder': f.id },
        el('span', 'mdi mdi-folder-search settings-search-folder-icon', { 'aria-hidden': 'true' }),
        el('span', 'settings-search-folder-name', { text: folderLabel(f, t), title: folderLabel(f, t) }),
        el('span', 'settings-search-folder-kind', { text: folderKindLabel(f.kind) }),
        el('span', 'settings-search-folder-query', { text: f.query || t('(leer – zeigt alles)'), title: f.query || '' }),
        edit, del);
    }));
  }

  async function load() {
    try { state.items = await api().list(); state.error = ''; } catch (e) { state.error = e?.message ?? String(e); fail(e); }
    state.loaded = true;
    draw();
  }
  async function reload() {
    await load();
    try { ctx.refreshSearchFolders?.(); } catch { }
  }

  async function editFolder(existing = null) {
    const v = await askSearchFolder({
      folder: existing, gaStyle: ctx.searchFolderGaStyle?.() ?? 'ThreeLevel',
      count: ctx.searchFolderCount ? (kind, query) => ctx.searchFolderCount(kind, query) : null,
    });
    if (!v) return;
    try {
      if (existing) await api().update(existing.id, v); else await api().create(v);
      ctx.setStatus?.(t('Gespeichert.'));
    } catch (e) { fail(e); }
    await reload();
  }

  async function removeFolder(f) {
    const yes = await ask(t('Suchordner „{name}“ endgültig löschen?', { name: folderLabel(f, t) }),
      { title: t('Suchordner löschen'), kind: 'danger', icon: 'alert-outline', buttons: [{ label: t('Ja'), value: true }, { label: t('Nein'), value: false, primary: true }] });
    if (!yes) return;
    try { await api().remove(f.id); } catch (e) { fail(e); }
    await reload();
  }

  const add = el('button', 'tool-btn', { type: 'button', 'data-action': 'add-search-folder', title: t('Eigenen Suchordner hinzufügen') }, el('span', 'mdi mdi-plus'), el('span', '', { text: t('Suchordner hinzufügen') }));
  add.addEventListener('click', () => editFolder());
  draw();
  load();
  return el('section', 'settings-section settings-search-folders', { 'data-section': 'search-folders' },
    sectionHead('folder-search-outline', t('Suchordner'), add),
    el('p', 'settings-hint', { text: t('Gespeicherte Suchen, die für alle Projekte gelten. Sie stehen im Baum unter „Suchordner“ und zeigen immer die aktuellen Treffer.') }),
    list);
}
