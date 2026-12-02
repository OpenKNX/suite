import { el } from '../../shared/ui/dom.js';
import { markdown } from '../../shared/core/markdown.js';
import { t, pt } from '../../shared/ui/i18n.js';
import { createTopologyTree } from '../../shared/ui/topology-tree.js';
import { createSplitter } from '../../shared/ui/splitter.js';
import { createContextMenu } from '../../shared/ui/context-menu.js';
import { createSearchBox } from '../../shared/ui/search-box.js';
import { createToolMenu } from '../../shared/ui/tool-menu.js';
import { DEVICE_ICON } from '../../shared/ui/device-icon.js';
import { viewStorage } from '../../shared/platform/view-storage.js';
import { messageBox, ask, createDialog, messageBlocks, YES_NO_SAFE } from '../../shared/ui/dialog.js';
import { loadingBox } from '../../shared/ui/loading-box.js';
import { N_ } from '../../shared/core/i18n.js';
import { createColumnTable, columnState } from '../../shared/ui/column-table.js';
import { createTableSelection } from '../../shared/ui/table-select.js';
import { buildCatalog, compareVersion, parseVersion, normalizeAppId } from '../../shared/core/openknx-catalog-model.js';
import { saveBlob } from '../../shared/ui/save-blob.js';
import { signHintShown, setSignHintShown } from './sign-hint.js';
import { errorText } from './labels.js';
import { createCatalogProps } from './catalog-props.js';
import { zipParts, zipVariant } from '../catalog/model/zip-name.mjs';
import { createTabBar } from './tab-bar.js';
import { dateText, sizeText, errorTexts } from './catalog-format.js';

const PANEL_KEY = 'openknx.devices.catalogPanel';
const PANELS = [
  { value: 'apps', icon: 'package-variant-closed', label: () => t('Anwendungen') },
  { value: 'devices', icon: DEVICE_ICON, label: () => t('Geräte'), disabled: true, title: () => t('Kommt später') },
];
const GROUP_LISTED = 'group:listed';
const GROUP_OTHER = 'group:other';
const GROUP_FAVORITES = 'group:favorites';
const IMPORT_ID = '~imported';
const GROUP_IMPORTED = 'group:imported';
const GROUP_ICON = { [GROUP_LISTED]: 'view-grid-outline', [GROUP_OTHER]: 'archive-outline', [GROUP_FAVORITES]: 'star', [GROUP_IMPORTED]: 'tray-arrow-down' };
const APP_ICON = 'package-variant-closed';
const appIcon = (app) => (app.archived ? 'archive-outline' : APP_ICON);
const MAIN_KEY = 'openknx.devices.catalogMain';
const MAIN_TABS = [['releases', 'tag-multiple-outline', N_('Releases')], ['devices', 'chip', N_('Geräte')]];
const GROUPS_KEY = 'openknx.devices.catalogGroups';
const repoKey = (repository) => `repo:${repository}`;
const favKey = (repository) => `fav:${repository}`;
const isGroup = (key) => key.startsWith('group:');
const impApp = (imp) => zipParts(imp.name)?.app ?? imp.appName ?? String(imp.name ?? '').replace(/\.zip$/i, '');
const repoOf = (key) => (key.startsWith('repo:') ? key.slice(5) : key.startsWith('fav:') ? key.slice(4) : null);
const isZipAsset = (a) => a.zip === true || /\.zip$/i.test(a.name);
const COLS_KEY = 'openknx.cols.devicesReleases';
const IMPORT_COLS_KEY = 'openknx.cols.devicesImports';
const DEFAULT_SORT = { key: 'date', dir: -1 };
const textCmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const SORT_COLS = [
  { key: 'version', cmp: { key: (r) => r.parts, compare: (a, b) => compareVersion(a, b) } },
  { key: 'name', cmp: { key: (r) => (r.import ? impApp(r.import) : null), compare: textCmp } },
  { key: 'variant', cmp: { key: (r, src) => { const a = r.assets.find(isZipAsset); return a ? zipVariant(a.name, src.repo ?? '') : null; }, compare: textCmp } },
  { key: 'date', cmp: { key: (r) => (r.publishedAt ? Date.parse(r.publishedAt) : null), compare: (a, b) => a - b } },
  { key: 'appid', cmp: { key: (r, src) => src.ids(r).map((a) => a.appId).join(', ') || null, compare: textCmp } },
  { key: 'file', cmp: { key: (r) => r.assets.find(isZipAsset)?.name ?? null, compare: textCmp } },
  { key: 'size', cmp: { key: (r) => { const s = r.assets.find(isZipAsset)?.size; return Number.isFinite(s) ? s : null; }, compare: (a, b) => a - b } },
  { key: 'loaded', cmp: { key: (r, src) => { const a = r.assets.find(isZipAsset); return a ? (src.loaded(a) ? 1 : 0) : null; }, compare: (a, b) => a - b } },
];
export const releaseColumns = () => [
  { key: 'loaded', title: t('Geladen'), headIcon: 'tray-arrow-down', fixedWidth: true, grow: 0, cls: 'catalog-loaded' },
  { key: 'version', title: t('Version'), grow: 0, sample: '88.88.88' },
  { key: 'variant', title: t('Variante'), grow: 0, sample: 'OneWire' },
  { key: 'date', title: t('Datum'), grow: 0, minWidth: 100, sample: '30.12.2026', optional: 2 },
  { key: 'appid', title: t('App-ID'), grow: 0, minWidth: 110, sample: '$A012, $A013' },
  { key: 'file', title: t('Datei'), grow: 1, minWidth: 120, shrink: 'middle' },
  { key: 'size', title: t('Größe'), grow: 0, minWidth: 90, cls: 'catalog-size', sample: '2.048 KiB', optional: 1 },
];
export const importColumns = () => [
  { key: 'name', title: t('Name'), grow: 0, sample: 'RaumController' },
  { key: 'version', title: t('Version'), grow: 0, sample: '88.88.88' },
  { key: 'variant', title: t('Variante'), grow: 0, sample: 'OneWire' },
  { key: 'appid', title: t('App-ID'), grow: 0, minWidth: 110, sample: '$A012, $A013' },
  { key: 'date', title: t('Datum'), grow: 0, minWidth: 100, sample: '30.12.2026', optional: 2 },
  { key: 'file', title: t('Datei'), grow: 1, minWidth: 120, shrink: 'middle' },
  { key: 'size', title: t('Größe'), grow: 0, minWidth: 90, cls: 'catalog-size', sample: '2.048 KiB', optional: 1 },
];
const importKey = (imp) => imp.sha256 ?? imp.id;
const importRelease = (imp) => ({
  tag: importKey(imp), version: zipParts(imp.name)?.version ?? imp.version ?? null, parts: parseVersion(zipParts(imp.name)?.version ?? imp.version)?.parts ?? null, publishedAt: Number.isFinite(imp.importedAt) ? new Date(imp.importedAt).toISOString() : null, prerelease: false, body: '', url: null,
  assets: [{ name: imp.name, size: imp.size, sha256: imp.sha256 ?? null, zip: true }], import: imp,
});
const releaseAppIds = (r, app) => app.appIds.filter((a) => a.prerelease === r.prerelease);

export function createCatalogView({ host, store, toolsHost = null, initial = null, initialVersion = null, onSelect = () => {}, onError = (e) => messageBox(errorText(e), { kind: 'error' }), setStatus = (text) => messageBox(text, { title: t('Hinweis') }) }) {
  let alive = true;
  let selected = initial || GROUP_LISTED;
  let wantVersion = initialVersion;
  let model = null;
  let modelFor = null;
  const ac = new AbortController();
  const menu = createContextMenu();

  const tools = el('span', 'device-tools catalog-tools');
  const searchBox = el('div', 'search-box', { 'data-history': 'devices-catalog' }, el('input', '', { type: 'text', placeholder: t('Suchen'), 'aria-label': t('Suchen'), autocomplete: 'off', spellcheck: 'false' }));
  const refreshIcon = (spin) => el('span', `mdi mdi-refresh${spin ? ' mdi-spin' : ''}`, { 'aria-hidden': 'true' });
  let refreshSym = refreshIcon(false);
  const refreshBtn = el('button', 'tool-btn', { type: 'button', 'data-action': 'refresh', title: t('Den Katalog jetzt neu laden (höchstens alle 10 Sekunden)') },
    refreshSym, el('span', 'tool-btn-text', { text: pt('Katalog', 'Aktualisieren') }));
  const importIcon = (spin) => el('span', `mdi mdi-${spin ? 'loading mdi-spin' : 'tray-arrow-up'}`, { 'aria-hidden': 'true' });
  let importSym = importIcon(false);
  const importBtn = el('button', 'tool-btn', { type: 'button', 'data-action': 'import', title: t('Ein Zip aus dem Rechner in den Katalog importieren (Applikation und Firmware)') },
    importSym, el('span', 'tool-btn-text', { text: t('Importieren') }));
  const importInput = el('input', 'flash-file-input', { type: 'file', accept: '.zip', hidden: '', tabindex: '-1', 'data-action': 'import-file', 'aria-hidden': 'true' });
  tools.append(importBtn, refreshBtn, searchBox);
  let query = '';

  const treeHost = el('div', 'devices-tree');
  const noMatch = el('p', 'empty-hint', { text: t('Keine Treffer.'), hidden: '' });
  const savedPanel = (() => { try { const v = viewStorage().getItem(PANEL_KEY); return PANELS.some((x) => x.value === v && !x.disabled) ? v : 'apps'; } catch { return 'apps'; } })();
  let panel = savedPanel;
  const panelDef = () => PANELS.find((x) => x.value === panel);
  const panelIcon = el('span', `project-panel-icon mdi mdi-${panelDef().icon}`);
  const panelLabel = el('span', 'project-panel-text', { text: panelDef().label() });
  const panelSelect = el('button', 'project-panel-select', { type: 'button', title: t('Ansicht des Baums wählen'), 'aria-label': t('Ansicht des Baums'), 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    panelIcon, panelLabel, el('span', 'project-panel-chevron mdi mdi-chevron-down'));
  const picker = createToolMenu();
  const openPicker = (focus) => picker.open({
    items: PANELS.map((x) => ({ kind: x.value, label: x.label(), icon: x.icon, ...(x.disabled ? { disabled: true, title: x.title() } : {}) })), anchor: panelSelect, owner: panelSelect, selected: panel,
    minWidth: panelSelect.getBoundingClientRect().width, cls: 'tool-menu-panels', focus,
    onPick: (v) => { if (!alive || v === panel) return; panel = v; try { viewStorage().setItem(PANEL_KEY, v); } catch { } },
  });
  panelSelect.addEventListener('click', () => { if (picker.isOpen(panelSelect)) picker.close(); else openPicker(false); }, { signal: ac.signal });
  panelSelect.addEventListener('keydown', (e) => {
    if (picker.isOpen(panelSelect) || !['Enter', ' ', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    openPicker(true);
  }, { signal: ac.signal });
  const panelHead = el('header', 'project-panel-head', {}, panelSelect);
  treeHost.classList.add('project-panel-body');
  const nav = el('aside', 'cat-tree-pane devices-nav catalog-nav', {}, panelHead, treeHost, noMatch);
  const details = el('div', 'devices-details catalog-details');
  const main = el('section', 'cat-main devices-main', {}, details);
  const props = createCatalogProps({
    store, menu,
    onError: (e, name) => { if (alive) messageBox(t('„{name}“ konnte nicht heruntergeladen werden: {reason}', { name, reason: errorText(e) }), { title: t('Download fehlgeschlagen'), kind: 'error' }); },
  });
  const element = el('div', 'view-frame catalog-frame', {}, el('div', 'cat-body', {}, nav, main, props.element, props.rail));
  element.append(importInput);
  host.append(element);
  if (toolsHost) toolsHost.append(tools); else element.prepend(tools);
  const splitter = createSplitter(nav, { key: 'catalog-nav', edge: 'right', min: 200, max: () => Math.max(200, element.clientWidth - 300 - (props.element.hidden ? 0 : props.element.offsetWidth)) });
  const propsSplitter = createSplitter(props.element, { key: 'devices-catalog-props', edge: 'left', min: 220, max: () => Math.max(220, element.clientWidth - 300 - nav.offsetWidth), standard: () => 320 });

  const current = () => store.state.catalog;
  const ensureModel = () => {
    const c = current();
    if (c?.applications !== modelFor?.applications || c?.releases !== modelFor?.releases) {
      model = c?.applications || c?.releases ? buildCatalog({ applications: c.applications, releases: c.releases }) : null;
      modelFor = { applications: c?.applications, releases: c?.releases };
    }
    return model;
  };
  const listsDiffer = () => store.state.imports !== shownLists?.imports || store.state.favorites !== shownLists?.favorites;
  const hasChanged = () => current()?.applications !== shown?.applications || current()?.releases !== shown?.releases || Boolean(store.state.catalogError) !== shownFailed;
  let shown = null;
  let shownLists = null;
  let favReady = false;
  let impReady = false;
  let importing = false;
  let shownFailed = false;
  let revealed = false;

  const idsText = (app) => app.appIds.map((a) => `${a.appId} (${a.label})`).join(', ');
  const appNode = (app, key = repoKey(app.repository), badge = null) => ({ key, ...(badge ? { badge } : {}), label: app.repository, icon: appIcon(app), title: [app.description, idsText(app), app.archived ? t('Archiviert') : ''].filter(Boolean).join('\n') });
  function nodes() {
    const m = ensureModel();
    if (!m) return [];
    const q = query.trim().toLowerCase();
    const hit = (a) => !q || [a.repository, a.description, ...a.appIds.map((x) => x.appId)].some((x) => String(x ?? '').toLowerCase().includes(q));
    const listed = m.apps.filter((a) => a.listed && hit(a));
    const other = m.apps.filter((a) => !a.listed && hit(a));
    const favs = favApps().filter(hit);
    const starOf = (a) => (favSet().has(a.repository) ? 'star' : null);
    const imps = importsList().filter((i) => !q || [i.name, i.appName, i.version, impApp(i)].some((x) => String(x ?? '').toLowerCase().includes(q)));
    return [
      ...(imps.length ? [{ key: GROUP_IMPORTED, label: t('Importiert'), icon: GROUP_ICON[GROUP_IMPORTED], indent: true, count: imps.length }] : []),
      ...(favs.length ? [{ key: GROUP_FAVORITES, label: t('Favoriten'), icon: GROUP_ICON[GROUP_FAVORITES], collapsible: true, count: favs.length, kids: favs.map((a) => appNode(a, favKey(a.repository))) }] : []),
      ...(listed.length || !q ? [{ key: GROUP_LISTED, label: t('Anwendungen'), icon: GROUP_ICON[GROUP_LISTED], collapsible: true, count: listed.length, kids: listed.map((a) => appNode(a, repoKey(a.repository), starOf(a))) }] : []),
      ...(other.length ? [{ key: GROUP_OTHER, label: t('Weitere Repositories'), icon: GROUP_ICON[GROUP_OTHER], collapsible: true, count: other.length, kids: other.map((a) => appNode(a, repoKey(a.repository), starOf(a))) }] : []),
    ];
  }
  const favSet = () => new Set(store.state.favorites ?? []);
  const favApps = () => { const set = favSet(); return (ensureModel()?.apps ?? []).filter((a) => set.has(a.repository)); };
  const importsList = () => store.state.imports ?? [];
  const appOfKey = (key) => { const repo = repoOf(key); return repo === null ? null : ensureModel()?.apps.find((a) => a.repository === repo) ?? null; };
  const newestZip = (app) => {
    const withZip = app.releases.filter((r) => r.assets.some(isZipAsset));
    const r = withZip.find((x) => !x.prerelease) ?? withZip[0] ?? null;
    return r ? { r, asset: r.assets.find(isZipAsset).name, a: r.assets.find(isZipAsset) } : null;
  };
  const isLoaded = (a) => Boolean(a && (!a.url || cachedUrls.has(a.url)));
  const treeMenu = (n) => {
    if (n.key === GROUP_IMPORTED) return [{ action: 'import', icon: 'tray-arrow-up', label: t('Importieren'), disabled: importing }];
    const app = appOfKey(n.key);
    if (!app) return [];
    const hit = newestZip(app);
    const why = hit ? '' : t('Diese Anwendung hat kein Release mit Zip');
    const isFav = favSet().has(app.repository);
    return [
      { action: 'favorite', icon: isFav ? 'star' : 'star-outline', label: isFav ? t('Aus Favoriten entfernen') : t('Zu Favoriten hinzufügen'), disabled: !favReady, title: favReady ? '' : t('Die Favoriten werden noch geladen') },
      { separator: true },
      ...(app.helpThread ? [{ action: 'help', icon: 'forum-outline', label: t('Hilfe-Thread öffnen') }] : []),
      ...(app.repoUrl ? [{ action: 'repo', icon: 'github', label: t('Repository öffnen') }] : []),
      ...(app.helpThread || app.repoUrl ? [{ separator: true }] : []),
      ...(hit && !isLoaded(hit.a)
        ? [{ action: 'load', icon: 'tray-arrow-down', label: t('Lokal herunterladen (neueste Version)'), disabled: loading.has(hit.a.url) }]
        : [
          { action: 'knxprod', icon: 'package-down', label: t('Erstelle .knxprod (neueste Version)'), disabled: !hit || busy.has(busyKey('knxprod', app.repository, hit.r, hit.asset)), title: why },
          { action: 'zip', icon: 'tray-arrow-down', label: t('Exportieren (neueste Version)'), disabled: !hit || busy.has(busyKey('zip', app.repository, hit.r, hit.asset)), title: why },
        ]),
    ];
  };
  const treeMenuPick = (n, action) => {
    if (n.key === GROUP_IMPORTED) { if (action === 'import' && !importing) importInput.click(); return; }
    const app = appOfKey(n.key);
    if (!app) return;
    const hit = newestZip(app);
    if (action === 'favorite') toggleFavorite(app);
    else if (action === 'load' && hit) loadZip(hit.a);
    else if (action === 'knxprod' && hit) exportKnxprod(app.repository, hit.r, hit.asset);
    else if (action === 'zip' && hit) exportZip(app.repository, hit.r, hit.asset);
    else if (action === 'help' && app.helpThread) window.open(app.helpThread, '_blank', 'noopener,noreferrer');
    else if (action === 'repo' && app.repoUrl) window.open(app.repoUrl, '_blank', 'noopener,noreferrer');
  };
  const closedGroups = (() => { try { const v = JSON.parse(viewStorage().getItem(GROUPS_KEY) ?? '[]'); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } })();
  const saveGroups = () => { try { viewStorage().setItem(GROUPS_KEY, JSON.stringify([...closedGroups])); } catch { } };
  const searching = () => Boolean(query.trim());
  const expandedNow = () => (searching() ? new Set() : new Set([...closedGroups].map((k) => `${k}:closed`)));
  const toggleGroup = (n) => {
    if (searching() || !isGroup(n.key) || !n.kids?.length) return;
    if (closedGroups.has(n.key)) closedGroups.delete(n.key); else closedGroups.add(n.key);
    saveGroups();
    drawTree();
  };
  const groupOfKey = (key) => (key.startsWith('fav:') ? GROUP_FAVORITES : ensureModel()?.apps.find((a) => a.repository === repoOf(key))?.listed === false ? GROUP_OTHER : GROUP_LISTED);
  const revealGroup = (key) => {
    if (repoOf(key) === null) return;
    if (closedGroups.delete(groupOfKey(key))) saveGroups();
  };
  const treeProps = () => ({ nodes: nodes(), selected, expanded: expandedNow(), onSelect: (n) => select(n.key), onToggle: toggleGroup, menu: treeMenu, onMenu: treeMenuPick });
  const treeBox = createTopologyTree(treeHost, treeProps());
  const drawTree = () => { treeBox.update(treeProps()); noMatch.hidden = !(query.trim() && !nodes().length); };
  treeHost.addEventListener('dblclick', (e) => {
    if (e.target.closest?.('.topology-toggle')) return;
    const key = e.target.closest?.('.topology-row.is-root')?.dataset.key;
    const n = key ? nodes().find((x) => x.key === key) : null;
    if (n) toggleGroup(n);
  }, { signal: ac.signal });
  const search = createSearchBox(searchBox, { theme: 'devices-catalog', onChange: (v) => { query = v; drawTree(); } });

  const none = () => el('span', 'devices-none', { text: '–' });
  const isZip = isZipAsset;

  function releaseText(r) {
    if (!r.body.trim()) return none();
    const body = el('div', 'catalog-body help-body');
    body.innerHTML = markdown(r.body, { gfm: true });
    return body;
  }

  const SIGN_WHY = { unsupported: N_('Die Produktdatei kann nicht signiert werden. Voraussetzung ist die Desktopversion des Gerätemanagers unter Windows sowie eine originale ETS inkl. gültiger Lizenz.'), 'no-ets': N_('Die Produktdatei kann nicht signiert werden, weil auf diesem Rechner keine passende ETS gefunden wurde. Voraussetzung ist eine originale ETS inkl. gültiger Lizenz.'), failed: N_('Die Produktdatei konnte nicht signiert werden. Voraussetzung ist eine originale ETS inkl. gültiger Lizenz.') };
  const busy = new Set();
  const busyKey = (kind, repository, r, asset) => `${kind}|${repository}|${r.tag}|${asset}`;
  const refOf = (repository, r, asset) => (r.import ? { import: importKey(r.import) } : { repository, tag: r.tag, asset });
  async function signing(ref) {
    const ctl = new AbortController();
    let finished = false;
    const wait = createDialog(document.body, {
      title: t('Produktdatei wird signiert …'), kind: 'info', icon: 'information-outline', text: '',
      content: loadingBox(t('Die ETS signiert die Produktdatei. Das kann einen Moment dauern.'), true),
      buttons: [{ label: t('Abbrechen'), value: 'cancel', cancel: true }],
    });
    wait.result.then(() => { if (!finished) ctl.abort(); });
    const close = () => wait.destroy();
    ac.signal.addEventListener('abort', close, { once: true });
    try {
      return await store.knxprodExport({ ...ref, sign: true, signal: ctl.signal });
    } catch (e) {
      if (!ctl.signal.aborted && alive) onError(e);
      return null;
    } finally {
      finished = true;
      ac.signal.removeEventListener('abort', close);
      wait.destroy();
    }
  }
  async function exportKnxprod(repository, r, asset) {
    const key = busyKey('knxprod', repository, r, asset);
    if (busy.has(key)) return;
    busy.add(key);
    try {
      const sign = await guard(() => store.knxprodSign());
      if (!sign) return;
      const unsignedOk = async (why, error = null) => {
        if (!signHintShown()) return true;
        const r = await ask(t(SIGN_WHY[why] ?? SIGN_WHY.unsupported), {
          title: t('Produktdatei kann nicht signiert werden'), kind: 'warning', icon: 'alert-outline',
          buttons: [{ label: t('Unsigniert herunterladen'), value: true, primary: true }, { label: t('Abbrechen'), value: false }],
          check: { label: t('Diesen Dialog erneut anzeigen'), checked: true },
          ...(error?.params?.reason ? { content: messageBlocks([t('Ursache: {reason}', { reason: error.params.reason })]) } : {}),
        });
        if (r.value && !r.checked) setSignHintShown(false);
        return r.value;
      };
      if (!sign.available && (!(await unsignedOk(sign.reason)) || !alive)) return;
      const out = sign.available ? await signing(refOf(repository, r, asset)) : await guard(() => store.knxprodExport(refOf(repository, r, asset)));
      if (!out || !alive) return;
      if (sign.available && out.sign !== 'signed' && (!(await unsignedOk(out.sign ?? 'failed', out.sign === 'failed' ? out.signError : null)) || !alive)) return;
      saveBlob(out.blob, out.name ?? `${asset.replace(/\.zip$/i, '')}${out.sign === 'signed' ? '' : '.nosign'}.knxprod`);
      for (const w of out.warnings ?? []) setStatus(t(w.text, w.params ?? undefined), 'hint');
    } finally { busy.delete(key); }
  }
  async function exportZip(repository, r, asset) {
    const key = busyKey('zip', repository, r, asset);
    if (busy.has(key)) return;
    busy.add(key);
    try {
      const out = await guard(() => store.zipExport(refOf(repository, r, asset)));
      if (!out || !alive) return;
      saveBlob(out.blob, out.name ?? asset);
    } finally { busy.delete(key); }
  }

  const shaTitle = (a) => (a?.sha256 ? { title: `SHA-256 ${a.sha256}` } : {});
  const zipsOf = (r) => r.assets.filter(isZip);
  const ROW_SEP = '\u001f';
  const rowId = ({ g, a }) => `${g.r.tag}${ROW_SEP}${a?.name ?? ''}`;
  const rowsOf = (g) => (zipsOf(g.r).length ? zipsOf(g.r) : [null]).map((a) => ({ g, a }));

  let releaseCtl = null;
  let cachedUrls = new Set();
  const loadingUrls = new Set();
  async function refreshLoaded() {
    try {
      const r = await store.catalogAssetStates?.();
      if (!alive || !Array.isArray(r?.cached)) return;
      cachedUrls = new Set(r.cached);
      releaseCtl?.refresh?.();
    } catch { }
  }
  let mountInfoSplitter = null;
  let infoSplitter = null;
  let pick = { repository: null, tag: null, row: null };

  const zipItems = (repository, r, a) => (a && !isLoaded(a) ? [{ action: 'load', icon: 'tray-arrow-down', label: t('Lokal herunterladen'), disabled: loading.has(a.url) }, { separator: true }] : [
    { action: 'knxprod', icon: 'package-down', label: t('Erstelle .knxprod'), disabled: !a || busy.has(busyKey('knxprod', repository, r, a.name)) || Boolean(r.import && !r.import.hasApp), title: !a ? t('Dieses Release hat kein Zip') : r.import && !r.import.hasApp ? t('Dieses Zip enthält keine Applikation') : '' },
    { action: 'zip', icon: 'tray-arrow-down', label: t('Exportieren'), disabled: !a || busy.has(busyKey('zip', repository, r, a.name)), title: a ? '' : t('Dieses Release hat kein Zip') },
    { separator: true },
    ...(a?.url ? [{ action: 'unload', icon: 'trash-can-outline', label: t('Lokal entfernen'), disabled: loading.has(a.url) || busy.has(busyKey('knxprod', repository, r, a.name)) || busy.has(busyKey('zip', repository, r, a.name)) }, { separator: true }] : []),
  ]);
  const loading = new Set();
  async function unloadZip(a) {
    if (!a?.url || loading.has(a.url)) return;
    try { await store.catalogAssetRemove(a.url); } catch (e) { if (alive) onError(e, a.name); return; }
    if (!alive) return;
    cachedUrls.delete(a.url);
    releaseCtl?.loadedCell?.(a.url);
  }
  async function loadZip(a) {
    if (!a?.url || loading.has(a.url)) return;
    loading.add(a.url);
    try { await props.loadAsset(a); } finally { loading.delete(a.url); }
  }

  function tableDetails(src) {
    const out = [];
    const groups = src.releases.map((r, i) => ({ r, i }));
    let order = groups;
    const infoBody = el('div', 'help-pane-body');
    const info = el('aside', 'help-pane catalog-info', { 'aria-live': 'polite' }, infoBody);
    const pane = el('div', 'catalog-table-pane');
    let shownTag = null;
    const showInfo = (rowKey) => {
      const tag = rowKey.split(ROW_SEP)[0];
      const g = groups.find((x) => x.r.tag === tag);
      if (!g) return;
      pick = { repository: src.id, tag, row: rowKey, version: g.r.version ?? g.r.tag };
      drawProps();
      if (tag === shownTag) return;
      shownTag = tag;
      onSelect();
      infoBody.replaceChildren(src.info(g.r));
      infoBody.scrollTop = 0;
    };
    const columnsOf = src.columns ?? releaseColumns;
    const sortNow = () => columnState(src.storeKey, columnsOf(), DEFAULT_SORT, null, true).sort ?? DEFAULT_SORT;
    const sorted = () => {
      const sort = sortNow();
      const cmp = SORT_COLS.find((c) => c.key === sort.key)?.cmp;
      if (!cmp) return groups;
      return [...groups].sort((a, b) => {
        const ka = cmp.key(a.r, src); const kb = cmp.key(b.r, src);
        if (ka == null || kb == null) return ka == null && kb == null ? a.i - b.i : ka == null ? 1 : -1;
        return sort.dir * cmp.compare(ka, kb) || a.i - b.i;
      });
    };
    const loadedCell = (s, a) => (loadingUrls.has(a.url) ? el('span', 'mdi mdi-loading mdi-spin catalog-loading', { title: t('Wird geladen …'), 'aria-label': t('Wird geladen …') }) : s.loaded(a) ? el('span', 'mdi mdi-check', { title: t('Geladen'), 'aria-label': t('Geladen') }) : '');
    const cells = ({ g, a }) => {
      const r = g.r;
      const ids = src.ids(r);
      return {
        name: r.import ? el('span', '', { text: impApp(r.import), title: a?.name ?? '' }) : '–',
        version: el('span', '', { title: r.tag }, el('span', 'catalog-version', { text: src.versionText(r) }), ...(r.prerelease ? [el('span', 'catalog-pre', { text: t('Vorabversion') })] : [])),
        variant: (a && zipVariant(a.name, src.repo ?? '')) || '–',
        date: dateText(r.publishedAt),
        appid: ids.length ? el('span', 'catalog-appid', { text: ids.map((x) => x.appId).join(', '), title: ids.map((x) => (x.label ? `${x.appId} (${x.label})` : x.appId)).join(', ') }) : '–',
        file: a ? el('span', '', { text: a.name, title: a.name }) : '–',
        size: a ? sizeText(a.size) : '',
        loaded: !a ? el('span', 'mdi mdi-alpha-x-box-outline catalog-nofile', { title: t('Keine Datei im Release'), 'aria-label': t('Keine Datei im Release') }) : loadedCell(src, a),
      };
    };
    const row = (item) => {
      const tr = el('tr', 'catalog-row', { 'data-row': rowId(item), 'data-tag': item.g.r.tag, ...(item.a ? { 'data-asset': item.a.name } : {}), ...shaTitle(item.a) });
      tr.addEventListener('contextmenu', (e) => { e.preventDefault(); sel.contextSelect(rowId(item)); openRowMenu(item, e.clientX, e.clientY, e.target); }, { signal: ac.signal });
      return { tr, cells: cells(item) };
    };
    function openRowMenu({ g, a }, x, y, target = null) {
      menu.open(src.menu(g.r, a), x, y, (action) => src.pickMenu(action, g.r, a), { target });
    }
    pane.addEventListener('keydown', (e) => {
      if (e.target.matches?.('tr.catalog-row') === false || !(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return;
      const tr = e.target;
      const item = order.flatMap(rowsOf).find((it) => rowId(it) === tr.dataset.row);
      if (!item) return;
      e.preventDefault();
      const box = tr.getBoundingClientRect();
      sel.contextSelect(rowId(item));
      openRowMenu(item, Math.round(box.left + 24), Math.round(box.bottom), tr);
    }, { signal: ac.signal });
    const items = () => { order = sorted(); return order.flatMap(rowsOf); };
    const decorate = () => {
      const sort = sortNow();
      for (const th of ct.table.querySelectorAll('thead th[data-key]')) {
        th.tabIndex = 0;
        th.setAttribute('aria-sort', th.dataset.key === sort.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');
        th.addEventListener('keydown', (e) => { if (e.target === th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); th.click(); } }, { signal: ac.signal });
      }
    };
    const redraw = () => { ct.update({ items: items(), columns: columnsOf() }); decorate(); sel.sync(); };
    const ct = createColumnTable(pane, { storeKey: src.storeKey, cls: 'data-table catalog-releases', columns: columnsOf(), items: items(), presorted: true, value: () => '', defaultSort: DEFAULT_SORT, sessionSort: true, fit: true, onChange: () => redraw(), row });
    decorate();
    const sel = createTableSelection(pane, {
      attr: 'data-row', multi: false, order: () => order.flatMap(rowsOf).map(rowId),
      paint: (ids) => { for (const tr of pane.querySelectorAll('tbody tr[data-row]')) { const on = ids.has(tr.dataset.row); tr.classList.toggle('selected', on); tr.setAttribute('aria-selected', String(on)); } },
      onChange: ({ active }) => { if (active !== null) showInfo(active); },
    });
    const rowKeys = order.flatMap(rowsOf).map(rowId);
    const byVersion = wantVersion ? rowKeys.find((k) => { const r = groups.find((x) => x.r.tag === k.split(ROW_SEP)[0])?.r; return r && (r.version ?? r.tag) === wantVersion; }) : null;
    wantVersion = null;
    const same = byVersion ?? (pick.repository === src.id ? (rowKeys.includes(pick.row) ? pick.row : rowKeys.find((k) => k.split(ROW_SEP)[0] === pick.tag)) : null);
    sel.only(same ?? rowKeys[0]);
    sel.sync();
    releaseCtl = { destroy() { sel.destroy(); ct.destroy(); }, refresh: redraw, loadedCell: (url) => {
      for (const it of order.flatMap(rowsOf)) {
        if (it.a?.url !== url) continue;
        const td = pane.querySelector(`tbody tr[data-row="${CSS.escape(rowId(it))}"] td.catalog-loaded`);
        if (td) td.replaceChildren(loadedCell(src, it.a));
      }
    } };
    mountInfoSplitter = () => { infoSplitter = createSplitter(info, { key: 'catalog-info', edge: 'top', min: 80, max: () => Math.max(80, details.clientHeight - 120), standard: () => 200 }); };
    out.push(pane, info);
    return out;
  }

  function appDetails(app) {
    if (!app.releases.length) return [el('p', 'empty-hint', { text: t('Diese Anwendung hat keine Releases.') })];
    return tableDetails({
      id: app.repository, repo: app.repository, releases: app.releases, storeKey: COLS_KEY, loaded: (a) => Boolean(a?.url && cachedUrls.has(a.url)),
      ids: (r) => releaseAppIds(r, app), versionText: (r) => r.version ?? r.tag, info: releaseText,
      menu: (r, a) => [...zipItems(app.repository, r, a), { action: 'page', icon: 'open-in-new', label: t('Release-Seite öffnen'), disabled: !r.url }],
      pickMenu: (action, r, a) => {
        if (action === 'load' && a) loadZip(a);
        else if (action === 'unload' && a) unloadZip(a);
        else if (action === 'knxprod' && a) exportKnxprod(app.repository, r, a.name);
        else if (action === 'zip' && a) exportZip(app.repository, r, a.name);
        else if (action === 'page' && r.url) window.open(r.url, '_blank', 'noopener,noreferrer');
      },
    });
  }

  function importDetails() {
    const list = importsList().map(importRelease);
    if (!list.length) return [el('p', 'empty-hint', { text: t('Es sind keine Zips importiert.') })];
    return tableDetails({
      id: IMPORT_ID, releases: list, storeKey: IMPORT_COLS_KEY, columns: importColumns, loaded: () => true,
      ids: (r) => (r.import.appIds ?? []).map((x) => ({ appId: normalizeAppId(x) ?? String(x), label: '' })), versionText: (r) => r.version ?? '–', info: importInfo,
      menu: (r, a) => [...zipItems('', r, a), { action: 'remove', icon: 'delete-outline', label: t('Entfernen') }],
      pickMenu: (action, r, a) => {
        if (action === 'knxprod' && a) exportKnxprod('', r, a.name);
        else if (action === 'zip' && a) exportZip('', r, a.name);
        else if (action === 'remove') removeImport(r.import);
      },
    });
  }
  function importInfo(r) {
    const imp = r.import;
    const body = el('div', 'catalog-body help-body');
    body.append(
      el('p', '', { text: t('Applikation: {name}', { name: imp.appName ?? '–' }) }),
      el('p', '', { text: t('Version: {version}', { version: imp.version ?? '–' }) }),
      el('p', '', { text: imp.hasFirmware ? t('Firmware enthalten') : t('Keine Firmware') }),
    );
    return body;
  }

  let mainTabsCtl = null;
  const mainTab = () => { try { const v = viewStorage().getItem(MAIN_KEY); return MAIN_TABS.some(([id]) => id === v) ? v : 'releases'; } catch { return 'releases'; } };
  function mainTabs({ empty = false, only = null } = {}) {
    const pickTab = (key) => {
      if (key === mainTab()) return;
      try { viewStorage().setItem(MAIN_KEY, key); } catch { }
      drawDetails();
      drawProps();
      details.querySelector(`.catalog-main-tabs button[data-tab="${key}"]`)?.focus();
    };
    const tb = createTabBar({ items: empty ? [] : MAIN_TABS.filter(([key]) => !only || key === only).map(([key, icon, label]) => ({ key, icon, label: t(label) })), active: only ?? mainTab(), label: t('Anwendung'), onPick: pickTab, cls: 'catalog-main-tabs' });
    mainTabsCtl = tb;
    return tb.bar;
  }
  function drawDetails() {
    mainTabsCtl?.destroy();
    mainTabsCtl = null;
    infoSplitter?.destroy();
    infoSplitter = null;
    releaseCtl?.destroy();
    releaseCtl = null;
    mountInfoSplitter = null;
    details.classList.remove('is-release-view', 'split-content');
    const m = ensureModel();
    if (selected === GROUP_IMPORTED && importsList().length) { showTable([mainTabs({ only: 'releases' }), ...importDetails()]); return; }
    if (!m) {
      const failed = store.state.catalogError;
      details.replaceChildren(el('p', 'empty-hint', { text: failed ? errorText(failed) : current()?.refreshing || !current() ? t('Der Katalog wird geladen …') : t('Der Katalog ist leer.') }));
      return;
    }
    const app = appOfKey(selected);
    if (app) {
      const tabs = mainTabs();
      if (mainTab() === 'devices') {
        details.classList.add('is-release-view');
        details.replaceChildren(tabs, el('p', 'empty-hint catalog-main-hint', { text: t('Hier werden später alle kompatiblen Geräte als Kacheln aufgelistet.') }));
        return;
      }
      showTable([tabs, ...appDetails(app)]);
      refreshLoaded();
      return;
    }
    details.classList.add('is-release-view', 'split-content');
    details.replaceChildren(mainTabs({ empty: true }), el('div', 'props-empty catalog-empty', { text: t('Wähle links eine Anwendung, um ihre Releases zu sehen.') }));
  }
  function showTable(tableNodes) {
    details.replaceChildren(...tableNodes);
    if (mountInfoSplitter) { details.classList.add('is-release-view', 'split-content'); mountInfoSplitter(); }
  }

  function drawBar() {
    const busy = Boolean(current()?.refreshing);
    refreshBtn.disabled = busy;
    if (refreshSym.classList.contains('mdi-spin') !== busy) { const next = refreshIcon(busy); refreshSym.replaceWith(next); refreshSym = next; }
    importBtn.disabled = importing;
    if (importSym.classList.contains('mdi-spin') !== importing) { const next = importIcon(importing); importSym.replaceWith(next); importSym = next; }
  }

  function normalize(key) {
    const m = ensureModel();
    if (key === GROUP_LISTED || key === GROUP_OTHER) return key;
    if (key === GROUP_FAVORITES) return !favReady || !m || favApps().length ? key : GROUP_LISTED;
    if (key === GROUP_IMPORTED) return !impReady || importsList().length ? key : GROUP_LISTED;
    const repo = repoOf(key);
    if (repo === null) return GROUP_LISTED;
    if (!m) return key;
    if (!m.apps.some((a) => a.repository === repo)) return GROUP_LISTED;
    if (key.startsWith('fav:') && favReady && !favSet().has(repo)) return repoKey(repo);
    return key;
  }

  function propsContext() {
    if (isGroup(selected)) {
      const m = ensureModel();
      if (!m && selected !== GROUP_IMPORTED) return null;
      if (selected === GROUP_IMPORTED) {
        const imp = pick.repository === IMPORT_ID ? importsList().find((i) => importKey(i) === pick.tag) : null;
        if (imp) return { kind: 'import', imp, asset: { name: imp.name, size: imp.size, sha256: imp.sha256 ?? null, import: importKey(imp) } };
        return { kind: 'group', title: groupLabel(selected), count: importsList().length };
      }
      const list = selected === GROUP_FAVORITES ? favApps() : (m?.apps ?? []).filter((a) => a.listed === (selected === GROUP_LISTED));
      return { kind: 'group', title: groupLabel(selected), count: list.length };
    }
    const app = appOfKey(selected);
    if (!app) return null;
    const release = pick.repository === app.repository ? app.releases.find((r) => r.tag === pick.tag) ?? null : null;
    const name = release && pick.row ? pick.row.split(ROW_SEP)[1] : '';
    const asset = release ? release.assets.find((a) => a.name === name && isZipAsset(a)) ?? null : null;
    return { kind: 'app', app, release, asset };
  }
  function drawProps() {
    if (!alive) return;
    props.setMode(appOfKey(selected) && mainTab() === 'devices' ? 'info' : 'releases');
    props.show(propsContext());
  }

  function redraw() {
    let fallback = false;
    const next = normalize(selected);
    if (next !== selected) { if (next === GROUP_LISTED) wantVersion = null; selected = next; fallback = true; }
    if (!revealed && ensureModel()) { revealed = true; revealGroup(selected); }
    drawTree();
    drawDetails();
    drawProps();
    drawBar();
    onSelect({ fallback });
    shown = { applications: current()?.applications, releases: current()?.releases };
    shownFailed = Boolean(store.state.catalogError);
    shownLists = { imports: store.state.imports, favorites: store.state.favorites };
  }

  function select(key) {
    if (!alive) return;
    const next = normalize(key);
    const fallback = next !== key;
    if (next === GROUP_LISTED && fallback) wantVersion = null;
    selected = next;
    revealGroup(selected);
    drawTree();
    drawDetails();
    drawProps();
    onSelect({ fallback });
  }

  function listsChanged() {
    const next = normalize(selected);
    const moved = next !== selected;
    if (moved) selected = next;
    shownLists = { imports: store.state.imports, favorites: store.state.favorites };
    drawTree();
    if (moved || selected === GROUP_IMPORTED || selected === GROUP_FAVORITES) { drawDetails(); drawProps(); onSelect({ fallback: moved }); }
  }

  const address = () => {
    const repo = repoOf(selected);
    const withVersion = repo && pick.repository === repo && pick.version ? { version: pick.version } : {};
    if (selected.startsWith('fav:')) return { app: '~favorites', sub: repo, ...withVersion };
    return { app: repo ?? (selected === GROUP_OTHER ? '~other' : selected === GROUP_IMPORTED ? '~imported' : selected === GROUP_FAVORITES ? '~favorites' : null), ...withVersion };
  };
  const place = ({ app = null, sub = null, version = null } = {}) => {
    if (!alive) return;
    pick = { repository: null, tag: null, row: null };
    wantVersion = version;
    select(app === '~other' ? GROUP_OTHER : app === '~imported' ? GROUP_IMPORTED : app === '~favorites' ? (sub ? favKey(sub) : GROUP_FAVORITES) : app ? repoKey(app) : GROUP_LISTED);
  };
  const groupLabel = (key) => ({ [GROUP_LISTED]: t('Anwendungen'), [GROUP_OTHER]: t('Weitere Repositories'), [GROUP_FAVORITES]: t('Favoriten'), [GROUP_IMPORTED]: t('Importiert') })[key];
  const crumbs = () => {
    const group = (key) => ({ label: groupLabel(key), key, icon: GROUP_ICON[key] });
    if (isGroup(selected)) return [group(selected)];
    const app = ensureModel()?.apps.find((x) => x.repository === repoOf(selected));
    return [group(selected.startsWith('fav:') ? GROUP_FAVORITES : app && !app.listed ? GROUP_OTHER : GROUP_LISTED), { label: position(), key: selected, icon: app ? appIcon(app) : APP_ICON }];
  };
  const navigate = (key) => {
    if (!alive) return;
    if (isGroup(key)) { select(key); return; }
    pick = { repository: null, tag: null, row: null };
    select(key);
  };
  const position = () => (isGroup(selected) ? groupLabel(selected) : repoOf(selected));

  async function guard(fn) { try { return await fn(); } catch (e) { if (alive) onError(e); return null; } }
  refreshBtn.addEventListener('click', async () => {
    const c = await guard(() => store.refreshCatalog({ force: true }));
    if (alive && c?.skipped) setStatus(t('Gerade erst aktualisiert, bitte einen Moment warten'), 'hint');
    else if (alive && c && errorTexts(c).length) setStatus(errorTexts(c).join('\n'), 'hint');
  }, { signal: ac.signal });

  const importReason = (e) => {
    const text = e?.code === 'tooLarge' ? N_('Die Datei ist zu groß für den Import.')
      : e?.code === 'badZip' ? N_('Die Datei ist kein gültiges Zip-Archiv.')
        : e?.code === 'noContent' ? N_('Das Zip enthält weder eine Applikation noch Firmware.')
          : e?.status === 415 ? N_('Der Server hat die Datei nicht angenommen (falscher Dateityp).')
            : e?.code === 'storeBusy' && !e.text ? N_('Die Ablage des Katalogs ist gerade nicht lesbar. Es wurde nichts geändert.') : null;
    return errorText(text ? { text } : e);
  };
  const failDialog = (title, text) => { if (alive) messageBox(text, { title, kind: 'error' }); };
  const progFill = el('div', 'import-bar-fill');
  const progCount = el('span', 'import-count');
  const progText = el('span', 'catalog-progress-text');
  const progBar = el('div', 'import-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, progFill);
  const progress = el('div', 'import-progress catalog-progress', { hidden: '', 'data-role': 'import-progress', role: 'status' }, progBar, progCount, progText);
  element.prepend(progress);
  const paintProgress = (name, fraction) => {
    const waiting = fraction >= 1;
    const pct = Math.round(Math.min(1, fraction) * 100);
    progress.hidden = false;
    progFill.style.width = `${pct}%`;
    progBar.setAttribute('aria-valuenow', String(pct));
    progress.classList.toggle('is-waiting', waiting);
    progCount.textContent = waiting ? '' : `${pct} %`;
    progText.textContent = waiting ? t('„{name}“ wird geprüft und gespeichert …', { name }) : t('„{name}“ wird hochgeladen …', { name });
  };
  importBtn.addEventListener('click', () => { if (!importing) importInput.click(); }, { signal: ac.signal });
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0] ?? null;
    importInput.value = '';
    if (!file || importing) return;
    importing = true;
    drawBar();
    paintProgress(file.name, 0);
    try {
      const imp = await store.importZip(file, file.name, (fraction) => { if (alive) paintProgress(file.name, fraction); });
      if (!alive) return;
      if (imp) pick = { repository: IMPORT_ID, tag: importKey(imp), row: `${importKey(imp)}${ROW_SEP}${imp.name}`, version: zipParts(imp.name)?.version ?? imp.version ?? importKey(imp) };
      wantVersion = null;
      select(GROUP_IMPORTED);
    } catch (e) { failDialog(t('Import fehlgeschlagen'), t('„{name}“ konnte nicht importiert werden: {reason}', { name: file.name, reason: importReason(e) })); } finally { importing = false; if (alive) { progress.hidden = true; drawBar(); } }
  }, { signal: ac.signal });

  async function removeImport(imp) {
    const ok = await ask(t('Das importierte Zip „{name}“ aus dem Katalog entfernen?', { name: imp.name }), { title: t('Import entfernen'), kind: 'danger', icon: 'alert-outline', buttons: YES_NO_SAFE() });
    if (!ok || !alive) return;
    try { await store.removeImport(importKey(imp)); } catch (e) { failDialog(t('Entfernen fehlgeschlagen'), t('„{name}“ konnte nicht entfernt werden: {reason}', { name: imp.name, reason: importReason(e) })); }
    if (!alive) return;
    pick = { repository: null, tag: null, row: null };
    listsChanged();
  }

  async function toggleFavorite(app) {
    if (!favReady) return;
    await guard(() => store.toggleFavorite(app.repository, !favSet().has(app.repository)));
  }

  let loadingLists = null;
  function loadLists() {
    if (loadingLists) return loadingLists;
    const one = (ready, load) => (ready() ? Promise.resolve() : Promise.resolve().then(() => load()).then(() => true, () => false));
    loadingLists = Promise.all([
      one(() => impReady, () => store.loadImports?.()).then((ok) => { if (ok) impReady = true; }),
      one(() => favReady, () => store.loadFavorites?.()).then((ok) => { if (ok) favReady = true; }),
    ]).then(() => { loadingLists = null; if (alive) listsChanged(); });
    return loadingLists;
  }

  async function activate() {
    if (!alive) return;
    redraw();
    const lists = loadLists();
    try { if (!current()) await store.loadCatalog(); } catch { }
    await lists;
    try { await store.refreshCatalog({ force: false }); } catch { }
  }

  const off = store.on((ev) => {
    if (alive && ev.kind === 'assetload' && ev.event?.url) {
      const { url, phase } = ev.event;
      const was = loadingUrls.has(url);
      const wasCached = cachedUrls.has(url);
      if (phase === 'removed') { loadingUrls.delete(url); cachedUrls.delete(url); } else if (phase === 'done') { loadingUrls.delete(url); cachedUrls.add(url); } else if (phase === 'error') loadingUrls.delete(url); else loadingUrls.add(url);
      if (was !== loadingUrls.has(url) || wasCached !== cachedUrls.has(url)) releaseCtl?.loadedCell?.(url);
      return;
    }
    if (!alive || ev.kind !== 'catalog') return;
    if (!impReady || !favReady) loadLists();
    if (hasChanged()) redraw();
    else { drawBar(); if (listsDiffer()) listsChanged(); }
  });
  redraw();

  return {
    element, tools, activate, busy: () => importing || busy.size > 0,
    select, position, crumbs, navigate, key: () => selected, address, place,
    destroy() { alive = false; off(); ac.abort(); splitter.destroy(); propsSplitter.destroy(); mainTabsCtl?.destroy(); props.destroy(); picker.destroy(); search.destroy(); menu.destroy(); infoSplitter?.destroy(); releaseCtl?.destroy(); treeBox.destroy(); tools.remove(); element.remove(); },
  };
}
