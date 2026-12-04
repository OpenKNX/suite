import { el } from '../shared/ui/dom.js';
import { tipNode } from '../shared/ui/tooltip.js';
import { numberSpinner } from '../shared/ui/number-spinner.js';
import { addressField } from '../shared/ui/address-field.js';
import { createHexInput } from '../shared/ui/hex-input.js';
import { createSerialInput } from '../shared/ui/serial-input.js';
import { createProjectPrepare } from '../shared/ui/project-prepare.js';
import { createCatalogRebuildHint } from '../shared/ui/catalog-rebuild-hint.js';
import { DEVICE_ICON, DEVICE_ICON_PROPS, tunnelIconProps } from '../shared/ui/device-icon.js';
import { secureBadgeProps } from '../shared/ui/secure-shield.js';
import { PA_MARK_CLS } from '../shared/ui/project-kit.js';
import { slotName, slotIconProps } from '../shared/ui/tunnel-slot.js';
import { createSearchBox } from '../shared/ui/search-box.js';
import { createGaInput } from '../shared/ui/ga-input.js';
import { createGaExportDialog } from '../shared/ui/ga-export-dialog.js';
import { createSearchBuilder } from '../shared/ui/search-builder.js';
import { askSearchFolder } from '../shared/ui/search-folder-dialog.js';
import { renderSearchFoldersSection } from '../shared/ui/search-folders-section.js';
import { createTabScroller } from '../shared/ui/tab-scroller.js';
import { createShellTab, renderShellTabs } from '../shared/ui/shell-tab.js';
import { createTabFit } from '../shared/ui/tab-fit.js';
import { createDialog } from '../shared/ui/dialog.js';
import { createDialogFrame } from '../shared/ui/dialog-frame.js';
import { createSplitter } from '../shared/ui/splitter.js';
import { createSplitView } from '../shared/ui/split-view.js';
import { renderMemory, releaseMemory } from '../shared/ui/memory-view.js';
import { reconstructCheck, reconstructCheckDetails } from '../shared/core/reconstruct-check.js';
import { openReconstructCheckDialog, checkTitle } from '../shared/ui/reconstruct-check-dialog.js';
import { createCatalogView } from '../shared/ui/catalog-view.js';
import { emptyNote, dlist } from '../shared/ui/props-panel.js';
import { createAccordion } from '../shared/ui/accordion.js';
import { createTodoPanel } from '../shared/ui/todo-panel.js';
import { createHistoryPanel } from '../shared/ui/history-panel.js';
import { createOpsPanel } from '../shared/ui/ops-panel.js';
import { createFormDialog } from '../shared/ui/form-dialog.js';
import { createLoginScreen } from '../shared/ui/login-screen.js';
import { createCertificateDialog } from '../shared/ui/certificate-dialog.js';
import { createSecurityNotice } from '../shared/ui/security-notice-dialog.js';
import { createKeyringDialog } from '../shared/ui/keyring-dialog.js';
import { createSecureAccessDialog } from '../shared/ui/secure-access-dialog.js';
import { createBackboneKeyDialog } from '../shared/ui/backbone-key-dialog.js';
import { createImportDialog } from '../shared/ui/import-dialog.js';
import { changeWays } from '../shared/core/upgrade.js';
import { createAppChangeDialog } from '../shared/ui/app-change-dialog.js';
import { createReconstructDialog } from '../shared/ui/reconstruct-dialog.js';
import { lineScanRows } from '../shared/core/line-scan.js';
import { createSnapshotDialog } from '../shared/ui/snapshot-dialog.js';
import { createOnlineCatalogDialog } from '../shared/ui/online-catalog-dialog.js';
import { createShareDialog } from '../shared/ui/share-dialog.js';
import { infoSections, infoTable, infoTitle, loadingBox } from '../shared/ui/device-info.js';
import { createProjectHome } from '../shared/ui/project-home.js';
import { createProjectBar } from '../shared/ui/project-bar.js';
import { createProjectWindow } from '../shared/ui/project-window.js';
import { createTopologyTree } from '../shared/ui/topology-tree.js';
import { createProjectBuildings } from '../shared/ui/project-buildings.js';
import { createProjectSearchFolders } from '../shared/ui/project-search-folders.js';
import { createToolMenu } from '../shared/ui/tool-menu.js';
import { createDatePicker } from '../shared/ui/date-picker.js';
import { createColorPicker, TAG_PRESETS, luminance } from '../shared/ui/color-picker.js';
import { createTagField, schemaOfNamespace, schemaText } from '../shared/ui/project-tags.js';
import { createUiMultiSelect } from '../shared/ui/ui-multiselect.js';
import { createLinkDialog } from '../shared/ui/link-dialog.js';
import { createAddDialog } from '../shared/ui/add-dialog.js';
import { askTopologyAdd } from '../shared/ui/topology-add-dialog.js';
import { createCatalogAddDialog } from '../shared/ui/catalog-add-dialog.js';
import { functionIcon, TRADE_ICON } from '../shared/ui/project-functions.js';
import { createSplitButton } from '../shared/ui/split-button.js';
import { renderSettings, renderInfo, LINE_LABELS } from '../shared/ui/project-props.js';
import { createFilterTableView } from '../shared/ui/filter-table-view.js';
import { filterTable } from '../shared/core/filter-table.js';
import { renderSettingsView } from '../shared/ui/settings-view.js';
import { renderKeyringSection } from '../shared/ui/keyring-section.js';
import { renderApduMaxSection } from '../shared/ui/apdu-max-section.js';
import { createMasterSection } from '../shared/ui/master-section.js';
import { createStartView } from '../shared/ui/start-view.js';
import { createDiagnosticsView } from '../editor/ui/diagnostics-view.js';
import { createViewFrame } from '../shared/ui/side-nav.js';
import { createDptInput } from '../editor/ui/dpt-input.js';
import { openWriteValueDialog } from '../editor/ui/write-value-dialog.js';
import { uiSelect, createUiSelect } from '../shared/ui/ui-select.js';
import { createColumnTable } from '../shared/ui/column-table.js';
import { createProgressItem, setProgressStep, finishProgressItem, rowProgress } from '../shared/ui/row-progress.js';
import { monitorNames } from '../editor/core/group-monitor.js';
import { busmonTelegram } from '../editor/core/busmonitor.js';
import { allObjs } from '../shared/core/model.js';
import { flatPages, multiOf, commonPath } from '../shared/core/multi-page.js';
import { markdown } from '../shared/core/markdown.js';
import { FLAT_PAGES, GRID_BLOCK, TABLE_BLOCK, COVER, createDemoCtx } from './demo.js';
import { createToolbarFit } from '../shared/ui/toolbar-fit.js';

export function html(text) {
  const t = document.createElement('template');
  t.innerHTML = text.trim();
  return t.content.firstElementChild;
}
export function adoptCss(text) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return sheet;
}
const force = (node, state) => { if (node) node.dataset.force = state; return node; };
const sample = (caption, ...nodes) => el('figure', 'sg-sample', {}, ...nodes, el('figcaption', '', { text: caption }));
const frame = (cls = '', style = '', ...kids) => el('div', `sg-frame ${cls}`.trim(), { style: style || false }, ...kids);
function loginShot(value = '', mark) {
  const d = createLoginScreen(document.body, {});
  const copy = d.element.cloneNode(true);
  d.destroy();
  copy.setAttribute('open', '');
  copy.style.cssText = 'position: relative; height: 560px;';
  if (value) { copy.querySelector('.login-input').setAttribute('value', value); copy.querySelector('.login-submit').removeAttribute('disabled'); }
  mark?.(copy);
  return frame('', '', copy);
}
const CERT_SAMPLE = 'AD5A4A-AAAELR-M4SZIO-722TN7-IKLOAP-L2ZX6H';
function certificateShot(opts, text = '') {
  const d = createCertificateDialog(document.body, opts);
  const inputs = [...d.element.querySelectorAll('.certificate-part')];
  const groups = text ? text.split('-') : [];
  inputs.forEach((x, i) => { x.value = groups[i] ?? ''; });
  if (groups.length) inputs.at(-1).dispatchEvent(new Event('input'));
  const copy = d.element.cloneNode(true);
  d.destroy();
  copy.querySelectorAll('.certificate-part').forEach((x, i) => { if (groups[i]) x.setAttribute('value', groups[i]); });
  copy.setAttribute('open', '');
  return frame('sg-scrim', '', copy);
}
function noticeShot(opts) {
  const d = createSecurityNotice(document.body, opts);
  const copy = d.element.cloneNode(true);
  d.destroy();
  copy.setAttribute('open', '');
  return frame('sg-scrim', '', copy);
}
function keyringShot(password = '', opts = {}) {
  const d = createKeyringDialog(document.body, opts);
  const input = d.element.querySelector('.keyring-input');
  if (password) { input.value = password; input.dispatchEvent(new Event('input')); }
  const copy = d.element.cloneNode(true);
  d.destroy();
  if (password) { copy.querySelector('.keyring-input').setAttribute('value', password); copy.querySelector('.dlg-foot .is-primary').removeAttribute('disabled'); }
  copy.setAttribute('open', '');
  return frame('sg-scrim', '', copy);
}
function secureAccessShot({ remember = false, ...opts } = {}) {
  const d = createSecureAccessDialog(document.body, { interfaceText: 'KNX IP Secure Router (192.168.1.20:3671)', ...opts });
  if (remember) { const c = d.element.querySelector('.keyring-cert .form-check'); c.checked = true; c.dispatchEvent(new Event('change')); }
  const checked = !!d.element.querySelector('.keyring-cert .form-check')?.checked;
  const copy = d.element.cloneNode(true);
  d.destroy();
  if (checked) copy.querySelector('.keyring-cert .form-check').setAttribute('checked', '');
  copy.setAttribute('open', '');
  return frame('sg-scrim', '', copy);
}
function backboneKeyShot({ key = '', file = '', remember = false, problem = '', ...opts } = {}) {
  const d = createBackboneKeyDialog(document.body, { cardText: 'Ethernet (192.168.1.50)', ...opts });
  const q = (s) => d.element.querySelector(s);
  if (file) {
    q('.backbone-key-file-name').textContent = file;
    q('.backbone-key-file .msg-btn:nth-of-type(2)').hidden = false;
    q('.backbone-key-file-password').closest('.secure-access-keyring-block').hidden = false;
    q('.backbone-key-input').disabled = true;
    d.element.querySelector('.dlg-foot .is-primary').disabled = false;
  }
  if (key) { const i = q('.backbone-key-input'); i.value = key; i.dispatchEvent(new Event('input')); }
  if (remember) { const c = q('.keyring-cert .form-check'); c.checked = true; c.dispatchEvent(new Event('change')); }
  if (problem) { const n = q('.secure-access-wrong'); n.textContent = problem; n.hidden = false; }
  const copy = d.element.cloneNode(true);
  d.destroy();
  const input = copy.querySelector('.backbone-key-input');
  if (key) input.setAttribute('value', key);
  if (key) copy.querySelector('.dlg-foot .is-primary').removeAttribute('disabled');
  if (file) { input.setAttribute('disabled', ''); copy.querySelector('.dlg-foot .is-primary').removeAttribute('disabled'); }
  if (remember) copy.querySelector('.keyring-cert .form-check').setAttribute('checked', '');
  copy.setAttribute('open', '');
  return frame('sg-scrim', '', copy);
}
const certCamera = { supported: () => true, start: async () => () => {}, detect: async () => [] };
const certNoCamera = { supported: () => false };
const row = (...kids) => el('div', 'sg-row', {}, ...kids);
function pageOf(ctx, items) {
  const body = el('div', 'page-body');
  ctx.appendItems(body, ctx.visible(items));
  return el('article', 'page', {}, body);
}
const node = (ctx, id) => (function find(list) {
  for (const n of list) { if (n.id === id) return n; const f = n.children && find(n.children); if (f) return f; }
  return null;
})(ctx.S.model.dynamic);

const SG_TODOS = [
  { id: '1', description: 'Taster Flur Ost: Wippe 3 auf Szene „Gäste“ umprogrammieren', status: 'Open' },
  { id: '2', description: 'Schaltobjekt Deckenlicht prüfen, reagiert verzögert', status: 'Open' },
  { id: '3', description: 'Beim Abnahmetermin klären, ob die Beschattung der Südfassade nach Sonnenstand oder nur nach Helligkeit gefahren werden soll, und ob die Windwarnung die Raffstores zusätzlich einfahren darf – danach die Logik im Wetter-Modul anpassen', status: 'Open' },
  { id: '4', description: 'Beschriftungsschilder im Verteiler ergänzen', status: 'Open' },
  { id: '5', description: 'Heizungsaktor: Ventil-Kennlinie mit Installateur abstimmen', status: 'Open' },
  { id: '6', description: 'Bewegungsmelder Gäste-WC einlernen', status: 'Accomplished' },
  { id: '7', description: 'Projekt an Elektriker übergeben', status: 'Accomplished' },
];
const SG_REFS = { 1: { label: '1.1.12 Taster Flur Ost', kind: 'device' }, 2: { label: 'Schalten – Licht Decke', kind: 'comObject' }, 3: { label: '4 Beschattung Süd', kind: 'gaRange' }, 6: { label: 'Erdgeschoss › Gäste-WC', kind: 'space' } };
const sgNoop = async () => null;
function todoList(todos = SG_TODOS) {
  const host = el('div', 'sg-todo-host');
  const panel = createTodoPanel(host, { todos, refOf: (x) => SG_REFS[x.id] ?? null, onCreate: sgNoop, onUpdate: sgNoop, onRemove: sgNoop });
  return { host, panel };
}
function sidebar(sections, style = 'height:560px') {
  const aside = el('aside', 'props', { style });
  for (const x of sections) {
    aside.append(html(`<section class="acc-section" data-section="${x.id}"${x.open ? ' data-open' : ''}><header class="props-head acc-head"><button class="acc-toggle" type="button"><span class="mdi mdi-${x.icon}"></span><span class="props-title">${x.title}</span>${x.badge !== undefined ? `<span class="tab-badge">${x.badge}</span>` : ''}</button>${x.plus ? '<span class="head-tools"><button class="tool-btn icon-only" type="button" title="Aufgabe hinzufügen"><span class="mdi mdi-plus"></span></button></span>' : ''}${x.tools ?? ''}${x.close ? '<button class="props-collapse" type="button" title="Ausblenden"><span class="mdi mdi-chevron-right"></span></button>' : ''}</header><div class="acc-body"></div></section>`));
    x.fill?.(aside.lastElementChild.querySelector('.acc-body'));
  }
  const acc = createAccordion(aside);
  return { aside, acc };
}

const describePage = (ctx) => (pg) => ({
  key: pg.id, label: pg.title, icon: pg.icon, kids: pg.children, selected: pg.id === ctx.S.selected.params, kind: pg.kind,
  changed: ctx.ownChanged(pg.node), changedDeep: ctx.isChanged(pg.node), onSelect: () => {},
});
function comTree(ctx) {
  const root = { key: 'root', title: ctx.S.model.name, icon: null, ...ctx.buildComTree(ctx.S.model.dynamic, false) };
  return ctx.treeList([root], (g) => ({
    key: g.key, label: g.title, icon: g.icon, count: allObjs(g).length, kids: g.groups, kind: g.key === 'root' ? 'root' : 'group',
    selected: g.key === 'CH_A', onSelect: () => {},
  }));
}

function multiDemo() {
  const ctx = createDemoCtx();
  const m = ctx.S.model;
  const ROWS = [
    ['NAME', 'T_TEXT_L', 'Bezeichnung', 'Flur', 'Bad'],
    ['NUM', 'T_PCT', 'Helligkeit', '30', '60', { suffix: '%' }],
    ['FLOAT', 'T_FLOAT', 'Korrekturwert', '1.5', '-2'],
    ['TIME', 'T_TIME', 'Dauer', '60', '3725'],
    ['IP', 'T_IP', 'Zieladresse', '192.168.1.20', '10.0.0.7'],
    ['DATE', 'T_DATE', 'Stichtag', '2026-10-18', '2026-12-24'],
    ['SEL', 'T_MODE', 'Betriebsart', '0', '1'],
    ['CHECK', 'T_CHECK', 'Sperre', '1', '0'],
    ['RADIO', 'T_ONOFF', 'Rückfall', '0', '1', {}, 'own'],
    ['COLOR', 'T_COLOR', 'Farbe', '68 152 65', '200 30 30'],
    ['SLIDER', 'T_SLIDER', 'Dimmstufe', '60', '20'],
    ['SAME', 'T_U16', 'Anlaufzeit', '5', '5', { suffix: 's' }, 'own'],
  ];
  const nodes = (n) => [
    { t: 'sep', id: `S_L${n}`, text: 'Allgemein', hint: 'Headline' },
    ...ROWS.map(([k]) => ({ t: 'p', ref: `L${n}_${k}` })),
    { t: 'btn', id: `BT_L${n}`, text: 'Übernehmen', handler: 'apply', online: 'None' },
  ];
  for (const n of [2, 3]) {
    for (const [k, type, text, v2, v3, extra = {}, std] of ROWS) {
      const ref = `L${n}_${k}`;
      const value = n === 2 ? v2 : v3;
      m.params[ref] = { id: ref, pid: `P_${ref}`, name: ref, text, type, access: 'ReadWrite', value, ...extra };
      ctx.S.values[ref] = value;
      ctx.S.defaults[ref] = std === 'own' ? value : v3;
    }
  }
  m.dynamic = [...m.dynamic, { t: 'pb', id: 'PG_LOG', text: 'Logiken', name: 'Logs', children: [
    { t: 'pb', id: 'PG_L2', text: 'Logik 2', name: 'L2', children: nodes(2) },
    { t: 'pb', id: 'PG_L3', text: 'Logik 3', name: 'L3', children: nodes(3) },
  ] }];
  ctx.S.pages = ctx.buildPages(m.dynamic);
  ctx.S.expanded = new Set(['PG_LOG']);
  ctx.S.selected.params = 'PG_L3';
  ctx.S.multi = { ids: ['PG_L2', 'PG_L3'], anchor: 'PG_L2', active: 'PG_L3' };
  ctx.S.split.tab = 'params';
  ctx.S.split.selected.params = 'PG_L3';
  ctx.S.split.multi = ctx.S.multi;
  const lead = multiOf(ctx.S, flatPages(ctx.S.pages));
  return {
    path: [m.name, ...commonPath(ctx.S.pages, lead).map((p) => p.title), '...'].join(' > '),
    tree: () => el('div', 'tree', { role: 'tree' }, ctx.treeList(ctx.S.pages, (pg) => ({
      key: pg.id, label: pg.title, icon: pg.icon, kids: pg.children, selected: lead.some((x) => x.id === pg.id), active: pg.id === ctx.S.selected.params,
      kind: pg.kind, changed: false, changedDeep: false, onSelect: () => {} }))),
    page(host) {
      ctx.splitBody = () => host; ctx.splitShown = () => true; ctx.mainShown = () => false;
      ctx.renderParamsContent(host, 'split');
      return () => ctx.paintHighlights('split');
    },
  };
}

const toolBtn = (icon, text, cls = '') => html(`<button class="tool-btn ${cls}" type="button"><span class="mdi mdi-${icon}"></span><span class="tool-btn-text">${text}</span></button>`);
const SPLIT_TITLES = { h: 'Unten einen zweiten Bereich mit eigenem Reiter zeigen (Kanäle, Kommunikationsobjekte, Parameter, Speicher)',
  v: 'Rechts einen zweiten Bereich mit eigenem Reiter zeigen (Kanäle, Kommunikationsobjekte, Parameter, Speicher)' };
const splitBtn = (props = {}) => createSplitButton({ on: false, dir: 'h', titles: SPLIT_TITLES, ...props });
const dropBtn = (cls = '', disabled = false) => html(`<button class="tool-btn tool-btn-menu ${cls}" type="button" aria-haspopup="menu" aria-expanded="${cls === 'is-open'}"${disabled ? ' disabled' : ''}><span class="mdi mdi-console"></span><span class="tool-btn-text">Konsole öffnen</span><span class="mdi mdi-chevron-down tool-btn-menu-chevron" aria-hidden="true"></span></button>`);
const splitForce = (sb, state) => { force(sb.drop, state); return sb.element; };
const splitOpen = (sb) => { sb.drop.classList.add('is-open'); sb.drop.setAttribute('aria-expanded', 'true'); return sb.element; };
const tabSeq = (() => { let n = 0; return () => `sg-tab-${++n}`; })();
function shellTab(active, icon, title, closable, extra = {}) {
  return createShellTab({ key: tabSeq(), icon, title, active, onClose: closable ? () => {} : undefined, ...extra });
}
function deviceTabs(active = 'params', { inactiveArea = false, hover = null, search = null } = {}) {
  const tabs = [['channels', 'view-column-outline', 'Kanäle', '3'], ['coms', 'swap-horizontal-bold', 'Kommunikationsobjekte', '7'],
    ['params', 'playlist-edit', 'Parameter', null], ['memory', 'memory', 'Speicher', null]];
  const nav = el('nav', 'device-tabs' + (inactiveArea ? ' is-inactive-area' : ''), { role: 'tablist' }, ...tabs.map(([k, icon, title, badge]) => {
    const b = el('button', k === active ? 'active' : '', { role: 'tab', 'data-tab': k }, el('span', `mdi mdi-${icon}`), el('span', '', { text: title }));
    if (badge !== undefined) b.append(el('span', 'tab-badge', { text: badge ?? '' }));
    if (k === hover) force(b, 'hover');
    return b;
  }), el('span', 'spacer'));
  if (search) nav.append(search);
  return nav;
}
const searchSeq = { n: 0 };
function searchBox(history, value) {
  const id = `sg-search-${++searchSeq.n}`;
  const box = el('div', 'search-box', { 'data-history': history }, el('input', '', { id, type: 'text', placeholder: 'Suchen', autocomplete: 'off', spellcheck: 'false' }));
  createSearchBox(box, { value, onChange: () => {} });
  return box;
}
const SEARCH_FIELDS = [
  { key: 'nr', label: 'Nummer des Telegramms', kind: 'num', desc: 'Laufende Nummer in der Aufzeichnung' },
  { key: 'zeit', aliases: ['time'], label: 'Zeitstempel', kind: 'text', desc: 'Zeitpunkt des Telegramms als angezeigter Text' },
  { key: 'pa', aliases: ['quelle'], label: 'Absender', kind: 'pa', desc: 'Absender und Ziel bei Einzeladressierung' },
  { key: 'ga', aliases: ['ziel'], label: 'Gruppenadresse', kind: 'ga', desc: 'Zieladresse von Gruppentelegrammen' },
  { key: 'name', label: 'Name der Gruppenadresse', kind: 'text', desc: 'Name der Gruppenadresse aus dem Projekt' },
  { key: 'dpt', label: 'Datenpunkttyp', kind: 'text', desc: 'Datenpunkttyp der Gruppenadresse' },
  { key: 'wert', aliases: ['value'], label: 'Wert', kind: 'text', desc: 'Dekodierter Wert des Telegramms' },
];
function helpBox(value, extra = {}) {
  const id = `sg-search-${++searchSeq.n}`;
  const box = el('div', 'search-box', { 'data-history': 'help' }, el('input', '', { id, type: 'text', placeholder: 'Suchen', autocomplete: 'off', spellcheck: 'false' }));
  createSearchBox(box, { value, fields: SEARCH_FIELDS, gaStyle: 'ThreeLevel', ...extra });
  return box;
}

export function readTokens() {
  const out = [];
  const visit = (sheet) => {
    let rules;
    try { rules = sheet.cssRules; } catch { return; }
    for (const r of rules) {
      if (r.styleSheet) visit(r.styleSheet);
      else if (r.selectorText === ':root') {
        for (let i = 0; i < r.style.length; i++) {
          const name = r.style[i];
          if (name.startsWith('--')) out.push({ name, value: r.style.getPropertyValue(name).trim() });
        }
      }
    }
  };
  for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) visit(s);
  return out;
}
const tokenGroup = (name) => (name.startsWith('--color-') ? 'tokens-farben' : /^--(font-|line-height)/.test(name) ? 'tokens-schrift' : 'tokens-masse');

function tokenTable(group) {
  const list = readTokens().filter((t) => tokenGroup(t.name) === group);
  const box = el('div', `sg-tokens sg-tokens--${group}`);
  for (const t of list) {
    let swatch;
    if (group === 'tokens-farben') swatch = el('span', 'sg-swatch', { style: `background:var(${t.name})` });
    else if (group === 'tokens-schrift') {
      const prop = t.name.startsWith('--font-size') ? 'font-size' : t.name.startsWith('--font-weight') ? 'font-weight' : t.name.startsWith('--font-family') ? 'font-family' : 'line-height';
      swatch = el('span', 'sg-font', { style: `${prop}:var(${t.name})`, text: prop === 'line-height' ? 'Zeile 1\nZeile 2' : 'Schriftprobe Äg 123' });
    } else swatch = el('span', 'sg-bar-track', {}, el('span', 'sg-bar', { style: `width:var(${t.name})` }));
    box.append(el('div', 'sg-token', { 'data-token': t.name },
      el('code', 'sg-token-name', { text: t.name }), swatch, el('span', 'sg-token-value', { text: t.value })));
  }
  return box;
}

const sgSpace = (id, type, name, extra = {}) => ({ id, type, name, number: '', description: '', usage: '', spaces: [], ...extra });
const SG_SPACES = [
  sgSpace('haus', 'building', 'Haus', { description: 'Einfamilienhaus', spaces: [
    sgSpace('eg', 'floor', 'Erdgeschoss', { number: '0', spaces: [
      sgSpace('wohnen', 'room', 'Wohnzimmer', { usage: 'livingroom', number: '0.01', description: 'mit Terrassentür' }),
      sgSpace('kueche', 'room', 'Küche', { usage: 'kitchen', number: '0.02', description: 'Kochinsel' }),
      sgSpace('flur', 'corridor', 'Flur', { usage: 'corridor', number: '0.03' }),
      sgSpace('technik', 'room', 'Haustechnik', { usage: 'technical', number: '0.04', spaces: [sgSpace('vt', 'cabinet', 'Verteiler EG', { number: 'UV1' })] }),
      sgSpace('garage', 'room', 'Garage', { usage: 'garage', number: '0.05' }),
    ] }),
    sgSpace('og', 'floor', 'Obergeschoss', { number: '1', spaces: [
      sgSpace('schlaf', 'room', 'Schlafzimmer', { usage: 'bedroom', number: '1.01' }),
      sgSpace('kinder', 'room', 'Kinderzimmer', { usage: 'nursery', number: '1.02' }),
      sgSpace('bad', 'room', 'Bad', { usage: 'bathroom', number: '1.03' }),
    ] }),
    sgSpace('garten', 'room', 'Garten', { usage: 'garden' }),
  ] }),
];
const SG_DEVICES = [
  { id: 'd1', name: 'Präsenzmelder Bad', address: '1.1.7', space: null },
  { id: 'd2', name: 'Schaltaktor 8fach', address: '1.1.2', space: 'vt' },
];
function buildingsDemo(sel) {
  const B = createProjectBuildings({
    hashOf: () => '#', deviceLabel: (x) => `${x.address} ${x.name}`,
    deviceNode: (x) => ({ key: `dev:${x.id}`, label: `${x.address} ${x.name}`, ...DEVICE_ICON_PROPS, drag: x.id }),
  });
  return { B, d: { id: 'p', project: { name: 'Eigenheim', buildings: { spaces: SG_SPACES }, devices: SG_DEVICES }, sel } };
}
function menuImage(tree, hostEl, key, frameEl, at, hoverIdx) {
  hostEl.querySelector(`[data-key="${key}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
  const m = document.querySelector('body > .topology-menu');
  if (!m) return;
  const copy = m.cloneNode(true);
  tree.closeMenu();
  copy.style.left = `${at[0]}px`;
  copy.style.top = `${at[1]}px`;
  if (hoverIdx != null) force(copy.querySelectorAll('.topology-menu-item')[hoverIdx], 'hover');
  frameEl.append(copy);
}

function writeValueShot(opts, pressed) {
  const d = openWriteValueDialog(document.body, { label: '1/0/2 Licht Flur schalten', choices: [{ id: 'DPST-9-1', label: '9.001 Temperatur (°C)' }, { id: 'DPST-3-7', label: '3.007 Dimmen' }], values: () => null, convert: () => ({ error: 'x' }), ...opts });
  const copy = d.element.cloneNode(true);
  d.destroy();
  copy.setAttribute('open', '');
  copy.style.position = 'static';
  copy.style.margin = '0';
  if (pressed != null) copy.querySelectorAll('.write-value-key')[pressed]?.classList.add('is-pressed');
  return frame('sg-scrim', 'width:592px', copy);
}

const KO_DEMO_COLUMNS = [{ key: 'nr', title: 'Nummer', cls: 'nr' }, { key: 'name', title: 'Name' }, { key: 'k', title: 'K', cls: 'flag' }, { key: 'l', title: 'L', cls: 'flag' }, { key: 'dpt', title: 'Datentyp' }];
const koDemoRow = (r) => ({
  tr: el('tr', [r.selected && 'selected', r.cls].filter(Boolean).join(' '), r.hover ? { 'data-force': 'hover' } : {}),
  cells: { nr: el('span', '', {}, el('span', 'mdi mdi-swap-horizontal'), r.nr), name: r.name, k: r.k ?? '', l: r.l ?? '', dpt: r.dpt },
  changed: new Set(r.changed ?? []),
});

export const SECTIONS = [
  { name: 'tokens-farben', group: 'Grundlagen', title: 'Farben', css: 'src/shared/design/tokens.css', api: '--color-…',
    intro: 'Alle Farb-Tokens aus src/shared/design/tokens.css (aus dem geladenen CSS gelesen). Komponenten verwenden nur diese Variablen.',
    build: (body) => body.append(tokenTable('tokens-farben')) },
  { name: 'tokens-schrift', group: 'Grundlagen', title: 'Schrift', css: 'src/shared/design/tokens.css', api: '--font-…, --line-height',
    intro: 'Segoe UI, Grundschrift 12/16 px, Überschriften 14 px Semibold; einfarbige Emoji über „Segoe UI Symbol“.',
    build: (body) => body.append(tokenTable('tokens-schrift')) },
  { name: 'tokens-masse', group: 'Grundlagen', title: 'Maße', css: 'src/shared/design/tokens.css', api: '--size-…, --space-…',
    intro: 'Maße (ganze Pixel). Der Balken zeigt die Länge; berechnete Werte (calc) wie im CSS.',
    build: (body) => body.append(tokenTable('tokens-masse')) },

  { name: 'fonts', group: 'Grundlagen', title: 'Schriftdateien', css: 'src/shared/design/components/fonts.css', api: 'font-family: Selawik',
    intro: 'Selawik (Microsoft, SIL OFL 1.1) ersetzt Segoe UI, wo diese fehlt (Linux, Docker, Mac); Gewichte 300, 400, 600, 700, lokal ausgeliefert. Wo Segoe UI installiert ist, gewinnt sie (--font-family).',
    build(body) {
      const line = (w, text) => el('div', '', { text, style: `font-family:Selawik;font-weight:${w};font-size:var(--font-size-l);line-height:24px` });
      body.append(row(
        sample('Selawik in vier Gewichten (Light 300 · Regular 400 · Semibold 600 · Bold 700)', frame('sg-pad', 'width:470px',
          line(300, 'Parameter der Applikation – Light'), line(400, 'Parameter der Applikation – Regular'),
          line(600, 'Parameter der Applikation – Semibold'), line(700, 'Parameter der Applikation – Bold')))));
    } },

  { name: 'base', group: 'Grundlagen', title: 'Grundlage', css: 'src/shared/design/components/base.css', api: '–',
    intro: 'Box-Modell, Schrift und Textfarbe der Seite, Fensterrahmen 1 px OpenKNX-Grün, [hidden] verbirgt immer, Emoji einfarbig.',
    build(body) {
      body.append(row(
        sample('Grundschrift 12/16 px, --color-text', frame('sg-pad', '', el('div', '', { text: 'Parameter der Applikation – Grundschrift Segoe UI 12 px' }))),
        sample('Emoji einfarbig (font-variant-emoji: text)', frame('sg-pad', '', el('div', '', { text: 'Kanal C ⛔ suspendiert · ⚠ Hinweis · ✔ fertig' }))),
        sample('Fensterrahmen (body)', frame('sg-pad sg-window', '', el('div', '', { text: '1 px --color-openknx-green' }))),
      ));
    } },

  { name: 'shell', group: 'Rahmen', title: 'Shell und Titelleiste', css: 'src/shared/design/components/shell.css', api: 'shell-tab.js: createShellTab({ key, icon, title, tip, active, cls, onClick, onClose, drag, onMenu, suffix, tooltip, state }) → Reiter · setShellTabState(node, { icon, state, tip }) · renderShellTabs(scroller, list, fixedRight, { fixedLeft }) (alle Werkzeuge) · shell.js: renderTabs · tab-scroller.js: createTabScroller(host) → { strip, prev, next, render(tabs, fixedRight, { fixedLeft }), scroll(dir), reveal(), update(), destroy() } · boot.js: Name neben dem Bild-Logo',
    intro: 'Titelleiste 44 px OpenKNX-Grün; links das grüne Zeichen des Werkzeugs im weißen Kasten (24 px, 2 px Rundung, kein heller Block dahinter; jedes Werkzeug hat ein eigenes Zeichen, hier gezeigt das des Editors, das Fenster mit Baumspalte) mit dem Namen der App, erstes Wort halbfett, Rest dünn („OpenKNX Viewer“, „OpenKNX Editor“). Erster Reiter: Viewer „Start“, Editor „Projekte“ (Projektübersicht). Fenster-Reiter so breit wie ihr Text (höchstens 196 px; längere Namen werden in der Mitte gekürzt, das letzte Wort bleibt: „Sensormodul … Namen“) ab 4 px unter der Oberkante, aktiv #f5f5f5; „Einstellungen“ rechtsbündig. Drei Gruppen: feste Reiter links · Rollbereich (nur die schließbaren Reiter) · feste Reiter rechts. Zu viele Reiter: die variablen behalten ihre Breite, der Rollbereich rollt waagerecht (‹ › wie ETS6, Mausrad), die festen Reiter rollen nie mit; bei Platzmangel zeigen erst die rechten, dann die linken festen Reiter nur ihr Symbol, erst danach wird geblättert.',
    build(body) {
      const imgs = [];
      const scrollers = [];
      const titleBar = (name, tabs, fixed, fixedLeft = []) => {
        const [first, ...rest] = name.split(' ');
        const img = document.getElementById('sg-logo-img').content.firstElementChild.cloneNode(true);
        imgs.push(img);
        const bar = html('<header class="shell-title"><div class="shell-logo shell-logo--img"><span class="shell-logo-text"><strong></strong></span></div><nav class="shell-tabs" role="tablist"></nav></header>');
        const box = el('span', 'shell-logo-box');
        box.append(img);
        bar.querySelector('.shell-logo').prepend(box);
        bar.querySelector('.shell-logo-text strong').append(el('span', 'shell-logo-line1', { text: first }), ' ', el('span', 'shell-logo-line2', { text: rest.join(' ') }));
        const list = [...tabs];
        const sc = createTabScroller(bar.querySelector('.shell-tabs'), { onMove: (from, to, before) => {
          const i = list.findIndex((n) => n.dataset.dragId === from.id);
          if (i < 0 || from.id === to.id) return;
          const [n] = list.splice(i, 1);
          const j = list.findIndex((x) => x.dataset.dragId === to.id);
          list.splice(j < 0 ? list.length : j + (before ? 0 : 1), 0, n);
          renderShellTabs(sc, list, fixed, { fixedLeft });
        } });
        scrollers.push(sc);
        renderShellTabs(sc, list, fixed, { fixedLeft });
        return { bar, sc };
      };
      const cls = (node, c) => { node.classList.add(c); return node; };
      const settingsTab = (active = false) => cls(shellTab(active, 'cog-outline', 'Einstellungen', false), 'is-settings');
      const catalogTab = (cl = '') => cls(shellTab(false, 'book-open-page-variant-outline', 'Katalog', false), cl || 'is-catalog');
      const viewer = titleBar('OpenKNX Viewer', [
        shellTab(true, 'network-outline', 'Musterseite – Kanal A', true),
        force(shellTab(false, 'network-outline', 'Sensormodul mit sehr langem Namen', true), 'hover')], [settingsTab()],
      [cls(shellTab(false, 'home-outline', 'Start', false), 'is-home'), shellTab(false, 'book-open-page-variant-outline', 'Katalog', false)]).bar;
      const editor = titleBar('OpenKNX Editor', [
        shellTab(false, 'home-city-outline', 'Eigenheim', true)], [catalogTab(), force(settingsTab(), 'hover')],
      [cls(shellTab(true, 'home-outline', 'Projekte', false), 'is-home')]).bar;
      const overflowBar = (activeIdx, hoverPrev) => {
        const tabs = ['Eigenheim', 'Bürogebäude', 'Werkstatt', 'Ferienhaus', 'Garage', 'Lagerhalle', 'Kellerbar'].map((n, i) => shellTab(i === activeIdx, 'home-city-outline', n, true));
        const { bar, sc } = titleBar('OpenKNX Editor', tabs, [catalogTab(), settingsTab()], [cls(shellTab(false, 'home-outline', 'Projekte', false), 'is-home')]);
        if (hoverPrev) force(sc.prev, 'hover');
        return bar;
      };
      const atStart = overflowBar(-1, false);
      const atEnd = overflowBar(6, true);
      const stageBar = () => titleBar('OpenKNX Editor', [shellTab(true, 'home-city-outline', 'Eigenheim', true), shellTab(false, 'home-city-outline', 'Werkstatt', true)],
        [catalogTab(), settingsTab()], [cls(shellTab(false, 'home-outline', 'Projekte', false), 'is-home')]).bar;
      const stateBar = titleBar('OpenKNX Gerätemanager', [shellTab(true, 'console', 'Konsole 1.1.20', true), shellTab(false, 'file-tree-outline', 'Dateien 1.1.21', true, { state: 'busy' }),
        shellTab(false, 'file-tree-outline', 'Dateien 1.1.22', true, { state: 'error' }), shellTab(false, 'console', 'Konsole (fest)', true, { drag: null })],
      [settingsTab()], [cls(shellTab(false, 'network-outline', 'Geräte', false), 'is-home'), shellTab(false, 'package-variant-closed', 'Katalog', false)]).bar;
      body.append(
        sample('Viewer: Logo „OpenKNX Viewer“ · „Start“ · Katalog · aktiver Reiter · zu langer Name mit „…“ (höchstens 196 px) unter der Maus (Schließen-Kreuz sichtbar) · „Einstellungen“ rechts', frame('sg-wide', '', viewer)),
        sample('Editor: Logo „OpenKNX Editor“ · „Projekte“ (Projektübersicht, aktiv) · Katalog · Projekt · „Einstellungen“ unter der Maus', frame('sg-wide', '', editor)),
        sample('Zu viele Reiter (Fenster 900 px): Reiter behalten ihre Breite, Rollbereich abgeschnitten · 20 px · ‹ › je 32 × 30 am rechten Ende des Rollbereichs, links neben den festen rechten Reitern (Symbol) · feste Reiter links bleiben stehen; am Anfang ‹ gesperrt', frame('sg-fixed', 'width:900px', atStart)),
        sample('Reiter mit Ladezustand: Symbol dreht sich (busy), Warnsymbol (error) · schließbare Reiter lassen sich ziehen, außer mit drag: null', frame('sg-wide', '', stateBar)),
        sample('Zu viele Reiter, letzter Reiter aktiv (ganz in Sicht gerollt): › gesperrt, ‹ unter der Maus', frame('sg-fixed', 'width:900px', atEnd)),
        sample('Platzmangel in Stufen (Breite 800 / 700 / 600 px): erst zeigen die rechten festen Reiter nur ihr Symbol, dann auch die linken, erst dann blättert der Rollbereich (‹ › links neben den festen rechten Reitern); die festen Reiter rollen nie mit', frame('sg-fixed', 'width:800px', stageBar()), frame('sg-fixed', 'width:700px', stageBar()), frame('sg-fixed', 'width:600px', stageBar())),
        row(
          sample('Ablegefläche beim Ziehen (drop-overlay)', frame('sg-fixed', 'width:470px;height:130px', html('<div class="drop-overlay"><span class="mdi mdi-tray-arrow-down"></span> knxprod-Dateien zum Import ablegen</div>'))),
          sample('Hinweis nach „Alle Daten löschen“ (wiped)', frame('sg-clip', 'width:470px;height:250px', el('div', 'wiped', {},
            el('h1', '', { text: 'Alle Daten gelöscht' }),
            el('p', '', { text: 'Es sind keine Daten von „OpenKNX Viewer“ mehr in diesem Browser gespeichert. Du kannst dieses Fenster schließen.' }),
            el('button', 'tool-btn', { type: 'button' }, el('span', '', { text: 'Neu starten' })))))));
      adoptCss(`
        .sg-ld { position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; overflow: hidden;
          background: var(--color-openknx-green); color: var(--color-text-inverse); font-family: var(--font-family); font-size: var(--font-size); }
        .sg-ld .ld-logo { width: 84px; height: 84px; background: var(--color-text-inverse); border-radius: 10px; display: flex; align-items: center; justify-content: center; margin-bottom: 16px; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
        .sg-ld .ld-logo img { width: 64px; height: 64px; }
        .sg-ld .ld-name { font-size: 22px; margin-bottom: 26px; }
        .sg-ld .ld-bar { width: 320px; max-width: 80%; height: 6px; border-radius: 3px; background: rgba(255,255,255,.3); overflow: hidden; }
        .sg-ld .ld-fill { height: 100%; width: 0; background: var(--color-text-inverse); border-radius: 3px; }
        .sg-ld .ld-step { margin-top: 10px; color: rgba(255,255,255,.88); min-height: 16px; text-align: center; }
        .sg-ld .ld-pct { font-variant-numeric: tabular-nums; }
        .sg-ld .ld-err { display: none; margin-top: 14px; text-align: center; max-width: 80%; }
        .sg-ld .ld-err svg { width: 20px; height: 20px; vertical-align: -4px; margin-right: 6px; fill: currentColor; }
        .sg-ld .ld-detail { margin-top: 4px; opacity: .8; }
        .sg-ld .ld-err button { display: inline-flex; align-items: center; margin-top: 10px; font: inherit; font-weight: 600; padding: 5px 16px; border: 0; border-radius: var(--radius-calendar); background: var(--color-text-inverse); color: var(--color-openknx-green-dark); cursor: pointer; }
        .sg-ld .ld-err button svg { width: 14px; height: 14px; margin: 0 5px 0 0; vertical-align: 0; flex: none; fill: currentColor; }
        .sg-ld .ld-err button:hover { background: #e8f3e7; color: #2e6a2c; }
        .sg-ld .ld-err button:active { background: #d4e8d2; color: #2e6a2c; }
        .sg-ld .ld-err button:focus-visible { outline: 2px solid var(--color-text-inverse); outline-offset: 3px; }
        .sg-ld.is-error .ld-err { display: block; }
        .sg-ld.is-error .ld-step { display: none; }
        .sg-ld.is-error .ld-fill { background: #ffd2cc; }`);
      const splash = (error) => {
        const pct = error ? 75 : 55;
        const box = html(`<div class="sg-ld${error ? ' is-error' : ''}"><div class="ld-logo"></div><div class="ld-name"><strong>OpenKNX</strong> Editor</div>
          <div class="ld-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div class="ld-fill"></div></div>
          <div class="ld-step">Katalog … <span class="ld-pct">${pct} %</span></div>
          <div class="ld-err" role="alert"><div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 13h-2V7h2m0 10h-2v-2h2M12 2A10 10 0 0 0 2 12a10 10 0 0 0 10 10 10 10 0 0 0 10-10A10 10 0 0 0 12 2z"/></svg><span class="ld-msg">Server nicht erreichbar – der Start ist gescheitert.</span></div><div class="ld-detail"></div><button type="button" class="ld-retry"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4a8 8 0 0 0-8 8 8 8 0 0 0 8 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18a6 6 0 0 1-6-6 6 6 0 0 1 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg><span class="ld-retry-text">Erneut versuchen</span></button></div></div>`);
        box.querySelector('.ld-fill').style.width = `${pct}%`;
        const img = document.getElementById('sg-logo-mono').content.firstElementChild.cloneNode(true);
        img.removeAttribute('class');
        imgs.push(img);
        box.querySelector('.ld-logo').append(img);
        return box;
      };
      body.append(row(
        sample('Ladebild beim Start, läuft (Etappe „Katalog“, 55 %): grüner Grund, weißes Logo-Feld 84 px, Name 22 px, Balken 320 × 6, Schritt mit Prozentzahl', frame('sg-clip', 'width:480px;height:300px', splash(false))),
        sample('Ladebild, Fehler (.is-error): Balken hell gefärbt, Schrittzeile ausgeblendet, Meldung mit Symbol, „Erneut versuchen“', frame('sg-clip', 'width:480px;height:300px', splash(true)))));
      return async () => {
        await Promise.all(imgs.map((img) => img.decode().catch(() => {})));
        for (const sc of scrollers) { sc.update(); sc.reveal(); }
      };
    } },

  { name: 'toolbar', group: 'Rahmen', title: 'Werkzeugleiste und Statuszeile', css: 'src/shared/design/components/toolbar.css', api: 'shell.js: setStatus(msg, err) · split-button.js: createSplitButton(props) → { element, button, drop, update, destroy }',
    intro: 'Leiste 40 px + 1 px Linie #cccccc auf #f5f5f5: ganz vorn Zurück/Vor (24 × 32 px), Kontext, Trenner, Auswahlfelder, Schalter (.tool-btn, buttons.css), rechts die Statuszeile. „Geteilte Ansicht“ ist ein Teilungsknopf mit ▾ (Aus / Horizontal / Vertikal, split-button.js).',
    build(body) {
      const navTools = (back, fwd) => el('span', 'nav-tools', {},
        el('button', 'nav-btn', { type: 'button', title: 'Zurück', disabled: !back }, el('span', 'mdi mdi-arrow-left')),
        el('button', 'nav-btn', { type: 'button', title: 'Vor', disabled: !fwd }, el('span', 'mdi mdi-arrow-right')));
      const bar = (context, status, error) => {
        const t = el('div', 'shell-toolbar', {}, navTools(true, false), el('span', 'toolbar-context', { text: context }), el('span', 'tool-sep'));
        const tools = el('span', 'device-tools', {},
          uiSelect('tool-select', { title: 'Sprache' }, [{ value: 'de-DE', label: 'Deutsch' }]),
          uiSelect('tool-select', { title: 'Applikation' }, [{ value: 'app', label: 'Musterseite (1 · 1.0)' }]),
          toolBtn('help-circle', 'Kontexthilfe', 'is-pressed'), toolBtn('marker', 'Änderungen hervorheben'),
          splitBtn().element, toolBtn('restore', 'Standardwerte'));
        if (context !== 'Katalog') t.append(tools);
        t.append(el('span', 'spacer'), el('span', 'status' + (error ? ' error' : ''), { text: status }));
        return t;
      };
      const navBoth = navTools(true, true);
      const navHover = navTools(true, true);
      force(navHover.querySelector('.nav-btn'), 'hover');
      body.append(
        sample('Zurück/Vor (global, ganz vorn auf jeder Seite, Navigationshistorie über alle Seiten, höchstens 50 Schritte): Anfang des Verlaufs (Zurück gesperrt) · Mitte (beide aktiv) · Zurück unter der Maus · Ende (Vor gesperrt)', frame('sg-wide', '',
          el('div', 'shell-toolbar', {}, navTools(false, true), el('span', 'toolbar-context', { text: 'Anfang' })),
          el('div', 'shell-toolbar', {}, navBoth, el('span', 'toolbar-context', { text: 'Mitte' })),
          el('div', 'shell-toolbar', {}, navHover, el('span', 'toolbar-context', { text: 'Zurück unter der Maus' })),
          el('div', 'shell-toolbar', {}, navTools(true, false), el('span', 'toolbar-context', { text: 'Ende' })))),
        sample('Geräteansicht: Kontext, Sprache/Applikation, Schalter (Kontexthilfe gedrückt, „Geteilte Ansicht“ mit ▾ aus), Statuszeile', frame('sg-wide', '', bar('Musterseite – Kanal A', 'Gespeichert.'))),
        sample('Katalog-Gerät: „Katalog“ | Gerätename (.toolbar-path) | Sprache, Applikation – der zweite Trenner (#device-tools-sep) hält 8 px Abstand beidseits (START-18) wie der feste Trenner nach dem Kontext', frame('sg-wide', '',
          el('div', 'shell-toolbar', {}, el('span', 'toolbar-context', { text: 'Katalog' }), el('span', 'tool-sep'),
            el('span', 'toolbar-context toolbar-path', { text: 'Musterseite Aktor 4fach' }),
            el('span', 'device-tools', {}, el('span', 'tool-sep', { id: 'device-tools-sep' }),
              uiSelect('tool-select', { title: 'Sprache' }, [{ value: 'de-DE', label: 'Deutsch' }]),
              uiSelect('tool-select', { title: 'Applikation' }, [{ value: 'app', label: 'Musterseite (1 · 1.0)' }])),
            el('span', 'spacer')))),
        sample('Katalog mit Fehlermeldung in der Statuszeile (status.error)', frame('sg-wide', '', bar('Katalog', 'Import fehlgeschlagen: Server nicht erreichbar.', true))),
        sample('Server-Symbol (nur Editor, ganz rechts): Ruhe (ausgegraut) · Lesen (is-read, nur der Pfeil ↓ in Akzentfarbe blinkt, Symbol bleibt grau) · Schreiben (is-write, Pfeil ↑) · nicht erreichbar (is-off, mdi-server-off, rot)', frame('sg-wide', '',
          ...[['', 'Server: keine Anfrage'], ['is-read', 'Server: Daten werden gelesen …'], ['is-write', 'Server: wird gespeichert …'], ['is-off', 'Server nicht erreichbar.']].map(([cls, tip]) =>
            el('div', 'shell-toolbar', {}, el('span', 'toolbar-context', { text: tip }), el('span', 'spacer'),
              el('span', 'server-status' + (cls ? ' ' + cls : ''), { role: 'img', title: tip, 'aria-label': tip },
                el('span', 'mdi mdi-server', { 'aria-hidden': 'true' }), el('span', 'mdi dir down mdi-arrow-down-bold', { 'aria-hidden': 'true' }),
                el('span', 'mdi dir up mdi-arrow-up-bold', { 'aria-hidden': 'true' })))))),
        sample('Verbindungsauswahl (nur Editor, rechts neben dem Trenner): verbunden (st-on, lan-connect grün) · in Benutzung (st-busy, lan-pending in Akzentfarbe) · nicht verbunden (st-idle, lan-connect grau) · gestört (st-err, lan-disconnect rot) · keine Verbindung (is-none, grau-kursiv)', frame('sg-wide', '',
          ...[['st-on', 'lan-connect', 'OpenKNX: IP-Router (Dev)', 'verbunden'], ['st-busy', 'lan-pending', 'OpenKNX: IP-Router (Dev)', 'verbunden – in Benutzung'], ['st-idle', 'lan-connect', 'OpenKNX: IP-Router (Dev)', 'nicht verbunden'],
            ['st-err', 'lan-disconnect', 'OpenKNX: IP-Router (Dev)', 'gestört'], ['is-none', 'lan-disconnect', 'Keine Verbindung', '']].map(([cls, ic, name, st]) =>
            el('div', 'shell-toolbar', {}, el('span', 'toolbar-context', { text: st || 'keine Verbindung' }), el('span', 'spacer'),
              el('span', 'connection-tools', {}, el('span', 'tool-sep', { 'aria-hidden': 'true' }),
                el('div', 'ui-sel tool-select conn-sel ' + cls, { role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
                  title: st ? 'Aktiv genutzte Verbindung (KNXnet/IP): ' + name + ' – ' + st : 'Noch keine KNXnet/IP-Verbindung gefunden – die Suche läuft weiter.' },
                  el('span', 'ui-sel-body', {}, el('span', 'mdi conn-ic mdi-' + ic, { 'aria-hidden': 'true' }), el('span', 'ui-sel-text', { text: name })))))))),
        sample('Verbindungsauswahl: gewählte nicht erreichbar (st-err, Name ohne Zusatz, „nicht erreichbar“ im Tooltip, Totzeit) · gesichert (Plakette has-secure-badge auf dem Symbol, 12 px, freigestellt) – auch im Klappmenü', frame('sg-wide', '',
          ...[['st-err is-unreachable', 'lan-disconnect', 'Enertex KNX IP Secure Router', 'Gewählte Verbindung (KNXnet/IP): Enertex KNX IP Secure Router – zurzeit nicht erreichbar.', true],
            ['st-on', 'lan-connect', 'Enertex KNX IP Secure Router', 'Aktiv genutzte Verbindung (KNXnet/IP): Enertex KNX IP Secure Router – verbunden – Gesicherter Tunnel (KNX IP Secure)', true],
            ['st-on', 'cloud-outline', 'Fernzugang', 'Gerät über die KNX Cloud – verbunden', true], ['st-err', 'cloud-off-outline', 'Fernzugang', 'Gerät über die KNX Cloud – gestört', true]].map(([cls, ic, name, tip, sec]) =>
            el('div', 'shell-toolbar', {}, el('span', 'spacer'),
              el('span', 'connection-tools', {}, el('span', 'tool-sep', { 'aria-hidden': 'true' }),
                el('div', 'ui-sel tool-select conn-sel ' + cls, { role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: tip },
                  el('span', 'ui-sel-body', {}, el('span', 'mdi conn-ic mdi-' + ic + (sec ? ' has-secure-badge' : ''), { 'aria-hidden': 'true' }), el('span', 'ui-sel-text', { text: name })))))),
          el('div', 'tool-menu tool-menu-split connection-menu', { role: 'menu', style: 'position:static;display:block;width:340px' },
            ...[['radar', 'Enertex KNX IP Secure Router (10.13.4.24:3671 Udp) (Tunnel)', 'Gesicherter Tunnel (KNX IP Secure)'], ['radar', 'MDT KNX IP Interface (10.13.4.101:3671 Udp) (Tunnel)', ''],
              ['cloud-outline', 'Fernzugang (1.1.250) (Tunnel, Cloud)', 'Gesicherter Tunnel (KNX IP Secure)'], ['radar', 'vEthernet (KNX) (224.0.23.12) (Routing)', 'Gesichertes Routing (Backbone verschlüsselt)']].map(([ic, text, tip]) =>
              el('div', 'tool-menu-item', { role: 'menuitem', ...(tip && { title: tip }) }, el('span', 'tool-menu-icon mdi mdi-' + ic + (tip ? ' has-secure-badge' : '')), el('span', '', { text })))))),
        sample('Werkzeuge des Speichers in der Werkzeugleiste (#mem-tools.param-tools: Umschaltknöpfe „Nur geschriebene“ gedrückt, „Markiere Änderung“, Export, Import …)', frame('sg-pad', '',
          el('div', 'device-titlebar', {}, el('span', 'device-title', { text: 'Speicher' }),
            el('span', 'param-tools', {},
              el('button', 'tool-btn is-pressed', { type: 'button', 'aria-pressed': 'true', title: 'Nur die Parameter zeigen, die die Applikation in den Speicher schreibt' }, el('span', 'mdi mdi-pencil'), el('span', '', { text: 'Nur geschriebene' })),
              el('button', 'tool-btn', { type: 'button', 'aria-pressed': 'false' }, el('span', 'mdi mdi-file-compare'), el('span', '', { text: 'Markiere Änderung' })),
              el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-file-export-outline'), el('span', '', { text: 'Export' })),
              el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-file-import-outline'), el('span', '', { text: 'Import …' })))))));
      const fitBtn = (icon, text, prio, title = '') => { const b = toolBtn(icon, text); b.dataset.fitPrio = String(prio); if (title) b.title = title; return b; };
      const fitBar = (width) => {
        const bar = el('div', 'cat-toolbar', {}, fitBtn('plus', 'Neues Projekt', 3, 'Ein neues Projekt anlegen'), fitBtn('tray-arrow-down', 'Importieren', 2), fitBtn('tray-arrow-up', 'Exportieren', 1),
          fitBtn('share-variant-outline', 'Projekt teilen', 0, 'Projekt für den Support teilen'), el('span', 'spacer'), html('<div class="search-box"><input type="text" placeholder="Suchen" aria-label="Suchen"></div>'));
        createSearchBox(bar.querySelector('.search-box'), { history: false });
        createToolbarFit(bar);
        return frame('sg-fit', `width:${width}px`, el('div', 'cat-top', {}, bar));
      };
      const devicesBar = (width) => {
        const tools = el('span', 'device-tools', {}, fitBtn('usb-port', 'Remote-USB verbinden', 0, 'Im Browser eine lokale USB-Schnittstelle über Web Serial freigeben'),
          fitBtn('plus-box-outline', 'Manuelles Gerät anlegen', 1, 'Ein Gerät von Hand anlegen; es steht danach in der manuellen Liste'), el('span', 'tool-sep'),
          fitBtn('access-point-network', 'Alle PAs pingen', 0, 'Alle Geräte des Reiters über ihre Physikalische Adresse (KNX) anpingen'), fitBtn('ip-network-outline', 'Alle IPs pingen', 0, 'Alle Geräte des Reiters über ihre IP-Adresse anpingen'));
        const grow = el('span', 'view-tools-host', { style: 'flex:1 1 auto;min-width:0' });
        const t = el('div', 'shell-toolbar', { style: 'overflow:hidden' }, navTools(true, false), grow, tools,
          el('span', 'connection-tools', { style: 'flex:0 0 auto' }, el('span', 'tool-sep', { 'aria-hidden': 'true' }),
            el('div', 'ui-sel tool-select conn-sel st-on', { role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: 'Aktiv genutzte Verbindung (KNXnet/IP)' },
              el('span', 'ui-sel-body', {}, el('span', 'mdi conn-ic mdi-lan-connect', { 'aria-hidden': 'true' }), el('span', 'ui-sel-text', { text: 'OpenKNX: IP-Router (Dev)' })))));
        tools.style.cssText = 'min-width:0;overflow:hidden';
        createToolbarFit(tools, { grow });
        return frame('sg-wide sg-fit-devices', `width:${width}px`, t);
      };
      const monFit = (width, { wrap = false, expand = false } = {}) => {
        const exp = fitBtn('file-export-outline', 'Export', 0, 'Telegramme exportieren');
        exp.append(el('span', 'mdi mdi-chevron-down', { 'aria-hidden': 'true' }));
        const box = el('div', 'search-box', {}, el('input', '', { type: 'text', placeholder: 'Suchen', 'aria-label': 'Suchen', autocomplete: 'off', spellcheck: 'false' }));
        createSearchBox(box, { history: false });
        const conn = el('span', 'diag-conn-host', { 'data-fit-conn': '' },
          el('div', 'ui-sel tool-select conn-sel monitor-conn-sel st-on', { role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Schnittstelle', title: 'Aktiv genutzte Verbindung (KNXnet/IP): OpenKNX: IP-Router (Dev) – verbunden' },
            el('span', 'ui-sel-body', {}, el('span', 'mdi conn-ic mdi-lan-connect', { 'aria-hidden': 'true' }), el('span', 'ui-sel-text', { text: 'OpenKNX: IP-Router (Dev)' }))));
        const bar = el('div', 'cat-toolbar', {}, fitBtn('play', 'Start', 2, 'Aufzeichnung starten'), fitBtn('delete-outline', 'Leeren', 1, 'Liste leeren'), exp, el('span', 'spacer'), box, el('span', 'tool-sep'), conn);
        createToolbarFit(bar, wrap ? { wrap: true } : {});
        if (expand) box.classList.add('is-expanded');
        return frame('sg-fit-mon', `width:${width}px`, el('div', 'view-frame diag-frame is-monitor', { style: 'height:auto' }, el('div', 'cat-top', {}, bar)));
      };
      const wrapBar = (width) => {
        const bar = el('div', 'cat-toolbar', {}, fitBtn('plus', 'Neues Projekt', 3, 'Ein neues Projekt anlegen'), fitBtn('tray-arrow-down', 'Importieren', 2), fitBtn('tray-arrow-up', 'Exportieren', 1),
          fitBtn('share-variant-outline', 'Projekt teilen', 0, 'Projekt für den Support teilen'), el('span', 'spacer'), html('<div class="search-box"><input type="text" placeholder="Suchen" aria-label="Suchen"></div>'));
        createSearchBox(bar.querySelector('.search-box'), { history: false });
        createToolbarFit(bar, { wrap: true });
        return frame('sg-fit-wrap', `width:${width}px`, el('div', 'cat-top', {}, bar), el('div', 'sg-wrap-below', { text: 'Inhalt darunter rückt nach', style: 'padding:6px 8px;color:var(--color-text-muted)' }));
      };
      body.append(
        sample('Schrumpfende Knopfleiste (toolbar-fit.js, BED-40) in fünf Breiten (700 · 580 · 500 · 430 · 380 px; wie weit eine Breite reicht, hängt von der Schrift ab – „Neues Projekt“ als höchste Priorität behält den Text, solange er passt; schmaler als alle Symbole samt Suchfeld – rund 370 px – ist der Mindestplatz, das Suchfeld der Katalogleiste schrumpft nicht): Text, solange er passt; schmaler verliert zuerst „Projekt teilen“ (Priorität 0) den Text, dann „Exportieren“, „Importieren“, zuletzt „Neues Projekt“ (Name im Tooltip und aria-label)', frame('sg-pad', '',
          ...[700, 580, 500, 430, 380].map(fitBar))),
        sample('Werkzeugleiste „Geräte“ des Gerätemanagers (DEV-14.12) in drei Breiten (1100 · 640 · 520 px): Text, solange er passt; schmaler zuerst Remote-USB und die Pings nur Symbol, „Manuelles Gerät anlegen“ behält den Text am längsten; die Verbindungsauswahl bleibt ganz', frame('sg-pad', '',
          ...[1100, 640, 520].map(devicesBar))),
        sample('Sehr schmale Leiste eines Diagnose-Monitors (BED-40.9, echter Baustein, Breiten 560 · 420 · 340 · 300 · 228 · 220 · 212 px, Leiste ohne Seitenmenü): Texte weg (Priorität 0 Export, 1 Leeren, 2 Start), Suchfeld und Verbindungswahl auf Mindestbreite, dann die Verbindungswahl nur Symbol + Pfeil (is-fit-conn, 44 px, Name im Tooltip und aria-label), das Suchfeld als Lupe (is-fit-search, 33 px), zuletzt die Menüpfeile weg (is-fit-nochev, hier ab 220 px); in allen Breiten ragt nichts heraus. Die Breite je Stufe hängt von der Schrift ab', frame('sg-pad', '',
          ...[560, 420, 340, 300, 228, 220, 212].map((w) => monFit(w)))),
        sample('Lupe aufgeklappt (BED-40.10): Klick, Tab oder Strg+F auf die Lupe legt das Feld über die ganze Leiste (4 px Rand rundum, Rahmen in Akzentfarbe), mit Kreuz, Zusammensteller und ▾; Esc bei leerem Feld oder Fokus außerhalb klappt zu', frame('sg-pad', '', monFit(250, { expand: true }))),
        sample('Umbruch in eine zweite Zeile (BED-40.9/40.11, Option wrap): reicht auch die Lupe nicht, bricht die Leiste um – jede Zeile 4 + 24 + 4 px, der Behälter wächst mit, der Inhalt darunter rückt nach (Katalogleiste, Ansichtsrahmen, Bereichsleiste; nicht in festen Behältern wie dem Gerätemanager); Katalogleiste 150 px, Monitor 190 px', frame('sg-pad', '',
          ...[150].map(wrapBar), monFit(190, { wrap: true }))));
    } },

  { name: 'buttons', group: 'Rahmen', title: 'Schaltflächen', css: 'src/shared/design/components/buttons.css', api: 'param-page.js: buttonEl(n) · .tool-btn/.icon-btn im Markup · split-button.js: createSplitButton(props) → { element, button, drop, update, destroy }',
    intro: 'Werkzeugknopf 26 px (WPF-Hover #e5f1fb, gedrückt #cce4f7/#99c9ef), Split-Knopf mit ▾ (Pfeilteil 24 px, Trennlinie 1 × 16 px, Pfeil #8a8a8c, geöffnet #e0ecfd), Symbolknopf, Schaltfläche der Parameterseite 24 px (Rahmen #abadb3).',
    build(body, { ctx }) {
      const dis = toolBtn('tune-variant', 'Öffnen');
      dis.disabled = true;
      const pressedHover = force(toolBtn('help-circle', 'Kontexthilfe', 'is-pressed'), 'hover');
      const iconOnly = html('<button class="tool-btn icon-only" type="button" title="Nur Symbol"><span class="mdi mdi-refresh"></span></button>');
      body.append(
        el('h3', 'sg-sub', { text: 'Werkzeugknopf (.tool-btn)' }),
        row(
          sample('normal', frame('sg-pad', '', toolBtn('tray-arrow-down', 'Import'))),
          sample('unter der Maus', frame('sg-pad', '', force(toolBtn('tray-arrow-down', 'Import'), 'hover'))),
          sample('gedrückt (is-pressed)', frame('sg-pad', '', toolBtn('help-circle', 'Kontexthilfe', 'is-pressed'))),
          sample('gedrückt + Maus', frame('sg-pad', '', pressedHover)),
          sample('deaktiviert', frame('sg-pad', '', dis)),
          sample('nur Symbol (icon-only)', frame('sg-pad', '', iconOnly))),
        el('h3', 'sg-sub', { text: 'Split-Knopf (.tool-split, .tool-btn-drop) – „Geteilte Ansicht“' }),
        row(
          sample('normal (aus): Trennlinie 1 × 16 px, Pfeil 10 × 6', frame('sg-pad', '', splitBtn().element)),
          sample('Pfeilteil unter der Maus (Trennlinie ausgeblendet)', frame('sg-pad', '', splitForce(splitBtn(), 'hover'))),
          sample('gedrückt (horizontal, Symbol view-agenda-outline)', frame('sg-pad', '', splitBtn({ on: true, dir: 'h' }).element)),
          sample('gedrückt vertikal (Symbol view-agenda-outline gedreht)', frame('sg-pad', '', splitBtn({ on: true, dir: 'v' }).element)),
          sample('Pfeilteil offen (.is-open, Menü offen: nur der Pfeilteil hinterlegt)', frame('sg-pad', '', splitOpen(splitBtn({ on: true, dir: 'v' }))))),
        el('h3', 'sg-sub', { text: 'Klappknopf (.tool-btn-menu) – „Konsole öffnen“ von OpenKNX Devices (nur Markup, der Baustein drop-button.js liegt bei Devices)' }),
        row(
          sample('normal', frame('sg-pad', '', dropBtn())),
          sample('unter der Maus', frame('sg-pad', '', force(dropBtn(), 'hover'))),
          sample('Menü offen (is-open)', frame('sg-pad', '', dropBtn('is-open'))),
          sample('deaktiviert', frame('sg-pad', '', dropBtn('', true)))),
        el('h3', 'sg-sub', { text: 'Symbolknopf (.icon-btn)' }),
        row(
          sample('normal', frame('sg-pad', '', html('<button class="icon-btn" type="button"><span class="mdi mdi-close"></span></button>'))),
          sample('unter der Maus', frame('sg-pad', '', force(html('<button class="icon-btn" type="button"><span class="mdi mdi-close"></span></button>'), 'hover')))),
        el('h3', 'sg-sub', { text: 'Schaltfläche der Parameterseite (.btn, buttonEl)' }),
        row(
          sample('normal', frame('sg-pad', '', ctx.buttonEl({ id: 'SB1', text: 'Kurve übernehmen', handler: 'apply', online: 'None' }))),
          sample('unter der Maus', frame('sg-pad', '', (() => { const r = ctx.buttonEl({ id: 'SB2', text: 'Kurve übernehmen', handler: 'apply', online: 'None' }); force(r.firstChild, 'hover'); return r; })())),
          sample('gesperrt (EventHandlerOnline ohne Gerät)', frame('sg-pad', '', ctx.buttonEl({ id: 'SB3', text: 'Gerät lesen', handler: 'read', online: 'Read', icon: 'download' }))),
          sample('mit Symbol', frame('sg-pad', '', ctx.buttonEl({ id: 'SB4', text: 'Aktualisieren', icon: 'refresh', handler: 'r', online: 'None' })))),
        el('h3', 'sg-sub', { text: 'Touch-Menüknopf (.touch-menu-btn, .touch-menu-tip) – nur nach Touch-Eingabe' }),
        row(
          sample('normal: 44 px, 14 px Abstand unten rechts, Hinweis mit Namen der gewählten Zeile', touchFab(false)),
          sample('gedrückt (:active, bus-300 zu 80 %)', touchFab(true))));
      function touchFab(pressed) {
        const listRow = (text, sel) => el('div', '', { style: `height:28px;line-height:28px;padding:0 10px;${sel ? 'background:var(--color-selection);' : 'border-bottom:1px solid var(--color-line);'}`, text });
        const btn = el('button', 'touch-menu-btn', { type: 'button', 'aria-label': 'Menü öffnen', tabindex: '-1', style: `position:absolute;right:14px;bottom:14px;${pressed ? 'background:var(--color-touch-fab-bg-pressed);' : ''}` },
          el('span', 'mdi mdi-dots-vertical', { 'aria-hidden': 'true' }));
        const tip = el('div', 'touch-menu-tip', { 'aria-hidden': 'true', style: 'position:absolute;right:66px;bottom:26px;', text: 'Wohnzimmer Licht · Schalten' });
        return frame('', 'position:relative;width:340px;height:140px;overflow:hidden;background:var(--color-surface)',
          listRow('1.1.1 Taster 4-fach'), listRow('1.1.2 Dimmaktor'), listRow('1.1.3 Wohnzimmer Licht', true), listRow('1.1.4 Heizungsaktor'), listRow('1.1.5 Wetterstation'), tip, btn);
      }
    } },

  { name: 'tabs', group: 'Navigation', title: 'Geräte-Reiter mit Badges', css: 'src/shared/design/components/tabs.css', api: 'index.html (#device .device-tabs) · split-view.js (split-tabs)',
    intro: 'Leiste 31 px #f5f6f7 + Linie #dddddd; aktiver Reiter 28 px #fbfbfb mit Rahmen, unten offen; Symbol 16 px (aktiv #0c4b9d), Zähler-Badge #dddddd.',
    build(body) {
      body.append(
        sample('Parameter aktiv, „Kanäle“ unter der Maus (keine Hover-Regel – unverändert wie in der ETS6), Badges (das Suchfeld steht seit Issue #81 in der Werkzeugleiste darunter, siehe „Geräteansicht“)', frame('sg-wide', '', deviceTabs('params', { hover: 'channels' }))),
        sample('KOs aktiv im inaktiven Bereich der geteilten Ansicht (is-inactive-area): Symbol grau statt blau', frame('sg-wide', '', deviceTabs('coms', { inactiveArea: true }))),
        sample('Badge leer → ausgeblendet (tab-badge:empty)', frame('sg-wide', '', (() => { const n = deviceTabs('memory'); n.querySelector('.tab-badge').textContent = ''; return n; })())),
        sample('Geräte-Reiterleiste 650 px (unter der früheren Schwelle von 720 px): die Reiter passen, Beschriftung und Zähler bleiben', frame('', 'width:650px', (() => {
          const n = deviceTabs('params');
          createTabFit(n);
          return n;
        })())),
        sample('schmale Geräte-Reiterleiste (420 px, Reiter passen nicht): nur Symbole (Beschriftung und Zähler ausgeblendet), 36 px je Reiter, Name im Tooltip (title)', frame('', 'width:420px', (() => {
          const n = deviceTabs('params');
          for (const b of n.querySelectorAll('button[role=tab]')) b.title = b.children[1].textContent;
          createTabFit(n);
          return n;
        })())),
        sample('schmale Reiter des zweiten Bereichs (.split-tabs, 420 px, Reiter passen nicht): nur Symbole (Zähler ausgeblendet), Name im Tooltip', frame('', 'width:420px', (() => {
          const SPLIT = [['channels', 'view-column-outline', 'Kanäle', '3'], ['coms', 'swap-horizontal-bold', 'Kommunikationsobjekte', '7'],
            ['params', 'playlist-edit', 'Parameter', ''], ['memory', 'memory', 'Speicher', '']];
          const n = el('nav', 'split-tabs', { role: 'tablist' }, ...SPLIT.map(([k, icon, title, badge]) =>
            el('button', k === 'params' ? 'active' : '', { type: 'button', role: 'tab', 'data-split-tab': k, title },
              el('span', `mdi mdi-${icon}`), el('span', '', { text: title }), el('span', 'tab-badge', { text: badge }))));
          createTabFit(n);
          return n;
        })())));
    } },

  { name: 'device-view', group: 'Navigation', title: 'Geräteansicht', css: 'src/shared/design/components/device-view.css', api: 'device-view.js: showDevice, render, syncSearch',
    intro: 'Fenster aus Reiterleiste, Werkzeugleiste (33 px = 4 + 24 + 4 + Linie; Knöpfe linksbündig, Suchfeld ganz rechts, höchstens 280 px, schrumpft bis 120 px), Arbeitsbereich aus Baum und Inhaltsfläche (.content, Bezugsrahmen der Hervorhebung).',
    build(body, { ctx }) {
      const tree = el('div', 'tree', { role: 'tree' }, ctx.treeList(ctx.S.pages, describePage(ctx)));
      const content = el('section', 'content', {}, pageOf(ctx, node(ctx, 'PG_B_SET').children));
      const device = el('div', 'device', {},
        deviceTabs('params'),
        el('div', 'device-titlebar', {}, searchBox('device', '')),
        el('main', 'workspace', {}, el('aside', 'sidebar', {}, tree), el('div', 'device-main', {}, content)));
      const paramTools = () => el('span', 'param-tools', {},
        toolBtn('help-circle', 'Kontexthilfe', 'is-pressed'), toolBtn('marker', 'Änderungen hervorheben'), toolBtn('restore', 'Standardwerte'));
      const titleBar = (width, tools) => frame('', `width:${width}px`, el('div', 'device-titlebar', {}, tools, searchBox('device', '')));
      body.append(
        sample('Geräteansicht (Ausschnitt): Reiter, Werkzeugleiste mit Suchfeld, Baum, Parameterseite', frame('sg-wide sg-flex', 'height:330px', device)),
        sample('Werkzeugleiste mit Werkzeugen der Parameteransicht und Suchfeld ganz rechts (Breite 640 px, mit Text)', titleBar(640, paramTools())),
        sample('schmale Werkzeugleiste (420 px): Werkzeuge nur mit Symbol (Text im Tooltip), Suchfeld bis 120 px geschrumpft', (() => {
          const tools = paramTools();
          const titles = ['Kontexthilfe ein-/ausblenden', 'Geänderte Parameter, Seiten und Kommunikationsobjekte gelb hervorheben', 'Alle Parameter auf Standardwerte zurücksetzen'];
          tools.querySelectorAll('.tool-btn').forEach((b, i) => { b.title = titles[i]; });
          return titleBar(420, tools);
        })()),
        sample('leere Inhaltsfläche (.empty)', frame('sg-wide', '', el('section', 'content', {}, el('p', 'empty', { text: 'Keine Parameterseite.' })))));
    } },

  { name: 'tree', group: 'Navigation', title: 'Baum', css: 'src/shared/design/components/tree.css', api: 'tree.js: renderTree(), treeList(items, describe)',
    intro: 'Breite 216 + 3 px Rand #dadbdc; Kopfzeilen 38 px + Linie mit +/− (8×8 #797979), Unterseiten 31 px; Auswahl: weißer Balken ab +4 px, Text fett blau, nicht eingerückt. Flache Seitenliste (keine Unterseiten, .tree--flat): Auswahl ab x=0 ohne linken Rahmen. Seitentitel mit allen Leerzeichen.',
    build(body, { ctx }) {
      const host = el('div', 'tree', { id: 'tree', role: 'tree' });
      const flat = el('div', 'tree tree--flat', { role: 'tree' }, ctx.treeList(FLAT_PAGES, (pg) => ({
        key: pg.id, label: pg.title, icon: null, kids: [], selected: pg.id === 'FL1', kind: 'pb', changed: false, changedDeep: false, onSelect: () => {} })));
      body.append(row(
        sample('Parameterseiten: offen (−) / zu (+), Unterseite gewählt, gelb = geändert (Änderungen hervorheben), „Kanal B“ unter der Maus, Unterseite mit Unterknoten (+/− bei x=20)',
          frame('sg-flex', 'height:330px', el('aside', 'sidebar', {}, host))),
        sample('KO-Baum mit Zählern (tree-count), Wurzel ohne +/−', frame('sg-flex', 'height:330px', el('aside', 'sidebar', {}, el('div', 'tree', { role: 'tree' }, comTree(ctx))))),
        sample('flache Seitenliste (ETS2/3-Applikation): Auswahl über die ganze Breite weiß, ohne Streifen und linken Rahmen; führende Leerzeichen rücken Seitentitel ein',
          frame('sg-flex', 'height:330px', el('aside', 'sidebar', {}, flat)))));
      body.append(row(
        sample('Mehrfachauswahl (Strg/Umschalt+Klick): „Logik 2“ und „Logik 3“ markiert, beide wie die gewählte Seite (keine zweite Farbe für den Anker)',
          frame('sg-flex', 'height:330px;width:230px', el('aside', 'sidebar', {}, multiDemo().tree())))));
      ctx.renderTree();
      force(host.querySelector('[data-key="CH_B"] > .tree-item'), 'hover');
    } },

  { name: 'param-page', group: 'Parameterseite', title: 'Parameterseite', css: 'src/shared/design/components/param-page.css', api: 'param-page.js: renderParamsContent(host, area), paramEl, blockEl',
    intro: 'Basisbreite 535 px, Beschriftung 45 % auf ganze Pixel (241 px), Zeile 31 px (Steuerelement 3 px von oben), IndentLevel 8 px, Seitenabstand 10/7 px. Beschriftung, Radio-Text, Feldwerte und Einheit schwarz, Klappliste/Überschrift/Trenner #333.',
    build(body, { ctx }) {
      const main = el('section', 'content sg-auto');
      ctx.renderParamsContent(main, 'main');
      body.append(row(
        sample('Seite „Kanal A › Einstellungen“: Überschrift, Auswahl, Radio, Zahl mit Einheit, Einzug 1/2, Trennlinie, Beschriftung mit Symbol, Inline-Block (Text wie in der ETS nicht als Überschrift)', frame('', 'width:555px', main)),
        sample('Seite „Allgemein“: Text, Zahl, schreibgeschützter Wert, Info; darunter Bild (TypePicture)', frame('', 'width:555px', el('section', 'content sg-auto', {},
          pageOf(ctx, [...node(ctx, 'PG_ALLG').children, { t: 'p', ref: 'C_PIC' }]))))));
    } },

  { name: 'controls', group: 'Parameterseite', title: 'Steuerelemente', css: 'src/shared/design/components/controls.css', api: 'param-page.js: controlFor(p, t, ref, id, val, ro, set), readOnlyEl',
    intro: 'Auswahl 22 px #f2f2f2/#e5e5e5, Zahl mit Spinner 22 px (Rahmen #cccccc), Kommazahl ohne Spinner, Text 24 px (#abadb3), Radio 16 px (Option 20 px hoch, Text ab Radio + 21, nebeneinander 10 px Lücke). Kein Hover an aktiven Feldern. Enumerationstexte mit allen Leerzeichen (Radio pre-wrap, Auswahlliste über keepSpaces).',
    build(body, { ctx }) {
      const refs = ['C_SEL', 'C_DD', 'C_RADIO', 'C_NUM', 'C_FLOAT', 'C_TEXT', 'C_AREA', 'C_TIME', 'C_SLIDER', 'C_CHECK', 'C_COLOR', 'C_DATE', 'C_IP', 'C_IP_BAD',
        'C_RO_NUM', 'C_RO_ENUM', 'C_RO_FLOAT', 'C_RO_CHECK', 'C_SP_RADIO', 'C_SP_SEL'];
      const list = el('section', 'content sg-auto', {}, pageOf(ctx, refs.map((ref) => ({ t: 'p', ref }))));
      const ctl = (ref, ro = false, id = `sg_${ro ? 'ro' : 'st'}_${ref}`) => {
        const prm = ctx.S.model.params[ref];
        return el('div', 'param-value', {}, ctx.controlFor(prm, ctx.S.model.types[prm.type], ref, id, ctx.S.values[ref], ro, () => {}));
      };
      const st = (caption, n) => sample(caption, frame('sg-pad', 'width:280px', n));
      const sel = ctl('C_SEL'); force(sel.querySelector('.ui-sel'), 'focus');
      const num = ctl('C_NUM'); force(num.querySelector('.ui-updown'), 'focus-within');
      const spin = ctl('C_NUM', false, 'sg_hv_C_NUM'); force(spin.querySelector('.ui-updown-up'), 'hover');
      const txt = ctl('C_TEXT'); force(txt.querySelector('input'), 'focus');
      const rad = ctl('C_RADIO'); force(rad.querySelector('input'), 'focus-visible');
      body.append(row(
        sample('alle Arten (normal) und schreibgeschützt (Access="Read": reiner Text, Kontrollkästchen leer); zuletzt Texte mit Mehrfach-Leerzeichen wie in der ETS (Klammern in einer Spalte, Auswahlliste über geschützte Leerzeichen)', frame('', 'width:555px', list)),
        el('div', 'sg-col', {},
          st('Auswahl mit Fokus (Rahmen --color-accent)', sel),
          st('Zahl mit Fokus (focus-within)', num),
          st('Spinner-Pfeil unter der Maus (dunkler)', spin),
          st('Textfeld mit Fokus', txt),
          st('Radio mit Tastaturfokus (focus-visible)', rad),
          st('deaktiviert: Auswahl', ctl('C_SEL', true)),
          st('deaktiviert: Zahl (is-disabled)', ctl('C_NUM', true)),
          st('deaktiviert: Text, Radio', el('div', '', {}, ctl('C_TEXT', true), ctl('C_RADIO', true))))));
      const mixHost = el('section', 'content', { style: 'height:480px' });
      body.append(row(sample('Mehrfachauswahl: gemeinsame Seite „Logik 2 + 3“ im Mischzustand – Text, Zahl, Kommazahl, Zeit, IP, Datum mit Platzhalter „Mehrfachauswahl“, Klappliste ohne Marke, Kontrollkästchen unbestimmt, Optionsfelder ohne Wahl, Farbe leer, Schieber mit Platzhalter, Schaltfläche gesperrt; gelb = mindestens eine Seite weicht vom Standard ab („Rückfall“ und „Anlaufzeit“ nicht)', frame('', 'width:555px', mixHost))));
      return multiDemo().page(mixHost);
    } },

  { name: 'date-picker', group: 'Parameterseite', title: 'Datumswähler', css: 'src/shared/design/components/date-picker.css', api: 'date-picker.js: createDatePicker(host, { value, noYear, time, clock, disabled, readonly, id, inputClass, placeholder, ariaLabel, minYear, maxYear, today, onChange }) → { element, input, button, open, close, isOpen, update, destroy } · param-page.js (TypeDate) · project-props.js (kind: \'date\', Projektstart)',
    intro: 'Frei gestaltet (Nutzervorgabe 2026-10-22, nicht mehr der WPF-Nachbau): Textfeld 130 × 24 (mit Uhrzeit 160 × 24) mit Datum in der Sprache der Oberfläche und MDI-Kalendersymbol im Knopf rechts im Feld (mit Uhrzeit Kalender + Uhr). Der Knopf öffnet darunter ein Popup im Stil der Klappmenüs (242 px breit, Kopf ‹ Monat Jahr › mit Zoom Monat → Jahr → Jahrzehnt, Wochentage ab Montag, Tage als abgerundete Flächen; heute mit Akzentrahmen, gewählter Tag in Akzentfarbe) mit Fußzeile „Heute“; bei `time: true` (DPT 19.001) stehen in der Fußzeile zusätzlich die Uhrzeitfelder hh : mm : ss, die Auswahl im Kalender ändert nur das Datum.',
    build(body) {
      const today = () => new Date(2026, 9, 21);
      const field = (props) => { const box = el('div', 'sg-pad'); createDatePicker(box, { today, clock: '19:04:43', ...props }); return box; };
      const shots = [];
      const calFrame = (props, act = () => {}) => {
        const f = frame('sg-fixed', 'width:290px;height:360px');
        const dp = createDatePicker(f, { today, clock: '19:04:43', ...props });
        dp.element.style.margin = '8px 0 0 16px';
        shots.push(() => {
          dp.open();
          act(dp);
          const c = document.querySelector('body > .date-calendar');
          if (!c) { dp.destroy(); return; }
          const r = dp.element.getBoundingClientRect();
          const fr = f.getBoundingClientRect();
          const copy = c.cloneNode(true);
          dp.close();
          copy.removeAttribute('id');
          copy.style.left = `${Math.round(r.left - fr.left - f.clientLeft)}px`;
          copy.style.top = `${Math.round(r.bottom + 2 - fr.top - f.clientTop)}px`;
          f.append(copy);
        });
        return f;
      };
      const key = (k, opts = {}) => (dp) => dp.input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }));
      const hover = () => force([...document.querySelectorAll('body > .date-calendar .date-calendar-day')].find((d) => d.textContent === '15'), 'hover');
      body.append(
        row(
          sample('Wert in der Sprache der Oberfläche (de TT.MM.JJJJ)', field({ value: '2026-10-21' })),
          sample('leer: Platzhalter', field({ value: '' })),
          sample('ohne Jahr (DisplayTheYear="false")', field({ value: '2020-12-24', noYear: true })),
          sample('gesperrt (Parameter nur lesend): weiße Schicht 65 %', field({ value: '2026-10-21', disabled: true }))),
        row(
          sample('Datum + Uhrzeit (time: true, DPT 19.001): Feld 160 breit, Symbol Kalender + Uhr', field({ value: '2026-10-21', time: true })),
          sample('Datum + Uhrzeit leer: Platzhalter', field({ value: '', time: true }))),
        row(
          sample('Monat: heute (21.) gewählt, Cursor mit Rahmen', calFrame({ value: '2026-10-21' })),
          sample('Monat: anderer Tag gewählt (5.), heute grau, Tag unter der Maus (15.)', calFrame({ value: '2026-10-05' }, hover)),
          sample('nach Tastatur (→): Auswahl folgt dem Cursor, Rahmen gestrichelt', calFrame({ value: '2026-10-21' }, key('ArrowRight'))),
          sample('Jahr (Kopf geklickt bzw. Strg+↑): Monatskürzel, gewählter Monat', calFrame({ value: '2026-10-21' }, key('ArrowUp', { ctrlKey: true }))),
          sample('Jahrzehnt: Jahre davor/danach grau, Kopf gesperrt', calFrame({ value: '2026-10-21' }, (dp) => { key('ArrowUp', { ctrlKey: true })(dp); key('ArrowUp', { ctrlKey: true })(dp); })),
          sample('ohne Jahr: Kopf nur der Monat', calFrame({ value: '2020-12-24', noYear: true })),
          sample('Datum + Uhrzeit (time: true): Fußzeile „Heute“ mit Uhrzeitfeldern hh : mm : ss', calFrame({ value: '2026-10-21', time: true }))));
      return () => { for (const s of shots) s(); };
    } },

  { name: 'color-picker', group: 'Parameterseite', title: 'Farbwähler', css: 'src/shared/design/components/color-picker.css', api: 'color-picker.js: createColorPicker(host, { value, empty, white, hex, keepInvalid, disabled, readonly, id, inputClass, inputTitle, placeholder, ariaLabel, title, recent, onInput, onChange }) → { element, input, button, open, close, isOpen, popup, value, parsed, update, destroy } · param-page.js (TypeColor) · dpt-input.js (232.600, 251.600)',
    intro: 'Eigener Farbwähler statt des Betriebssystem-Dialogs (Nutzerwunsch 2026-10-23): EIN Feld mit Rahmen wie der Datumswähler – links der Hexcode (#RRGGBB, bei RGBW #RRGGBBWW), rechts im selben Rahmen die Farbfläche als Knopf. Der Knopf öffnet darunter ein Popup im Stil des Kalenders: Fläche Sättigung × Helligkeit (ziehbar, Pfeiltasten), Farbtonleiste, Hexcode und R/G/B, Vorschau neu/alt, Standardfarben und zuletzt benutzte. Fläche und Leiste sind glatte CSS-Verläufe (ohne Canvas, ohne Bibliothek). Enter und Klick daneben übernehmen, Esc verwirft; bei RGBW ändert der Wähler nur RGB.',
    build(body) {
      const field = (props) => { const box = el('div', 'sg-pad'); createColorPicker(box, props); return box; };
      const shots = [];
      const popupFrame = (props, act = () => {}) => {
        const f = frame('sg-fixed', 'width:290px;height:420px');
        const cp = createColorPicker(f, { recent: ['#3E78B3', '#C75150', '#FFB900', '#107C10'], ...props });
        cp.element.style.margin = '8px 0 0 16px';
        shots.push(() => {
          cp.open();
          act(cp);
          const c = document.querySelector('body > .color-popup');
          if (!c) { cp.destroy(); return; }
          const r = cp.element.getBoundingClientRect();
          const fr = f.getBoundingClientRect();
          const copy = c.cloneNode(true);
          cp.close(true);
          copy.removeAttribute('id');
          copy.style.left = `${Math.round(r.left - fr.left - f.clientLeft)}px`;
          copy.style.top = `${Math.round(r.bottom + 2 - fr.top - f.clientTop)}px`;
          f.append(copy);
        });
        return f;
      };
      const invalid = () => { const box = field({ value: '#FF8000', keepInvalid: true }); const i = box.querySelector('input'); i.value = '#FF80'; i.dispatchEvent(new Event('input')); return box; };
      const type = (hex) => (cp) => { const i = cp.popup.querySelector('.color-popup-hex'); i.value = hex; i.dispatchEvent(new Event('input')); };
      const key = (k, opts = {}) => (cp) => cp.popup.querySelector('.color-sv').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }));
      body.append(
        row(
          sample('RGB (#RRGGBB), Hexcode und Farbfläche in einem Rahmen', field({ value: '#3E78B3' })),
          sample('RGBW (#RRGGBBWW, is-white): breiter, der Wähler ändert nur RGB', field({ value: '#3E78B3CC', white: true })),
          sample('leer/Standard: Schwarz', field({ value: '' })),
          sample('ungültiger Text bei keepInvalid (DPT-Eingabe): roter Rahmen', invalid()),
          sample('gesperrt (Parameter nur lesend): weiße Schicht 65 %', field({ value: '#3E78B3', disabled: true })),
          sample('ohne Hex-Feld (hex: false): nur die Farbfläche', field({ value: '#C75150', hex: false }))),
        row(
          sample('Popup: Fläche, Farbtonleiste, Vorschau neu/alt, Hexcode, R/G/B, Standardfarben, zuletzt benutzte', popupFrame({ value: '#3E78B3' })),
          sample('anderer Farbton (Rot), Hexcode getippt: Vorschau „neu“ ≠ „alt“', popupFrame({ value: '#3E78B3' }, type('#C0392B'))),
          sample('nach Tastatur (↑): Fokusring auf der Fläche', popupFrame({ value: '#3E78B3' }, (cp) => { key('ArrowUp')(cp); force(cp.popup.querySelector('.color-sv'), 'focus-visible'); })),
          sample('Grau/Schwarz-Weiß: Farbton bleibt, Griff ganz links', popupFrame({ value: '#808080' })),
          sample('RGBW (#RRGGBBWW): im Popup nur RGB, W bleibt', popupFrame({ value: '#3E78B3CC', white: true })),
          sample('ohne zuletzt benutzte: Palette nur mit Standardfarben', popupFrame({ value: '#FFFF00', recent: [] }))));
      return () => { for (const x of shots) x(); };
    } },

  { name: 'separator', group: 'Parameterseite', title: 'Trenner, Überschrift, Info, Fehler', css: 'src/shared/design/components/separator.css', api: 'param-page.js: separatorEl(n)',
    intro: 'Text 26 px, Überschrift 29 px (14 px Semibold), Trennlinie 15 px (#a0a0a0 bei +7 px), Info #e9f1f7/#3e78b3 und Fehler #f0dede/#c75150 (38 px, Symbol an der ersten Zeile).',
    build(body, { ctx }) {
      const s = (id, text, hint, extra = {}) => ({ t: 'sep', id, text, hint, ...extra });
      body.append(sample('Trenner-Arten (UIHint)', frame('', 'width:555px', el('section', 'content sg-auto', {}, pageOf(ctx, [
        s('X1', 'Überschrift (Headline)', 'Headline'),
        s('X2', 'Einfacher Text ohne UIHint', 'Text'),
        s('X3', '    Text mit führenden Leerzeichen (Einrückung bleibt)', 'Text'),
        s('X4', 'Text mit Symbol', 'Text', { icon: 'information-outline' }),
        s('X5', '', 'HorizontalRuler'),
        s('X6', 'Information: einzeilig.', 'Information'),
        s('X7', 'Information über mehrere Zeilen: das Symbol bleibt an der ersten Zeile,\nder Kasten wächst mit dem Text.', 'Information'),
        s('X8', 'Fehler: Kanal ist suspendiert.', 'Error'),
      ])))));
    } },

  { name: 'grid', group: 'Parameterseite', title: 'Grid und Table', css: 'src/shared/design/components/grid.css', api: 'param-page.js: blockEl(n) (Layout Grid/Table)',
    intro: 'Spalten in % von 532 px (Summe > 100 % macht breiter), Steuerelement = Spalte − 6 px, Zeilen mind. 30 px; Zeile 0 = eigene Zeile vor Zeile 1; Zeile/Spalte zu groß → letzte; Schaltfläche füllt die Zelle (4 px links, 10 px rechts).',
    build(body, { ctx }) {
      const grid = el('section', 'content sg-auto', {}, el('article', 'page', {}, el('div', 'page-body', {}, ctx.blockEl(GRID_BLOCK))));
      force(grid.querySelector('.grid-cell .btn:not(:disabled)'), 'hover');
      body.append(
        sample('Grid: Kopf in Zeile 0, zweizeiliger Text (Zeile wächst, Inhalt oben), leere CollapseIfEmpty-Zeile entfällt, Cell 9,… → letzte Zeile, Schaltflächen (unter der Maus, gesperrt, nur Symbol)', frame('', 'width:640px', grid)),
        sample('Table mit Spalten- und Zeilenköpfen', frame('', 'width:640px', el('section', 'content sg-auto', {}, el('article', 'page', {}, el('div', 'page-body', {}, ctx.blockEl(TABLE_BLOCK)))))));
    } },

  { name: 'highlight', group: 'Parameterseite', title: 'Änderungen hervorheben', css: 'src/shared/design/components/highlight.css', api: 'highlight-layer.js: paintHighlights() · tree.js (is-changed)',
    intro: 'Gelb #ffffc0: Parameter mit Wert ≠ Standard als Band 28 px ab Zeilenanfang, ab 7 px bis zum rechten Rand (Ebene .hl-layer); im Baum die Beschriftung (22 px).',
    build(body) {
      const ctxH = createDemoCtx();
      ctxH.S.split.selected.params = 'PG_A_SET';
      const content = el('section', 'content', { id: 'content', style: 'height:300px' });
      body.append(row(
        sample('Parameterseite mit geänderten Werten (Betriebsart, Einschalthelligkeit, Soft-Ein)', frame('', 'width:600px', content)),
        sample('Baum: geänderte Seiten', frame('sg-flex', 'height:300px', el('aside', 'sidebar', {}, el('div', 'tree', { role: 'tree' }, ctxH.treeList(ctxH.S.pages, describePage(ctxH))))))));
      ctxH.renderParamsContent(content, 'split');
      const ko = el('article', 'page page--table');
      createColumnTable(ko, { simple: true, cls: 'data-table', columns: KO_DEMO_COLUMNS, items: [
        { nr: '1', name: 'Heartbeat (normal)', k: 'K', l: '', dpt: '1.002', changed: ['name', 'k'] },
        { nr: '10', name: 'Kanal A: Schalten (unter der Maus)', k: '', l: 'L', dpt: '1.001', changed: ['name', 'k'], hover: true },
        { nr: '12', name: 'Kanal A: Helligkeit (gewählt)', k: 'K', l: 'L', dpt: '5.001', changed: ['name', 'k', 'l'], selected: true },
      ], row: koDemoRow });
      body.append(sample('KO-Tabelle Projektgerät: geänderte Zellen (Name, Flag) · normal · unter der Maus (ohne Rahmen) · gewählt (Rahmen oben/unten/links, zwei gelbe Flag-Zellen K und L nebeneinander mit 1 px)', frame('', 'width:600px', ko)));
      return () => ctxH.paintHighlights();
    } },

  { name: 'column-table-simple', group: 'Tabellen', title: 'Vereinfachte Spaltentabelle (ohne Speichern)', css: 'src/shared/design/components/column-table.css', api: 'column-table.js: createColumnTable(host, { simple: true, … }) · Speicher: memoryColumnStore, simpleState',
    intro: 'Optik, Polster und Kopf der Spaltentabelle, Sortieren per Klick auf den Kopf (zweiter Klick dreht um); nichts wird gespeichert – kein Ansichtsspeicher, kein storeKey, im Spaltenmenü kein „Standardeinstellung“. Eine eigene einfache Tabelle gibt es nicht mehr.',
    build(body) {
      const host = el('section', 'content', { style: 'height:150px' });
      const ct = createColumnTable(host, { simple: true, cls: 'data-table', columns: KO_DEMO_COLUMNS, defaultSort: { key: 'nr', dir: 1 }, value: (r, k) => (k === 'nr' ? Number(r.nr) : r[k]), onChange: () => ct.update({}), items: [
        { nr: '1', name: 'Heartbeat', k: 'K', l: '', dpt: '1.002' },
        { nr: '10', name: 'Kanal A: Schalten (unter der Maus)', k: 'K', l: '', dpt: '1.001', hover: true },
        { nr: '12', name: 'Kanal A: Helligkeit (gewählt)', k: 'K', l: 'L', dpt: '5.001', selected: true },
      ], row: koDemoRow });
      body.append(sample('sortiert nach „Nummer“ (Pfeil im Kopf) · unter der Maus · gewählt; Klick auf einen Kopf sortiert, zweiter Klick dreht um', frame('', 'width:600px', host)));
    } },

  { name: 'column-table', group: 'Tabellen', title: 'Spaltentabelle (KO), Spaltenmenü, Gruppenzeilen, Flags', css: 'src/shared/design/components/column-table.css', api: 'column-table.js: createColumnTable(host, props) → { table, update, destroy }, wireColumns · ko-table.js: renderComsContent',
    intro: 'Kopf 22 + 1 px #fbfbfb, Trenner 1 px #e4e4e5, Symbolspalte 19 px; Überschriftzeilen mit Klapp-Symbol 18 px; Flags K/L/S/Ü/A mittig. Rechtsklick auf den Kopf öffnet das Spaltenmenü.',
    build(body, { ctx }) {
      const host = el('section', 'content', { style: 'height:250px' });
      const host2 = el('section', 'content', { style: 'height:120px' });
      const menuFrame = frame('sg-fixed', 'width:250px;height:376px');
      const state = { highlightCo: 'K11', comCollapsed: new Set(['CH_B']) };
      const draw = () => ctx.renderComsContent(host, { state, slot: 'sg-main', search: '', rerender: draw });
      draw();
      ctx.renderComsContent(host2, { state: { comCollapsed: new Set() }, slot: 'sg-drag', search: 'Kanal A', rerender: () => {} });
      force(host.querySelector('tbody tr.group-row'), 'hover');
      force(host.querySelector('tbody tr:not(.group-row):not(.selected)'), 'hover');
      const ths = host2.querySelectorAll('thead th[data-key]');
      ths[1]?.classList.add('is-dragging');
      ths[4]?.classList.add('drop-after');
      body.append(row(
        el('div', 'sg-col', {},
          sample('KO-Tabelle: Gruppenzeilen (offen, zu, unter der Maus), Zeile gewählt und unter der Maus, sortiert nach Nummer', frame('', 'width:690px', host)),
          sample('Spalte „Name“ wird gezogen (is-dragging), Ablage hinter „Länge“ (drop-after); Suche „Kanal A“', frame('', 'width:690px', host2))),
        sample('Spaltenmenü (Abbild des geöffneten Menüs, Eintrag unter der Maus)', menuFrame)));
      const fitHost = el('section', 'content', { style: 'height:150px;width:520px;min-width:160px;max-width:100%;overflow:hidden;resize:horizontal' });
      const FIT = [['OpenKNX-Taster-Aktor-Kombination-Pro-Edition', 'ESP32-S3', '2.048 KiB'], ['Dimmer 4fach', 'RP2040', '812 KiB'], ['Wetterstation mit Windsensor und Regenmelder', 'ESP32', '1.536 KiB']];
      createColumnTable(fitHost, { storeKey: 'sg.cols.fit', cls: 'data-table', items: FIT, fit: true, presorted: true, value: () => '',
        columns: [{ key: 'device', title: 'Gerät', grow: 1, minWidth: 80, shrink: 'middle' }, { key: 'arch', title: 'MCU', grow: 0, minWidth: 64, sample: 'ESP32-S3', optional: 1 },
          { key: 'size', title: 'Größe', grow: 0, minWidth: 64, sample: '2.048 KiB', optional: 2 }],
        row: ([device, arch, size]) => ({ tr: el('tr'), cells: { device, arch, size } }) });
      body.append(sample('Auto-Fit (fit): Bereich unten rechts ziehen – erst fällt „Größe“, dann „MCU“ weg (Symbol im Spaltenmenü), dann kürzt „Gerät“ in der Mitte; Tooltip = Volltext', fitHost));
      return () => {
        host.querySelector('thead').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
        const menu = document.querySelector('body > .col-menu');
        if (!menu) return;
        const copy = menu.cloneNode(true);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        copy.style.left = '0px';
        copy.style.top = '0px';
        force(copy.querySelectorAll('.col-menu-item')[3], 'hover');
        menuFrame.append(copy);
      };
    } },

  { name: 'channels', group: 'Tabellen', title: 'Kanäle', css: 'src/shared/design/components/channels.css', api: 'channels-table.js: renderChannelsContent(host, { state, search, rerender, onOpenPage })',
    intro: 'Tabelle Name/Beschreibung/Funktionen auf #fbfbfb, Kopf 24 px, Zeilen 20 px, neutrales Kanal-Symbol 16 px; unter der Maus #eef4fc, gewählt #dbeaff.',
    build(body, { ctx }) {
      const host = el('section', 'content', { style: 'height:110px' });
      ctx.renderChannelsContent(host, { state: { selChannel: 'CH_B' }, search: '', rerender: () => {}, onOpenPage: () => {} });
      force(host.querySelector('tbody tr'), 'hover');
      body.append(sample('Kanal A unter der Maus, Kanal B gewählt, Kanal C mit einfarbigem Emoji', frame('', 'width:690px', host)));
    } },

  { name: 'catalog', group: 'Tabellen', title: 'Katalog', css: 'src/shared/design/components/catalog.css', api: 'catalog-view.js: createCatalogView(host, props) → { load, render, … }',
    intro: 'Kopf 31 px + Linie, Baum 281 px, Tabellenkopf 24 px (hellblau bei Filter), Zeilen 20 px gestreift, Treffer #9fd3ff; KNX Secure als grünes Schild, sonst grau.',
    build(body) {
      const host = html(`<section class="catalog">
        <div class="cat-top">
          <div class="cat-pane-head"><span class="mdi mdi-book-open-page-variant-outline"></span><span class="cat-pane-title">Katalog</span></div>
          <div class="cat-toolbar">
            <label class="tool-btn" title="knxprod-Dateien in den Katalog importieren"><span class="mdi mdi-tray-arrow-down"></span><span>Import</span><input type="file" id="catalog-import" accept=".knxprod,.zip" multiple hidden></label>
            <button id="catalog-export" class="tool-btn" type="button" disabled title="Zum Exportieren zuerst Produkte im Katalog markieren"><span class="mdi mdi-tray-arrow-up"></span><span>Exportieren</span></button>
            <button id="catalog-open" class="tool-btn" type="button" disabled><span class="mdi mdi-tune-variant"></span><span>Öffnen</span></button>
            <button id="catalog-delete" class="tool-btn" type="button" disabled><span class="mdi mdi-delete-outline"></span><span>Entfernen</span></button>
            <span class="spacer"></span>
            <div id="catalog-searchbox" class="search-box" data-history="catalog"><input id="catalog-search" type="text" placeholder="Suchen" autocomplete="off" spellcheck="false"></div>
          </div>
        </div>
        <div class="cat-body">
          <aside class="cat-tree-pane"><div id="catalog-tree" class="cat-tree" role="tree"></div></aside>
          <section class="cat-main"><div id="catalog-list" class="cat-list"></div><p id="catalog-empty" class="empty-hint" hidden></p></section>
        </div>
        <div class="cat-bottom"><span id="catalog-count" class="catalog-count"></span></div>
      </section>`);
      const product = (id, manufacturer, name, order, appName, version, secure, path, added) => ({
        id, file: `${name}.knxprod`, manufacturer, added, size: 1048576,
        apps: [{ id: `${id}-app`, name: appName, version, secure, params: 100, coms: 10 }],
        items: [{ id: `${id}-item`, name, appId: `${id}-app`, sectionPath: path, product: { orderNumber: order }, medium: ['TP'] }],
      });
      const products = [
        product('p1', 'OpenKNX', 'Logikmodul', 'OAM-LOG', 'Logikmodul', 0x43, false, ['Logik'], '2026-09-01T10:00:00Z'),
        product('p2', 'OpenKNX', 'Sensormodul', 'OAM-SEN', 'Sensormodul', 0x31, false, ['Sensoren'], '2026-09-02T10:00:00Z'),
        product('p3', 'OpenKNX', 'Dimmermodul 4fach', 'OAM-DIM4', 'Dimmer', 0x12, true, ['Aktoren'], '2026-09-03T10:00:00Z'),
        product('p4', 'MDT', 'Tastermodul 4fach', 'BE-TA55P4', 'Taster', 0x20, true, ['Taster'], '2026-09-04T10:00:00Z'),
        product('p5', 'Zeta', 'Präsenzmodul', 'ZP-1', 'Präsenz', 0x10, false, [], '2026-09-05T10:00:00Z'),
      ];
      const api = { catalog: { list: async () => products, remove: async () => true, import: async () => [] } };
      const rebuildHint = createCatalogRebuildHint({ status: async () => ({ rebuilding: true, done: 3, total: 12 }), intervalMs: 2e9 });
      const rebuildBar = html('<section class="catalog"><div class="cat-top"><div class="cat-toolbar"><span class="spacer"></span></div></div></section>');
      rebuildBar.querySelector('.cat-toolbar').append(rebuildHint.node, html('<span class="search-box"><input class="search-field" type="text" placeholder="Suchen" aria-label="Suchen"></span>'));
      rebuildHint.check();
      const view = createCatalogView(host, { api, onOpen: () => {}, onStatus: () => {}, onSelect: () => {} });
      body.append(
        sample('Filter „modul“ (Kopf und Suchfeld gelb, Treffer markiert), Gruppe „Zeta“ zugeklappt, Zeile gewählt mit Fokus, Zeile und Spaltenkopf unter der Maus, Baumeintrag aufgeklappt und unter der Maus',
          frame('sg-wide sg-flex', 'height:300px', host)),
        sample('Hinweis „Katalog wird aktualisiert … 3 von 12“ links vom Suchfeld (.cat-rebuild: 24 px hoch, einzeilig, Ladesymbol 20 px)', frame('sg-clip', 'width:690px', rebuildBar)),
        sample('leerer Katalog (.empty-hint): eine gedämpfte Zeile', frame('sg-clip', 'width:690px;height:120px', html(`<section class="catalog"><section class="cat-main"><p class="empty-hint">Der Katalog ist leer.</p></section></section>`))));
      return async () => {
        await view.load();
        view.render();
        const input = host.querySelector('#catalog-search');
        input.value = 'modul';
        input.dispatchEvent(new Event('input'));
        host.querySelector('.cat-tree-item .cat-tree-chevron')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        [...host.querySelectorAll('.group-row')].find((r) => r.textContent.includes('Zeta'))?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const rows = host.querySelectorAll('.data-row');
        rows[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        force(host.querySelector('.data-row.selected'), 'focus');
        force(rows[2], 'hover');
        force(host.querySelectorAll('.cat-table thead th[data-key]')[2], 'hover');
        force(host.querySelectorAll('.cat-tree-item')[1], 'hover');
      };
    } },

  { name: 'memory-view', group: 'Bereiche', title: 'Speicher', css: 'src/shared/design/components/memory-view.css', api: 'memory-view.js: renderMemory(host, model, values, state, rerender, { charset, actions, check, tools, search }), memoryCheck(ctx) · reconstruct-check-dialog.js: openReconstructCheckDialog({ result, error, model, values, title }) → { result, element, destroy } · memory-transfer.js: memoryActions(st)',
    intro: 'Kennzahlen im Kopf, Werkzeuge in der Werkzeugleiste des Bereichs (Umschaltknöpfe „Nur geschriebene“ und „Markiere Änderung“, keine eigene Suche – es gilt das Suchfeld ganz rechts in derselben Leiste, Speicherabbild „Export“ (einfacher Werkzeugknopf ohne ▾, speichert .okxmem) und „Import …“; kein „.bin speichern“; bricht bei schmalem Bereich um), Hexdump (belegt = bus-50, teilweise heller, Konflikt rot, Auswahl #c3d0dd, Cursor blau) und Tabelle; unter 1300 px Fensterbreite untereinander.',
    build(body, { ctx }) {
      const host = el('section', 'content', { style: 'height:440px' });
      const actions = { onExport: () => {}, onImport: () => {}, canImport: true, canExport: true };
      const draw = () => renderMemory(host, ctx.S.model, ctx.S.values, ctx.S.mem, draw, { actions });
      draw();
      force(host.querySelector('.mem-byte[data-b="6"]'), 'hover');
      body.append(sample('Parameter „Anlaufzeit“ gewählt (Bytes markiert), Konflikte (Kennzahl rot), Byte 6 unter der Maus, Union inaktiv grau', frame('sg-wide', '', host)));
      const checkHost = el('section', 'content', { style: 'height:120px' });
      const drawCheck = () => renderMemory(checkHost, ctx.S.model, ctx.S.values, { ...ctx.S.mem }, drawCheck, { actions, check: { app: ctx.S.model } });
      drawCheck();
      const d = openReconstructCheckDialog({ result: reconstructCheck(ctx.S.model), model: ctx.S.model, values: ctx.S.values, title: checkTitle(ctx.S.model.name), details: (u) => reconstructCheckDetails(ctx.S.model, u) });
      const copy = d.element.cloneNode(true);
      d.destroy();
      copy.setAttribute('open', '');
      copy.style.position = 'relative'; copy.style.inset = 'auto'; copy.style.margin = '0';
      body.append(sample('Entwicklermodus: Knopf „Rekonstruierbarkeit prüfen“ im Kopf', frame('sg-wide', '', checkHost)),
        sample('Dialog „Rekonstruierbarkeit von …“ (Gerüst XL, Höhe der Geräteinfo): Aussagen „Laut Analyse“ und „Laut Hersteller“, Kennzahlen, waagerecht geteilt: oben direkt unter den Kennzahlen die Liste der nicht gespeicherten Parameter mit Einfluss (Ort als Brotkrumen vor dem Namen, Zahlenspalten mit Symbol im Kopf, erste Zeile gewählt), dünne Trennlinie, unten eine Überschriftzeile „Blendet ein/aus: …“ mit gedämpfter Zählung und die vollständige Liste mit „Sichtbar bei“ – beide gerahmt wie das Telegramm-Protokoll, jede rollt für sich, Köpfe kleben; „Schließen“', frame('sg-scrim', '', copy)));
    } },

  { name: 'props-panel', group: 'Bereiche', title: 'Eigenschaften-Panel', css: 'src/shared/design/components/props-panel.css', api: 'props-panel.js: renderProps(), paramDetails, comDetails, appStats · emptyNote, dsec',
    intro: 'Breite 300 px (Standard, inkl. Rand), Kopf 40 px, Reiter Info · Statistik (44 px, aktiv #fbfbfb mit Rahmen); Detailansicht mit Abschnitten, Werteliste mit aktuellem Wert.',
    build(body, { ctx }) {
      const panel = (tab, content) => {
        const p = html(`<aside class="props"><header class="props-head"><button class="acc-toggle" type="button"><span class="mdi mdi-file-document-outline"></span><span class="props-title">Eigenschaften</span></button><button class="props-collapse" type="button" title="Ausblenden"><span class="mdi mdi-chevron-right"></span></button></header>
          <nav class="props-tabs" role="tablist"><button data-ptab="info"><span class="mdi mdi-information-outline"></span><span>Info</span></button><button data-ptab="stats"><span class="mdi mdi-chart-box-outline"></span><span>Statistik</span></button></nav>
          <div class="props-body"></div></aside>`);
        p.querySelector(`[data-ptab="${tab}"]`).classList.add('active');
        p.querySelector('.props-body').append(content);
        return p;
      };
      const rail = html('<div class="props-rail"><div class="props-rail-row"><button class="props-collapse" type="button" title="Eigenschaften einblenden"><span class="mdi mdi-chevron-left"></span></button></div><button class="props-rail-item" type="button" title="Eigenschaften"><span class="mdi mdi-file-document-outline"></span></button></div>');
      body.append(row(
        sample('Details eines Parameters (Werteliste, aktueller Wert hinterlegt)', frame('sg-flex', 'height:380px', panel('info', ctx.paramDetails('A_MODE')))),
        sample('Werteliste wählbar (.is-pickable, PAR-28): Zeiger, Hover auf einem anderen Wert, Tastaturfokus auf einem weiteren, aktueller Wert unverändert', (() => {
          const content = ctx.paramDetails('A_MODE');
          const list = content.querySelector('ul.enum-list');
          if (list) {
            list.classList.add('is-pickable');
            list.setAttribute('role', 'listbox');
            const items = [...list.querySelectorAll('li')];
            items.forEach((li) => { li.setAttribute('role', 'option'); li.tabIndex = 0; });
            const others = items.filter((li) => !li.classList.contains('current'));
            if (others[0]) force(others[0], 'hover');
            if (others[1]) force(others[1], 'focus-visible');
          }
          return frame('sg-flex', 'height:380px', panel('info', content));
        })()),
        sample('Details eines KOs', frame('sg-flex', 'height:380px', panel('info', ctx.comDetails('K12')))),
        sample('leer (props-empty)', frame('sg-flex', 'height:200px', panel('info', emptyNote('Produkt öffnen, um Applikationsinfos zu sehen')))),
        sample('eingeklappt (props-rail): Knopf, darunter das Symbol „Eigenschaften“ wie ETS6', frame('sg-flex', 'height:120px', rail))));
    } },

  { name: 'accordion', group: 'Bereiche', title: 'Akkordeon der Seitenleiste', css: 'src/shared/design/components/accordion.css', api: 'accordion.js: createAccordion(root, { onOpen }) → { open(id), current(), setHidden(id, hidden), sections(), destroy() } · props-panel.js: SECTIONS, activeSection',
    intro: 'Abschnitte untereinander mit Kopfzeile (40 px, Umschalt-Knopf mit Symbol, Titel, rechtsbündigem Zähler; Werkzeuge wie „+“ bei „Aufgaben“ rechts daneben, nur im offenen Abschnitt); genau einer ist offen und füllt die Resthöhe, die übrigen zeigen nur ihre Kopfzeile. Der offene Abschnitt ist aria-disabled. „Gruppen“ ist nur ein Platzhalter-Muster für einen künftigen Abschnitt (im Produkt gibt es ihn nicht).',
    build(body, { ctx }) {
      const details = (b) => b.append(html('<nav class="props-tabs" role="tablist"><button class="active"><span class="mdi mdi-cog-outline"></span><span>Details</span></button><button><span class="mdi mdi-information-outline"></span><span>Info</span></button></nav>'), el('div', 'props-body', {}, ctx.paramDetails('A_MODE')));
      const todos = (b) => b.append(todoList().host);
      const sections = (open) => [
        { id: 'props', icon: 'file-document-outline', title: 'Eigenschaften', open: open === 'props', close: true, fill: details },
        { id: 'todos', icon: 'clipboard-check-outline', title: 'Aufgaben', badge: '5', plus: true, open: open === 'todos', fill: todos },
        { id: 'groups', icon: 'folder-multiple-outline', title: 'Gruppen (Muster)', open: open === 'groups', fill: (b) => b.append(el('div', 'props-body', {}, emptyNote('Platzhalter für einen weiteren Abschnitt'))) },
      ];
      const a = sidebar(sections('props'));
      const b = sidebar(sections('todos'));
      const c = sidebar(sections('props'));
      force(c.aside.querySelector('[data-section="groups"] > .acc-head'), 'hover');
      body.append(row(
        sample('Eigenschaften offen, darunter „Aufgaben“ und das Muster „Gruppen“ zugeklappt', frame('sg-flex', '', a.aside)),
        sample('Aufgaben offen: Eigenschaften oben und „Gruppen“ unten nur als Kopfzeile', frame('sg-flex', '', b.aside)),
        sample('Zugeklappter Abschnitt „Gruppen“ unter der Maus (Hover wie ein Knopf)', frame('sg-flex', '', c.aside))));
    } },

  { name: 'todo-panel', group: 'Bereiche', title: 'Aufgaben der Seitenleiste', css: 'src/shared/design/components/todo-panel.css', api: 'todo-panel.js: createTodoPanel(host, { todos, refOf, onCreate, onUpdate, onRemove }) → { update, select, edit, add, selected, destroy } · project-shell.js: projectTodos() · Bausteine: .row-actions/.row-action, .object-ref, .drop-hint, .empty-state',
    intro: 'Nur offene Aufgaben als Karten direkt auf dem grauen Seitenleistengrund (Zähler und „+“ in der Kopfzeile); Abhaken nimmt die Karte aus der Liste. Objektreferenz-Chip, Hover-Aktionsknopf, Bearbeiten, Ablageziel und Leerzustand. Nur Beispieldaten.',
    build(body) {
      const wrap = (make, style = 'height:640px', badge = '5') => {
        const { host, panel } = make();
        const s = sidebar([{ id: 'props', icon: 'file-document-outline', title: 'Eigenschaften' }, { id: 'todos', icon: 'clipboard-check-outline', title: 'Aufgaben', badge, plus: true, open: true, fill: (b) => b.append(host) }, { id: 'groups', icon: 'folder-multiple-outline', title: 'Gruppen (Muster)' }], style);
        return { ...s, host, panel };
      };
      const one = wrap(() => { const r = todoList(); r.panel.select('1'); return r; });
      force(one.host.querySelector('.todo-list'), 'focus-visible');
      force(one.host.querySelector('[data-todo="2"]'), 'hover');
      const two = wrap(() => { const r = todoList(SG_TODOS.filter((x) => x.id !== '3')); r.panel.edit('5'); return r; });
      const three = wrap(() => todoList());
      const target = three.host.querySelector('[data-todo="4"]');
      target.classList.add('is-drop-target');
      target.append(html('<div class="drop-hint"><span class="mdi mdi-link-plus"></span>Loslassen zum Setzen der Objektreferenz</div>'));
      const four = wrap(() => todoList([]), 'height:420px', '0');
      const kinds = { device: ['chip', 'is-device', '1.1.12 Taster Flur Ost'], comObject: ['link-variant', 'is-ko', 'Schalten – Licht Decke'], ga: ['view-grid-outline', 'is-ga', '1/2/14 Licht Büro'], gaRange: ['view-grid-outline', 'is-ga-middle', '4 Beschattung Süd'], space: ['door', 'is-space-floor', 'Erdgeschoss › Gäste-WC'] };
      const chips = Object.values(kinds).map(([icon, cls, text]) => html(`<span class="object-ref"><span class="mdi mdi-${icon} ${cls}"></span><span class="object-ref-label">${text}</span></span>`));
      chips.push(html('<span class="object-ref" title="P-12/Is/I-1/Xyz/3"><span class="mdi mdi-help-circle-outline"></span><span class="object-ref-label">Unbekannt verknüpft</span></span>'));
      chips.push(html('<span class="object-ref is-empty"><span class="mdi mdi-link-plus"></span><span class="object-ref-label">Objektreferenz hier ablegen</span></span>'));
      body.append(row(
        sample('Standard (nur offene Aufgaben; Zähler und „+“ in der Kopfzeile): Karte 1 gewählt (Akzentstreifen + dezente Fläche) mit Tastaturfokus (Ring), Karte 2 unter der Maus (Aktionsknopf), Karte 3 gekürzt', frame('sg-flex', '', one.aside)),
        sample('Bearbeiten (Karte 5 gewählt): mehrzeiliges Feld, Speichern/Abbrechen, Hinweis Enter / Esc', frame('sg-flex', '', two.aside)),
        sample('Ablageziel beim Ziehen (Karte 4, .is-drop-target + .drop-hint) – deutlich anders als „gewählt“', frame('sg-flex', '', three.aside))));
      body.append(row(
        sample('Leerzustand (.empty-state): „Keine offenen Aufgaben“, Zähler 0', frame('sg-flex', '', four.aside)),
        sample('Bausteine einzeln: Objektreferenz-Chip (.object-ref) je Art, leere Ablagefläche (.is-empty)', frame('sg-frame-chips', 'padding:12px;display:flex;flex-direction:column;gap:8px;align-items:flex-start;background:var(--color-surface)', ...chips))));
    } },

  { name: 'history-panel', group: 'Bereiche', title: 'Historie der Seitenleiste', css: 'src/shared/design/components/history-panel.css', api: 'history-panel.js: createHistoryPanel(host, { history, target, onUndo, onRedo, onGoto, onJump, clearedText, dblMs, lockReason, onBusy, dialogOpen, undoBtn, redoBtn }) → { update, refresh, destroy } · stepIcon(step), timeText(ms) · Kopfknöpfe .head-tools .tool-btn (accordion.css)',
    intro: 'Abschnitt „Historie“ im Akkordeon: Kopfzeile mit den Knöpfen Rückgängig/Wiederholen (gesperrt grau), darunter die Gerätezeile, die Liste der Schritte (neuester oben, als listbox) und fest unten „Geöffneter Stand“. Der aktuelle Stand trägt Auswahlfarbe, Akzentstreifen und halbfetten Text; wiederholbare Schritte sind grau kursiv; gesperrte Schritte zeigen ein Schloss. Echte Komponente mit Beispieldaten (erfundene Schritte, keine Nutzerdaten).',
    build(body) {
      const T = (h, m, s) => new Date(2026, 9, 27, h, m, s).getTime();
      const step = (label, parts, time, done = true, extra = {}) => ({ label: { key: label }, parts, time, done, step: {}, ...extra });
      const steps = [
        step('Applikation gewechselt auf {to}', ['app'], T(9, 2, 11)),
        step('Rekonstruktion', ['memory'], T(9, 5, 40)),
        step('Parameter geändert: Anlaufzeit', ['params'], T(9, 12, 3)),
        step('KO 12 von 1/2/14 getrennt', ['links'], T(9, 14, 27), true, { locked: true }),
        step('IP-Einstellungen geändert', ['place'], T(9, 20, 8)),
        step('Gerätename geändert', ['fields'], T(9, 31, 50), false),
        step('Standardwerte gesetzt', ['params'], T(9, 33, 2), false),
      ];
      const fake = (list) => ({ list: () => list, canUndo: () => list.current > 0, canRedo: () => list.current < list.steps.length, busy: () => false, subscribe: () => () => {} });
      const btns = '<span class="head-tools"><button class="tool-btn icon-only" type="button" title="Rückgängig (Strg+Z)"><span class="mdi mdi-undo"></span></button><button class="tool-btn icon-only" type="button" title="Wiederholen (Strg+Y)"><span class="mdi mdi-redo"></span></button></span>';
      const make = (list, tg, style = 'height:420px', extra = {}) => {
        const host = el('div', 'sg-hist-host');
        const s = sidebar([{ id: 'props', icon: 'file-document-outline', title: 'Eigenschaften' },
          { id: 'history', icon: 'history', title: 'Historie', tools: btns, open: true, fill: (b) => b.append(host) }], style);
        const [undoBtn, redoBtn] = s.aside.querySelectorAll('[data-section="history"] .head-tools .tool-btn');
        const panel = createHistoryPanel(host, { history: fake(list), target: () => tg, onUndo() {}, onRedo() {}, onGoto() {}, lockReason: () => 'KO 12 wurde inzwischen anders verknüpft.', dialogOpen: () => false, undoBtn, redoBtn, ...extra });
        return { ...s, host, panel };
      };
      const tg = { key: 'k', title: '1.1.5 OpenKNX Logikmodul' };
      const one = make({ steps, current: 5 }, tg);
      force(one.host.querySelector('.hist-box'), 'focus-visible');
      force(one.host.querySelectorAll('.h-row')[3], 'hover');
      const two = make({ steps, current: 0 }, tg);
      const three = make({ steps: [], current: 0 }, tg, 'height:240px');
      const four = make({ steps: [], current: 0 }, null, 'height:240px');
      body.append(row(
        sample('Standard: aktueller Stand mit Streifen und Auswahlfarbe, Schloss (gesperrter Schritt), wiederholbare Schritte grau kursiv, Tastaturfokus der Liste, eine Zeile unter der Maus', frame('sg-flex', '', one.aside)),
        sample('Alles rückgängig: „Geöffneter Stand“ ist aktuell, Rückgängig gesperrt (grau)', frame('sg-flex', '', two.aside))));
      const ps = (label, kind, text, time, done = true) => ({ label: { key: label }, parts: [], time, done, step: {}, object: { kind, text } });
      const pSteps = [
        ps('Gruppenadresse angelegt', 'groupAddress', 'Licht/Küche', T(9, 2, 11)),
        ps('Ort geändert', 'space', 'Erdgeschoss', T(9, 5, 40)),
        ps('Aufgabe erledigt', 'todo', 'Taster prüfen', T(9, 12, 3)),
        ps('Linie umbenannt', 'line', '1.1', T(9, 14, 27)),
        ps('Anhang hinzugefügt', 'attachment', 'Schaltplan.pdf', T(9, 20, 8), false),
      ];
      const ptg = { key: 'p', title: 'Beispielprojekt', project: true };
      const projExtra = { onJump() {}, clearedText: (g) => `Die Liste wurde geleert: ${g}` };
      const five = make({ steps: pSteps, current: 4 }, ptg, 'height:420px', projExtra);
      force(five.host.querySelectorAll('.h-row')[1], 'hover');
      const six = make({ steps: [], current: 0, cleared: 'Schema angehoben' }, ptg, 'height:240px', projExtra);
      body.append(row(
        sample('Projektmodus (Editor): Symbol je Objektart, Uhrzeit, Sprung-Symbol (.h-jump) nur in der Zeile unter der Maus, ein Schritt wiederholbar; Objekt als Tooltip, einfacher Klick geht nach 250 ms bis dorthin, Doppelklick oder Sprung-Symbol springt nur', frame('sg-flex', '', five.aside)),
        sample('Projektmodus: Liste geleert (Hinweis .hist-hint mit Grund) und Leertext „Noch keine Änderungen an diesem Projekt.“', frame('sg-flex', '', six.aside))));
      body.append(row(
        sample('Leerzustand: Gerät ohne Änderungen', frame('sg-flex', '', three.aside)),
        sample('Leerzustand: kein Gerät', frame('sg-flex', '', four.aside))));
    } },

  { name: 'ops-panel', group: 'Bereiche', title: 'Operationen (Seitenleiste)', css: 'src/shared/design/components/ops-panel.css', api: 'ops-panel.js: createOpsPanel(host, { ops, project?, badges? }) → { update, destroy }; ops = createProgramOps (program-ops.js): state(scope), subscribe(fn), cancelJob(key), cancelAll(), dismiss(key), clearHistory(), useSerial(key, { all }), answer(key, yes) (Rückfrage vor dem Vollladen; Zeile mit question { kind, device, project, until }), open(key) (Ergebnis erneut öffnen, Eintrag mit canOpen: Geräteinfo)',
    intro: 'Abschnitt „Operationen“ der Seitenleiste (nur Editor mit Projekt): Kopf mit rotem Symbol (ungesehener Fehler), gelbem Symbol (Rückfrage wartet auf Antwort) und Zahl offener Aufträge; Reiter „Laufend“/„Fertig“; je Auftrag eine Karte mit farbiger Kante, einem Zustandssymbol am Titel, Fortschrittsleiste, genau einem Statustext (reiner Text) und „Start · Dauer“; Rückfrage mit Kästchen vor dem gerahmten Knopf; Fußzeile „Alle abbrechen“ bzw. „Liste leeren“. Abgeschlossene Läufe mit gespeichertem Ergebnis (Geräteinfo, Typ-Symbol i) tragen den Knopf „Ergebnis öffnen“ vor dem Aufklappen, Doppelklick öffnet ebenso. Beispieldaten erfunden.',
    build(body) {
      const T = (h, m, s) => new Date(2026, 9, 31, h, m, s).getTime();
      const fake = (s) => ({ state: () => s, subscribe: () => () => {}, cancel() {}, cancelAll() {}, cancelJob() {}, cancelQueued() {}, dismiss() {}, clearHistory() {}, useSerial() {}, answer() {}, open() {} });
      const run = (key, label, kindText, status, text, fraction, extra = {}) => ({ type: kindText.startsWith('Physikalische') ? 'ia' : kindText.includes('Part') ? 'partial' : 'full', connection: { kind: 'tunnel', ia: '1.1.250' }, key, deviceId: key, label, kindText, status, text, fraction, start: T(9, 44, 5), end: T(9, 45, 40), waiting: false, serialOffer: false, serialAll: false, queued: false, ...extra });
      const hist = [
        { key: 'h1', state: 'error', type: 'full', kindText: 'Programmieren(Appl.)', label: '1.1.7 Testgerät B', text: 'Gerät antwortet nicht', hint: 'Partielles Programmieren war nicht möglich, es wurde vollständig geladen.', fraction: 0.4, at: 'Herunterladen', start: T(9, 40, 31), end: T(9, 41, 12), connection: { kind: 'tunnel', ia: '1.1.250' } },
        { key: 'h2', state: 'cancelled', type: 'partial', kindText: 'Programmieren(Part.)', label: '1.1.6 Testgerät A', text: 'Abgebrochen', fraction: 0.2, at: 'Programmiermodus prüfen', start: T(9, 37, 50), end: T(9, 38, 5), connection: { kind: 'routing', ia: '1.1.251' } },
        { key: 'h3', state: 'done', type: 'full', kindText: 'Programmieren(Appl.)', label: '1.1.5 Testgerät C', text: 'Abgeschlossen', fraction: 1, start: T(9, 29, 40), end: T(9, 30, 51), connection: { kind: 'tunnel', ia: '1.1.250' } },
        { key: 'h5', state: 'done', type: 'info', canOpen: true, kindText: 'Geräteinfo', label: '1.0.253 Alarmanlage', text: 'Abgeschlossen', fraction: 1, start: T(9, 25, 10), end: T(9, 25, 19), connection: { kind: 'tunnel', ia: '1.1.250' } },
        { key: 'h4', state: 'skipped', type: 'restart', kindText: 'Neustart', label: '1.1.4 Testgerät D', text: 'Übersprungen', fraction: 0, start: null, end: null },
      ];
      const make = (s, tab, open = true) => {
        const host = el('div', 'sg-ops-host');
        const badges = el('span', 'ops-badges');
        const sb = sidebar([{ id: 'ops', icon: 'play-outline', title: 'Operationen', open, fill: (b) => b.append(host) }], open ? 'height:460px' : '');
        sb.aside.querySelector('.acc-toggle').append(badges);
        createOpsPanel(host, { ops: fake(s), badges });
        if (tab === 'history') host.querySelector('[data-tab="history"]').click();
        return { ...sb, host };
      };
      const active = make({ running: true, history: [], rows: [
        run('b', '1.1.6 Testgerät A', 'Physikalische Adresse', 'ask', 'Programmiertaste drücken', 0, { waiting: true, serialOffer: true, serialAll: true }),
        run('e', '1.1.8 Testgerät E', 'Programmieren(Appl.)', 'error', 'Gerät antwortet nicht', 0.4, { start: T(9, 43, 10), end: T(9, 43, 50) }),
        run('a', '1.1.5 Testgerät C', 'Programmieren(Appl.)', 'running', 'Herunterladen', 0.42),
        run('c', '1.1.7 Testgerät B', 'Programmieren(Part.)', 'queued', 'Wartet', 0, { queued: true, start: null }),
      ] }, 'active');
      active.host.querySelector('.ops-job.is-running').click();
      force(active.host.querySelectorAll('.ops-cancel')[0], 'focus-visible');
      const history = make({ running: false, rows: [], history: hist }, 'history');
      history.host.querySelector('.ops-job.is-fin').click();
      force(history.host.querySelector('.ops-tab:not(.active)'), 'hover');
      const ask = (device, until) => make({ running: true, history: [], rows: [run('q', '1.1.9 Testgerät F', 'Programmieren(Appl.)', 'ask', 'Wartet auf Antwort', 0, { question: { kind: 'fullDownload', device, project: 'Beispiel Schaltaktor/2.2', until } })] }, 'active');
      const askFull = ask('Entladen', Date.now() + 10000);
      const askApp = ask('Applikation 00FA-AF01-02', null);
      const emptyA = make({ running: false, rows: [], history: [] }, 'active');
      const emptyH = make({ running: false, rows: [], history: [] }, 'history');
      const closed = make({ running: true, history: [], rows: [run('b', '1.1.6 Testgerät A', 'Physikalische Adresse', 'ask', 'Wartet auf Antwort', 0, { question: { kind: 'fullDownload', device: 'Entladen', project: 'Beispiel Schaltaktor/2.2', until: null } }), run('e', '1.1.8 Testgerät E', 'Programmieren(Appl.)', 'error', 'Gerät antwortet nicht', 0.4)] }, 'active', false);
      try { globalThis.localStorage?.removeItem('openknx.ops.unseenError'); } catch { }
      body.append(row(
        sample('Reiter „Laufend“ von oben: Warten auf die Programmiertaste (blau, Infokasten mit Kästchen und Knopf), Fehler (rot, ✕ schiebt nach „Verlauf“), läuft (blau, aufgeklappt: Verbindung, Start, Stop), wartend (grau); Tastaturfokus am ✕ der ersten Karte', frame('sg-flex', '', active.aside)),
        sample('Reiter „Verlauf“: Fehler aufgeklappt (Verbindung, Abbruch bei, Hinweis), abgebrochen, erfolgreich, übersprungen; inaktiver Reiter unter der Maus', frame('sg-flex', '', history.aside))));
      body.append(row(
        sample('Rückfrage vor dem Überschreiben (Karte gelb) wie der Dialog der ETS6: Wortlaut, Zeilen Gerät („Entladen“) und Projekt, Standardknopf „Ja [10s]“ (Akzentrahmen) mit herunterzählendem Zähler (Takt 250 ms, bleibt bei „Ja [0s]“ stehen) und Nein', frame('sg-flex', '', askFull.aside)),
        sample('Rückfrage, Zeile Gerät mit der Kennung der geladenen Applikation, Server ohne Restzeit: Standardknopf „Ja“ ohne Zähler', frame('sg-flex', '', askApp.aside))));
      body.append(row(
        sample('Leerzustand „Laufend“ (Fußzeilenknopf gesperrt)', frame('sg-flex', '', emptyA.aside)),
        sample('Leerzustand „Verlauf“ (Fußzeilenknopf gesperrt)', frame('sg-flex', '', emptyH.aside)),
        sample('Zugeklappter Kopf: rotes Symbol (Fehler passiert), gelbes Symbol (wartet auf Eingabe), Zahl offener Aufträge blau', frame('sg-flex', '', closed.aside))));
    } },

  { name: 'undo-flash', group: 'Bereiche', title: 'Hervorhebung nach Rückgängig/Wiederholen', css: 'src/shared/design/components/undo-flash.css', api: 'undo-flash.js: createUndoFlash({ duration, reduced, smooth }) → { show(target, { container, inset }), clear, active, destroy } · Klassen .is-undo-flash, .is-undo-flash-in, .is-undo-flash-still',
    intro: 'Ring um das betroffene Steuerelement (nie die Zeile): 1 px weißer Abstand + 2 px Akzentfarbe, hält bis 40 % von 1,5 s und blendet dann aus. In Grid-/Tabellenzellen liegt der Ring innen. Die Beispiele zeigen den Ring als stehenden Zustand (.is-undo-flash-still, wie bei „Bewegung reduzieren“), damit er sichtbar bleibt; im Produkt läuft die Animation. Daneben der Tastaturfokus: nur der Rand des Felds wird akzentfarben, ohne weißen Abstand.',
    build(body) {
      const input = (value) => el('input', 'ui-input', { type: 'text', value, style: 'width:180px' });
      const ring = (node, inset = false) => { node.classList.add('is-undo-flash', 'is-undo-flash-still'); if (inset) node.classList.add('is-undo-flash-in'); return node; };
      const cell = (node) => { const c = el('div', 'grid-cell', { style: 'width:200px' }); c.append(node); return c; };
      const bg = 'padding:14px;background:var(--color-surface)';
      body.append(row(
        sample('normal (Textfeld)', frame('', bg, input('10 s'))),
        sample('Ring außen (.is-undo-flash)', frame('', bg, ring(input('10 s')))),
        sample('Tastaturfokus zum Vergleich: nur der Rand, kein weißer Abstand', frame('', bg, force(input('10 s'), 'focus-visible'))),
        sample('Ring innen in einer Grid-Zelle (.is-undo-flash-in)', frame('', bg, cell(ring(input('10 s'), true))))));
    } },

  { name: 'tooltip', group: 'Bereiche', title: 'Tooltip', css: 'src/shared/design/components/tooltip.css', api: 'tooltip.js: createTooltips({ doc, delay }) → { destroy() } (einmal je Werkzeug, fängt jedes title ab) · setTip(el, contentFn, { label, at }) – reicher Inhalt ohne title (at: element oder mouse; Attribut data-tooltip-at) · tipNode(content) · tipContentOf(el)',
    intro: 'Eigener Tooltip statt des nativen title (alle Werkzeuge): Fläche, 1 px Rand, Schatten, höchstens 360 px breit, Pfeil zum Element. Einfacher Text zeilenweise; reicher Inhalt mit Kopf (Symbol, Titel, Kürzel-Chip) und Key-Value-Tabelle (Schlüssel grau, Wert, Statuspunkt). Zwei Verankerungen: am Element mit Pfeil (Standard) oder am Mauszeiger ohne Pfeil (data-tooltip-at="mouse" für große Flächen). Die Beispiele sind feste Abbilder (das Programm positioniert den Tooltip unter dem Element, am Rand gespiegelt oder darüber).',
    build(body) {
      const still = (content, place = 'bottom') => {
        const n = tipNode(content);
        n.dataset.place = place;
        n.style.position = 'relative';
        n.style.display = 'inline-block';
        return n;
      };
      const bg = 'padding:16px 24px;background:var(--color-surface-panel)';
      body.append(row(
        sample('einfacher Text (title), mehrzeilig bei Zeilenumbruch', frame('', bg, still('Zurück\nAlt+Pfeil links'))),
        sample('Ansichts-Reiter: Symbol, Titel, Tabelle', frame('', bg, still({ title: 'Eigenheim [1]', icon: 'mdi-file-tree-outline', rows: [['Oben', 'Topologie – Linie 1.1'], ['Unten', 'Gruppenadressen – 1/2/3'], ['Teilung', 'übereinander']] }))),
        sample('Kennzeichen ETS6', frame('', bg, still({ title: 'ETS6', icon: 'mdi-file-document-outline', rows: [['Schema', '23'], ['ETS-Version', 'ab 6.2']] }))),
        sample('mit Kürzel-Chip und Statuspunkt, Pfeil unten (Tooltip über dem Element)', frame('', bg, still({ title: 'Kopieren', icon: 'mdi-content-copy', key: 'Strg+C', rows: [['Status', { text: 'programmiert', dot: 'ok' }], ['Zustand', { text: 'nicht geladen', dot: 'none' }]] }, 'top'))),
        sample('Aktionsliste (Trenner): links die Aktion, rechts die Bedienung als Chips – Taste als Kürzel-Chip, Geste mit Maus-Symbol', frame('', bg, still({ title: 'Trenner', icon: 'mdi-arrow-left-right', actions: [{ text: 'Verschieben', gesture: 'drag' }, { text: 'Verschieben (gemeinsam)', keys: 'shift', gesture: 'drag' }, { text: 'Standardgröße', gesture: 'dblclick' }] }))),
        sample('Verankerung „mouse“ (data-tooltip-at="mouse"): ohne Pfeil, 12 px rechts und 18 px unter dem Zeiger, folgt der Maus; hier lebendig – Fläche überfahren', frame('', bg, (() => {
          const area = el('div', '', { style: 'width:240px;height:80px;border:1px dashed var(--color-border);display:flex;align-items:center;justify-content:center', 'data-tooltip-at': 'mouse', title: '0x0042 = 0x1F (31)\nKanal A Helligkeit', text: 'große Fläche (Speicheransicht, Tabelle)' });
          return area;
        })())),
        sample('Verankerung „mouse“, Abbild (data-place=mouse: kein Pfeil)', frame('', bg, still({ title: '0x0042 = 0x1F (31)', rows: [['Parameter', 'Kanal A Helligkeit']] }, 'mouse')))));
    } },

  { name: 'help-pane', group: 'Bereiche', title: 'Kontexthilfe', css: 'src/shared/design/components/help-pane.css', api: 'help-pane.js: renderHelpPane(), helpContent() · core/markdown.js',
    intro: 'Fläche #f5f6f7, Oberkante 3 px #cccccc, Höhe ~254 px, Innenabstand 16/17 px, Überschrift 16 px normal, Text 12/16 px, Absatzabstand eine Zeile.',
    build(body) {
      const md = '# Anlaufzeit\nZeit nach einem Neustart, bevor das Gerät **Telegramme** sendet.\n\n- Wertebereich 0 … 65535 s\n- Standard 5 s\n\n> Tipp: bei vielen Geräten gestaffelt einstellen.';
      const rich = '# Überschrift 1\n## Überschrift 2\nAbsatz mit `Code` und einem [Verweis](#sg-help-pane).\n\n1. erster\n2. zweiter\n\n| Wert | Bedeutung |\n|---|---|\n| 0 | Aus |\n| 1 | Ein |\n\n```\nCodeblock\n```\n\n---\n\n> Zitat im Info-Stil';
      const pane = (content) => el('aside', 'help-pane', {},
        html('<header class="help-pane-head"><span class="mdi mdi-help-circle"></span><span class="help-pane-title">Kontexthilfe</span><button class="icon-btn" type="button"><span class="mdi mdi-close"></span></button></header>'),
        el('div', 'help-pane-body', {}, content));
      const box = (text) => { const b = el('div', 'help-body'); b.innerHTML = markdown(text); return b; };
      body.append(row(
        sample('Kontexthilfe unter der Parameterseite (Kopf ausgeblendet)', frame('', 'width:470px', pane(box(md)))),
        sample('Grundregeln .help-body (Markdown: Überschriften, Code, Liste, Tabelle, Zitat, Linie)', frame('sg-pad', 'width:470px', box(rich)))),
      sample('ohne Hilfe: Hinweis (props-empty) in der Kontexthilfe ausgeblendet', frame('', 'width:470px', (() => { const p = pane(emptyNote('Keine Hilfe in dieser Applikation')); p.style.height = '80px'; return p; })())));
    } },

  { name: 'splitter', group: 'Bereiche', title: 'Splitter', css: 'src/shared/design/components/splitter.css', api: 'splitter.js: createSplitter(pane, { key, edge, min, max, standard, snap, follow, followHint, onResize }) → { grip, restore, setSize, update, destroy }',
    intro: '5-px-Griff über dem Rand ohne eigenen Platz (negativer Rand); ziehen ändert die Größe (ganze Pixel), Doppelklick = Standard (gemerkt, sonst standard() bzw. CSS); snap() liefert Zielgrößen, auf die beim Ziehen im Abstand von höchstens 8 px eingerastet wird. Kanten right/left (Breite) und top (Höhe). Der Tooltip nennt bei followHint() = true zusätzlich „{Umschalt}+Ziehen: beide Trenner gemeinsam verschieben“ (geteilte Projektansicht). Hier ist der Griff zur Anschauung blau getönt.',
    build(body) {
      const left = el('div', 'sg-pane', { style: 'width:180px', text: 'Bereich (edge right)' });
      const rowFrame = frame('sg-flex sg-grips', 'width:470px;height:120px', left, el('div', 'sg-pane sg-pane--fill', { text: 'Inhalt' }));
      const bottom = el('div', 'sg-pane', { style: 'height:70px', text: 'Bereich (edge top)' });
      const colFrame = frame('sg-flex sg-flex--col sg-grips', 'width:470px;height:160px', el('div', 'sg-pane sg-pane--fill', { text: 'Inhalt' }), bottom);
      const rightPane = el('div', 'sg-pane', { style: 'width:180px', text: 'Bereich (edge left)' });
      const leftFrame = frame('sg-flex sg-grips', 'width:470px;height:120px', el('div', 'sg-pane sg-pane--fill', { text: 'Inhalt' }), rightPane);
      body.append(row(sample('rechts vom Bereich (Baum, Eigenschaften, Katalogbaum, Hexdump)', rowFrame), sample('oben (Kontexthilfe, unterer Bereich)', colFrame),
        sample('links vom Bereich (zweiter Bereich rechts bei vertikaler Teilung, Standard halbe Breite: standard())', leftFrame)));
      createSplitter(left, { key: 'tree', edge: 'right', min: 100, max: () => 380 });
      createSplitter(rightPane, { key: 'demo-left', edge: 'left', min: 100, max: () => 380, standard: () => 180 });
      createSplitter(bottom, { key: 'help', edge: 'top', min: 40, max: () => 130 });
    } },

  { name: 'active-area', group: 'Bereiche', title: 'Aktiver Bereich und Trenner', css: 'src/shared/design/components/active-area.css', api: 'region-mark.js: installRegionMark(), reapplyRegion(), regionSnapshot(), restoreRegion(desc), onRegionChange(cb); splitter.js: Option snap',
    intro: 'Der zuletzt bediente Bereich trägt .is-last-region: 2-px-Linie --color-accent oben (z-index 4). Zweifarbige Trenner schlank 4 px: --color-border 1 | --color-splitter-mid 2 | --color-border 1 (::before der .splitter; vor dem Eigenschaften-Panel letztes Pixel durchsichtig, Kontexthilfe einfarbig 3 px; die Linie liegt nur auf dem eigenen Platz des Griffs und dem Rand eines Nachbarn); der 5-px-Griff bleibt unsichtbar darüber. Beim Ziehen rastet die Größe über snap() auf Ziele im Abstand von höchstens 8 px ein.',
    build(body) {
      const marked = el('div', 'sg-pane is-last-region is-last-region--static', { style: 'width:180px', text: 'zuletzt bedient (.is-last-region)' });
      const rowFrame = frame('sg-flex', 'width:470px;height:120px', marked, el('div', 'sg-pane sg-pane--fill', { text: 'anderer Bereich' }));
      const lower = el('div', 'sg-pane is-last-region is-last-region--static', { style: 'height:70px', text: 'unten, zuletzt bedient' });
      const colFrame = frame('sg-flex sg-flex--col', 'width:470px;height:160px', el('div', 'sg-pane sg-pane--fill', { text: 'oben' }), el('div', 'splitter splitter--top'), lower);
      body.append(row(sample('Trenner senkrecht, links der markierte Bereich', rowFrame), sample('Trenner waagerecht, unten der markierte Bereich', colFrame)));
      createSplitter(marked, { key: 'demo-active-area', edge: 'right', min: 100, max: () => 380, snap: () => [180, 300] });
    } },

  { name: 'split-view', group: 'Bereiche', title: 'Geteilte Ansicht', css: 'src/shared/design/components/split-view.css', api: 'split-view.js: createSplitView(host, props) → { body, tree, tab, dir, select, render, setDir, update, destroy }',
    intro: 'Horizontal: unterer Bereich über die ganze Breite, Standardhöhe 250 px inkl. Oberkante 3 px #cccccc (darauf der Trenner). Vertikal (dir \'v\', Klappmenü „Vertikal (nebeneinander)“): zweiter Bereich rechts über die ganze Höhe, linke Kante 3 px #cccccc, Standardbreite halbe Breite, mindestens 300 px je Bereich; Reiterleisten und Pfadzeilen beider Bereiche auf gleicher Höhe. Reiterleiste wie die Geräte-Reiter, darunter eine Zeile wie oben: eigene Seitenliste (Parameterseiten bzw. Speichersegmente) | Inhalt; Speicher unten immer nebeneinander.',
    build(body) {
      const ctx = createDemoCtx({ render: () => view.render() });
      const pane = el('section', 'split-pane');
      const top = el('section', 'content', {}, el('p', 'empty', { text: 'Hauptbereich (oben)' }));
      body.append(sample('unten „Speicher“ mit eigener Segmentliste und gewähltem Byte 0x0005 (Cursor), Zähler-Badges an Kanälen/KOs', frame('sg-wide sg-flex sg-flex--col', 'height:330px', top, pane)));
      const view = createSplitView(pane, {
        tab: 'memory', maxHeight: () => 300,
        badge: (k) => (k === 'coms' ? 7 : k === 'channels' ? 3 : ''),
        renderTab(key, host) {
          const rerender = () => view.render();
          if (key !== 'memory') releaseMemory(host);
          ctx.renderTree('split');
          if (key === 'params') ctx.renderParamsContent(host, 'split');
          else if (key === 'coms') ctx.renderComsContent(host, { state: ctx.S.split, slot: 'split', search: '', rerender });
          else if (key === 'channels') ctx.renderChannelsContent(host, { state: ctx.S.split, search: '', rerender, onOpenPage: () => {} });
          else renderMemory(host, ctx.S.model, ctx.S.values, ctx.S.split.mem, rerender);
        },
      });
      ctx.splitTree = () => view.tree;
      const ctxV = createDemoCtx({ render: () => viewV.render() });
      const paneV = el('section', 'split-pane');
      const deviceV = el('div', 'device', {},
        deviceTabs('params'),
        el('div', 'device-titlebar', {}, el('div', 'device-title', { text: 'Musterseite › Kanal B: Schalten › Einstellungen' })),
        el('main', 'workspace', {}, el('div', 'device-main', {}, el('section', 'content', {}, el('p', 'empty', { text: 'Hauptbereich (links)' })))),
        paneV);
      body.append(sample('vertikal (dir: \'v\'): zweiter Bereich rechts, Breite 460 px (standardWidth) inkl. linker Kante 3 px, Reiterleisten und Pfadzeilen auf gleicher Höhe, unten „Parameter“ mit eigener Seitenliste', frame('sg-wide sg-flex', 'height:330px', deviceV)));
      const viewV = createSplitView(paneV, {
        tab: 'params', dir: 'v', standardWidth: () => 460, maxWidth: () => 600,
        badge: (k) => (k === 'coms' ? 7 : k === 'channels' ? 3 : ''),
        renderTab(key, host) {
          const rerender = () => viewV.render();
          if (key !== 'memory') releaseMemory(host);
          ctxV.renderTree('split');
          if (key === 'params') ctxV.renderParamsContent(host, 'split');
          else if (key === 'coms') ctxV.renderComsContent(host, { state: ctxV.S.split, slot: 'split', search: '', rerender });
          else if (key === 'channels') ctxV.renderChannelsContent(host, { state: ctxV.S.split, search: '', rerender, onOpenPage: () => {} });
          else renderMemory(host, ctxV.S.model, ctxV.S.values, ctxV.S.split.mem, rerender);
        },
      });
      ctxV.splitTree = () => viewV.tree;
      return () => { view.render(); viewV.render(); };
    } },

  { name: 'settings-view', group: 'Bereiche', title: 'Einstellungen', css: 'src/shared/design/components/settings-view.css', api: 'settings-view.js: renderSettingsView(host, ctx), loadSettings(), LANGUAGES · shell.js: Route #/settings[/<bereich>]',
    intro: 'Eigene Ansicht hinter dem Reiter „Einstellungen“ (Viewer und Editor): EINE bevorzugte Sprache (Oberfläche Deutsch/Englisch und Produktdaten), gespeichert in localStorage openknx.settings; Felder wie die Projekt-Eigenschaften.',
    build(body) {
      const view = (lang, state) => {
        const host = el('section', 'settings-host');
        renderSettingsView(host, { setStatus() {} });
        const select = host.querySelector('#settings-lang');
        host.querySelectorAll('.ui-sel[id]').forEach((s) => s.removeAttribute('id'));
        host.querySelectorAll('label[for]').forEach((l) => l.removeAttribute('for'));
        host.querySelectorAll('[data-section]').forEach((s) => s.removeAttribute('data-section'));
        if (lang) select.value = lang;
        if (state) force(select, state);
        return host;
      };
      body.append(row(
        sample('Standard „Automatisch (Sprache des Browsers)“', frame('sg-fixed', 'width:470px;height:300px', view(''))),
        sample('Gewählt „English“, Klappliste mit Fokus (Rahmen blau)', frame('sg-fixed', 'width:470px;height:300px', view('en-US', 'focus')))));
    } },

  { name: 'settings-keyring', group: 'Bereiche', title: 'Einstellungen: Karte „Schlüsselbund“', css: 'src/shared/design/components/settings-view.css', api: 'keyring-section.js: renderKeyringSection(ctx, { sectionHead }) · ctx.config.api.keyring (state, unlock, lock, setPassword, addInterface, setBackbone, remove, importFile, exportFile, reset)',
    intro: 'Karte im Bereich „Verbindungen“ der Einstellungen (Editor): gemeinsamer Schlüsselbund mit Tunnel-Zugängen und Backbone Key; Geheimnisse werden nie angezeigt. Zustände: kein Schlüsselbund · ohne Passwort (Warnhinweis) · gesperrt · entsperrt mit Einträgen · beschädigt (api als Attrappe).',
    build(body) {
      const sectionHead = (icon, title) => el('header', 'settings-section-head', {},
        el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('h3', 'settings-section-title', { text: title }));
      const base = { exists: true, damaged: false, protected: true, locked: false, restoredFromBak: false, backbone: null, interfaces: [] };
      const full = { ...base, backbone: { multicast: '224.0.23.12', hasKey: true }, interfaces: [
        { id: 'i1', host: '1.1.250', user: 1, tunnelIa: null, hasPassword: true, hasAuthCode: false },
        { id: 'i2', host: '1.1.250', user: 2, tunnelIa: '1.1.251', hasPassword: true, hasAuthCode: true }] };
      const card = (state, failure = null) => {
        const api = { state: async () => { if (failure) throw failure; return state; }, unlock: async () => {}, lock: async () => {}, setPassword: async () => {}, addInterface: async () => {}, setBackbone: async () => {},
          remove: async () => {}, importFile: async () => ({}), exportFile: async () => ({}), reset: async () => {} };
        const sec = renderKeyringSection({ config: { api: { keyring: api } }, setStatus() {} }, { sectionHead });
        sec.removeAttribute('data-section');
        return sec;
      };
      const shot = (caption, state) => sample(caption, frame('sg-fixed', 'width:760px', card(state)));
      body.append(
        row(shot('Kein Schlüsselbund: Hinweis, leere Liste, Aktionen', { ...base, exists: false, protected: false })),
        row(shot('Ohne Passwort: Warnhinweis (.is-warning), ein Zugang', { ...base, protected: false, interfaces: [full.interfaces[1]] })),
        row(shot('Gesperrt: nur Passwortfeld und „Entsperren“', { ...base, locked: true })),
        row(shot('Entsperrt: Backbone Key, Geräteverwaltung, Tunnel-Zugang; Aktionen mit „Sperren“', full)),
        row(shot('Beschädigt: Fehlerhinweis, nur „Neu beginnen“', { ...base, damaged: true, protected: false })),
        row(shot('Aus der Sicherung wiederhergestellt: zusätzlicher Warnhinweis (.is-warning) über der Liste', { ...base, restoredFromBak: true, interfaces: [full.interfaces[1]] })),
        row(sample('Fehler in der Karte: das Lesen des Stands scheitert, nur die Fehlerzeile (.is-error)', frame('sg-fixed', 'width:760px', card(null, new Error('Server-Antwort 500'))))));
    } },

  { name: 'settings-apdu-max', group: 'Bereiche', title: 'Einstellungen: Karte „Telegrammlänge (APDU)“', css: 'src/shared/design/components/settings-view.css', api: 'apdu-max-section.js: renderApduMaxSection(ctx, { sectionHead }) · ctx.config.api.apduMax (get, set)',
    intro: 'Karte im Bereich „Verbindungen“ der Einstellungen (Editor und Devices): Zahlenfeld „Maximale APDU-Länge“ mit ✕ (setzt auf die Vorgabe 239), Hinweis darunter. Zustände: Wert ≠ 239 (✕ sichtbar) · Vorgabe 239 (✕ gesperrt, unsichtbar) · noch nicht gelesen (Feld gesperrt) · Lesefehler (api als Attrappe).',
    build(body) {
      const sectionHead = (icon, title) => el('header', 'settings-section-head', {},
        el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('h3', 'settings-section-title', { text: title }));
      const card = (get) => {
        const api = { get, set: async (n) => ({ apduMax: n }) };
        const sec = renderApduMaxSection({ config: { api: { apduMax: api } }, setStatus() {} }, { sectionHead });
        sec.removeAttribute('data-section');
        sec.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        sec.querySelectorAll('label[for]').forEach((l) => l.removeAttribute('for'));
        return sec;
      };
      const shot = (caption, get) => sample(caption, frame('sg-fixed', 'width:470px', card(get)));
      body.append(
        row(shot('Wert 120: ✕ sichtbar', async () => ({ apduMax: 120 })),
          shot('Vorgabe 239: ✕ gesperrt und unsichtbar', async () => ({ apduMax: 239 }))),
        row(shot('Noch nicht gelesen: Feld und ✕ gesperrt', () => new Promise(() => {})),
          shot('Lesefehler: Feld bleibt gesperrt, Meldung in der Statuszeile', async () => { throw new Error('Server-Antwort 500'); })));
    } },

  { name: 'settings-master', group: 'Bereiche', title: 'Einstellungen: Karte „KNX-Master“', css: 'src/shared/design/components/settings-view.css', api: 'master-section.js: createMasterSection({ api, sectionHead, errorText, showError, purpose }) → { element, reload, destroy } · api.master (list, load, upload, download, remove)',
    intro: 'Karte im Bereich „Allgemein“ der Einstellungen (Editor und Virtual, EINST-13): Tabelle nur der vorhandenen KNX-Master, Leiste „Aus Internet laden ▾“ · „Hochladen“ · „Herunterladen“ · Trenner · „Entfernen“ bündig über der Tabelle, Kontextmenü (Rechtsklick auf Zeile oder freie Fläche), Zustandsspalte mit Balken nur beim Laden. Erfolg bleibt stumm, ein Fehler wäre ein Fehlerdialog (hier als rote Zeile unter der Karte, damit die Seite nicht blockiert). Bedienbar mit API-Attrappe (kein Server): Beispiel 1 lädt nach kurzer Wartezeit, Beispiel 2 scheitert beim Laden, Beispiel 3 hat noch keinen Master, Beispiel 4 zeigt den Erklärtext für Virtual.',
    build(body) {
      const sectionHead = (icon, title) => el('header', 'settings-section-head', {},
        el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('h3', 'settings-section-title', { text: title }));
      const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      const demoApi = (initial, { fail = false } = {}) => {
        const store = new Map([14, 20, 21, 22, 23].map((n) => [n, initial[n] ? { schema: n, present: true, ...initial[n] } : { schema: n, present: false }]));
        return {
          list: async () => ({ schemas: [...store.values()].map((x) => ({ ...x })), maxBytes: 4 * 1048576 }),
          async load(n) {
            await wait(1800);
            if (fail) throw new Error('Der Master von update.knx.org konnte nicht geladen werden (kein Internet).');
            const e = { schema: n, present: true, version: 100 + n * 7, size: 1100000 + n * 1000, fetchedAt: new Date().toISOString() };
            store.set(n, e);
            return { ...e };
          },
          async upload() { throw new Error('In der Musterseite lässt sich nichts hochladen.'); },
          async download(n) { return { blob: new Blob(['<!-- Attrappe -->'], { type: 'application/xml' }), name: `knx_master_${n}.xml` }; },
          async remove(n) { store.set(n, { schema: n, present: false }); },
        };
      };
      const card = (initial, opts = {}, purpose = 'editor') => {
        const status = el('p', 'settings-hint is-error', { hidden: '' });
        const sec = createMasterSection({ api: demoApi(initial, opts), sectionHead, purpose, showError: (text) => { status.textContent = text; status.hidden = false; } });
        sec.element.removeAttribute('data-section');
        return frame('sg-fixed', 'width:760px', sec.element, status);
      };
      const three = { 14: { version: 1747, size: 1042011, fetchedAt: '2026-10-14T09:12:00' }, 20: { version: 542, size: 1103737, fetchedAt: '2026-11-02T14:31:00' }, 21: { version: 378, size: 1106334, fetchedAt: '2026-09-18T08:05:00' } };
      body.append(
        row(sample('Drei Master vorhanden; „Aus Internet laden ▾“ oder Rechtsklick → Laden zeigt den Balken in der Zustandsspalte, Erfolg ohne Meldung', card(three))),
        row(sample('Laden scheitert (kein Internet): Fehlermeldung, der vorhandene Master bleibt', card(three, { fail: true }))),
        row(sample('Noch kein Master: leere Tabelle mit Hinweis, „Herunterladen“ und „Entfernen“ gesperrt', card({}))),
        row(sample('Erklärtext für Virtual (purpose: virtual)', card({ 23: three[20] }, {}, 'virtual'))));
    } },

  { name: 'number-spinner', group: 'Bereiche', title: 'Zahl mit Spinner (jedes Zahlenfeld, BED-26)', css: 'src/shared/design/components/controls.css', api: 'number-spinner.js: numberSpinner({ id, value, min, max, step, skip, integer, extra, disabled }) → { element, input, up, down, sync, setRange, set }',
    intro: 'Baustein für JEDES Zahlenfeld (BED-26, nie das native Zahlenfeld des Browsers): Rahmen .ui-updown mit rechtsbündiger Zahl, optionalem Knopf (✕ auf Vorgabe, .project-clear) und ▲▼ rechts innen. Pfeile, Pfeiltasten und Mausrad (nur mit Fokus) ändern um einen Schritt, am Anschlag ist der Pfeil gesperrt; skip überspringt eine ungültige Lücke (1–14).',
    build(body) {
      const spin = (caption, opts, w = 96) => sample(caption, el('div', '', { style: `width:${w}px` }, numberSpinner(opts).element));
      const clear = () => el('button', 'project-clear', { type: 'button', tabindex: '-1', title: 'Auf Vorgabe zurücksetzen' }, el('span', 'mdi mdi-close', { 'aria-hidden': 'true' }));
      body.append(
        row(spin('Normal (0–254)', { value: 120, min: 0, max: 254 }), spin('Am Maximum: ▲ gesperrt', { value: 254, min: 0, max: 254 }), spin('Am Minimum: ▼ gesperrt', { value: 0, min: 0, max: 254 })),
        row(spin('Mit ✕ links der Pfeile', { value: 120, min: 0, max: 254, extra: clear() }), spin('Lücke 1–14 (▲ von 0 auf 15)', { value: 0, min: 0, max: 254, skip: [1, 14] }), spin('Gesperrt', { value: 5, min: 0, max: 9, disabled: true })),
        row(spin('Dezimalzahl, Schritt 0,1', { value: '0.5', min: 0, max: 1, step: 0.1, integer: false })));
    } },

  { name: 'address-field', group: 'Bereiche', title: 'Adressfeld (Bereich/Linie, PFA-14)', css: 'src/shared/design/components/address-field.css', api: 'address-field.js: addressField({ prefix, suffix, id, value, min, max, commitDelay, disabled, boxClass, inputClass }) → { element, input, up, down, sync, flush, setRange, set, setInvalid(meldung) }',
    intro: 'Adressfeld für Bereichs- und Liniennummern: ein Rahmen wie die Zahl mit Spinner, fester Teil als grauer Text im Rahmen (Linie „1.[n]“, Hauptlinie „[n].0“), genau eine editierbare Nummer (1–15), Pfeile rechts, Pfeiltasten und Mausrad (nur mit Fokus). Feste Breite für den größten Fall; fester Teil und Nummer stehen als ein Text zentriert links der Pfeile („1.12“, „5.0“ am Stück). Klick auf den festen Teil setzt den Cursor in die Nummer. Fehler: der ganze Rahmen rot, Meldung als Tooltip. Keine inaktiven Teilfelder.',
    build(body) {
      const field = (caption, opts, invalid = '') => { const f = addressField({ commitDelay: 0, min: 1, max: 15, ...opts }); if (invalid) f.setInvalid(invalid); return sample(caption, frame('sg-pad', '', f.element)); };
      body.append(
        row(field('Linie unter Bereich 1: „1.[1]“', { value: 1, prefix: '1.' }), field('Linie zweistellig: „1.[12]“', { value: 12, prefix: '1.' }), field('Linie am Maximum: ▲ gesperrt', { value: 15, prefix: '1.' })),
        row(field('Hauptlinie: „[5].0“', { value: 5, suffix: '.0' }), field('Hauptlinie zweistellig: „[12].0“', { value: 12, suffix: '.0' }), field('Fehler: Rahmen rot, Tooltip „Linie 1.1 ist schon vergeben.“', { value: 1, prefix: '1.' }, 'Linie 1.1 ist schon vergeben.')));
    } },

  { name: 'hex-input', group: 'Parameterseite', title: 'Hex-Eingabefeld', css: 'src/shared/design/components/hex-input.css', api: 'hex-input.js: createHexInput({ length, min, max, value, inputClass, ariaLabel, onChange, onEnter }) → { element, value, state, message, setValue, focus, destroy }',
    intro: 'Eingabefeld für Oktette in Hex: Monospace, Leerzeichen je Oktett automatisch, Breite nach der Länge (3n−1 Zeichen) bzw. 160 px; ungültig nur als Rahmen und Hintergrund in Fehlerfarbe, die Meldung steht als Tooltip (keine Zeile darunter).',
    build(body) {
      const field = (caption, opts, text = null, extra = null) => {
        const h = createHexInput({ ariaLabel: caption, ...opts });
        if (text !== null) { h.element.value = text; h.element.dispatchEvent(new Event('input')); }
        extra?.(h.element);
        return sample(caption, frame('sg-pad', '', h.element));
      };
      const serial = (caption, value) => sample(caption, frame('sg-pad', '', createSerialInput({ ariaLabel: caption, value }).element));
      body.append(
        row(field('leer, ohne Länge: Platzhalter „z. B. 0C 1A“, 160 px', {}), field('leer, 3 Oktette: Platzhalter „00 00 00“, Breite nach der Länge', { length: 3 }), field('gültig: „0C 1A FF“', { length: 3 }, '0C1AFF')),
        row(field('ungültig: zu kurz („2 von 3 Oktetten“), Rahmen und Hintergrund in Fehlerfarbe', { length: 3 }, '0C1A'), field('ungültig: unvollständiges Oktett am Ende', {}, '0C1'), field('Fokus: Rahmen in Akzentfarbe', { length: 3 }, '0C1AFF', (i) => i.setAttribute('data-force', 'focus'))),
        row(field('deaktiviert', { length: 3 }, '0C1AFF', (i) => { i.disabled = true; }), field('im Gruppenmonitor: .dpt-field.dpt-hex (Höhe 24 px)', { length: 2, inputClass: 'dpt-field dpt-hex' }, '0C1A')),
        row(serial('Seriennummer leer: Platzhalter „0000:00000000“', null), serial('Seriennummer gültig: „00FA:12345678“', '00FA12345678'), serial('Seriennummer unvollständig: Rahmen und Hintergrund in Fehlerfarbe', '00FA123')));
    } },

  { name: 'start-view', group: 'Bereiche', title: 'Startseite des Viewers', css: 'src/shared/design/components/start-view.css', api: 'start-view.js: createStartView(ctx) → { render(host) } · shell.js: Route #/start, Reiter „Start“',
    intro: 'Empfang im OpenKNX Viewer (Reiter „Start“ ganz vorn): Begrüßung mit Logo, zwei weiße Karten „ETS-Projekt öffnen“ (nur im Arbeitsspeicher) und „Katalog“ (im Browser gespeichert) mit Erklärungen, Knöpfen und Zahlen – kein Import von Speicherabbildern (Nutzer 2026-10-23: nur im Reiter „Speicher“ eines Geräts); die Karten stehen im Raster nebeneinander, in einem schmalen Fenster untereinander.',
    build(body) {
      const view = () => {
        const host = el('section', 'start-host');
        createStartView({
          view: 'start',
          config: { name: 'OpenKNX Viewer', api: { catalog: { list: async () => Array.from({ length: 27 }, (_, i) => ({ id: `p${i}` })) }, storage: { info: async () => ({ usage: 3 * 1048576 }) } } },
          catalog: { importFiles: async () => {} },
          openProjectPicker() {},
        }).render(host);
        return host;
      };
      const wide = view();
      force(wide.querySelector('.start-btn[data-action="catalog"]'), 'hover');
      const narrow = view();
      force(narrow.querySelector('.start-btn[data-action="open-project"]'), 'focus-visible');
      body.append(row(
        sample('breit: zwei Karten nebeneinander; „Zum Katalog“ unter der Maus, Zahlen „27 Produkte · ca. 3,0 MiB“', frame('sg-fixed sg-flex', 'width:966px;height:1010px', wide)),
        sample('schmal: Karten untereinander; „Projekt öffnen …“ mit Tastaturfokus (gepunkteter Rahmen)', frame('sg-fixed sg-flex', 'width:466px;height:1480px', narrow))));
    } },

  { name: 'side-nav', group: 'Navigation', title: 'Ansichtsrahmen mit Menü (Einstellungen, Diagnose)', css: 'src/shared/design/components/side-nav.css', api: 'side-nav.js: createViewFrame({ icon, title, items, selected, onSelect, tools, cls }) → { element, main, toolbar, select(id), destroy() }',
    intro: 'Rahmen eigener Ansichten im Format des Katalogs: Kopfzeile mit Symbol und Name der Ansicht links (Breite des Menüs) und den Werkzeugen rechts, darunter das Menü links (Zeilen wie der Katalogbaum, gewählt hinterlegt; Breite per Trenner änderbar und gemerkt) und der Inhalt rechts. Keine Überschrift im Inhalt. Klick bzw. Pfeil hoch/runter, Pos1/Ende wählen.',
    build(body) {
      const view = (icon, title, items, selected, tools = []) => {
        const f = createViewFrame({ icon, title, items, selected, tools });
        f.main.append(el('p', 'diag-empty', { text: 'Inhalt des gewählten Bereichs' }));
        return frame('sg-fixed sg-flex', 'width:620px;height:180px', f.element);
      };
      const btn = (icon, text) => el('button', 'tool-btn', { type: 'button' }, el('span', `mdi mdi-${icon}`), el('span', '', { text }));
      body.append(row(
        sample('Einstellungen: „Allgemein“ gewählt, ohne Werkzeuge', view('cog-outline', 'Einstellungen', [{ id: 'general', icon: 'cog-outline', title: 'Allgemein' }, { id: 'connections', icon: 'ethernet-cable', title: 'Verbindungen' }], 'general')),
        sample('Diagnose: „Gruppenmonitor“ mit Werkzeugen', view('stethoscope', 'Diagnose', [{ id: 'groupmonitor', icon: 'format-list-text', title: 'Gruppenmonitor' }], 'groupmonitor', [btn('play', 'Start'), btn('delete-sweep-outline', 'Leeren')]))));
    } },

  { name: 'dpt-input', group: 'Parameterseite', title: 'Wert passend zum Datenpunkttyp', css: 'src/shared/design/components/dpt-input.css', api: 'dpt-input.js: createDptInput({ dpt, values, onEnter, unitInside }) → { element, update, read(), focus(), destroy() }',
    intro: 'Eingabe eines Werts je Datenpunkttyp wie das Feld „Wert“ im Gruppenmonitor der ETS6: Auswahlliste mit den Werttexten der knx_master, Schieberegler für Dimmen, Wochentag + Uhrzeit, Datum, Szene, Farbe (RGB, xyY, RGBW, relative Farbtypen mit Kontrollkästchen „gültig“), Zahl mit Einheit, sonst Hex-Oktette.',
    build(body) {
      const one = (title, dpt, values = null, width = 420) => sample(title, frame('sg-fixed', `width:${width}px;height:40px`, createDptInput({ dpt, values }).element));
      body.append(row(
        one('1.001 mit Werttexten der knx_master', 'DPST-1-1', [{ value: 0, text: 'Off' }, { value: 1, text: 'On' }]),
        one('2.001 Priorität', 'DPST-2-1'),
        one('3.007 Dimmen', 'DPST-3-7'),
        one('5.001 Prozent', 'DPST-5-1'),
        one('9.001 Temperatur', 'DPST-9-1'),
        one('18.001 Szenensteuerung', 'DPST-18-1'),
        one('232.600 RGB', 'DPST-232-600'),
        one('242.600 xyY', 'DPST-242-600', null, 640),
        one('243.600 Übergang xyY', 'DPST-243-600', null, 640),
        one('249.600 Farbtemperatur-Übergang', 'DPST-249-600', null, 640),
        one('250.600 Farbtemperatur/Helligkeit relativ', 'DPST-250-600', null, 640),
        one('251.600 RGBW', 'DPST-251-600', null, 640),
        one('252.600 RGBW relativ', 'DPST-252-600', null, 640),
        one('253.600 xyY relativ', 'DPST-253-600', null, 640),
        one('254.600 RGB relativ', 'DPST-254-600', null, 640),
        one('Haupttyp 1.* → Hex', 'DPT-1')));
    } },

  { name: 'diagnostics-view', group: 'Bereiche', title: 'Diagnose – Gruppenmonitor, Busmonitor, Linien-Scan (nur Editor)', css: 'src/shared/design/components/diagnostics-view.css', api: 'diagnostics-view.js: createDiagnosticsView(ctx) → { render(host), props(tab), … } · shell.js: Route #/diagnostics[/<bereich>] · api.diagnostics.monitor / .busmonitor (src/editor/server/knxip/bus.js)',
    intro: 'Eigene Ansicht hinter dem Reiter „Diagnose“ (nur Editor): links das Seitenmenü, rechts Werkzeugleiste (Start/Stopp, Leeren, Projekt für Namen und Datentypen, Filter, Verbindungszustand), Telegrammtabelle wie der Gruppenmonitor der ETS6 (gesendete Telegramme „zum Bus“ abgesetzt) und oben der Sende-Bereich als Liste (je Zeile Gruppenadresse, Datenpunkttyp, Senden (Wert mit Einheit im Rahmen, dahinter der Senden-Knopf; bei 1.x die Wertknöpfe, bei Datentypen mit direkten Werten ein ▾ am Stift), Empfangen (mit dem Lesen-Knopf dahinter), Reihen „+“ und Papierkorb rechtsbündig; Zeilen per „+“ einfügen). Ohne Projekt nur Rohdaten. Dazu der Busmonitor (Menü links): alle Rahmen des Busses inkl. Bestätigungen ACK/NAK/BUSY und Fehlerflags, ohne Sende-Bereich.',
    build(body) {
      const status = { running: true, connected: true, connection: { key: 'tunnel:10.13.4.22:3671', kind: 'tunnel', name: 'OpenKNX: IP-Router (Dev)', ia: '1.0.240' }, error: null };
      const tg = (id, dir, service, src, dst, data, small = false) => ({ id, time: '2026-10-22T14:22:1' + id + '.490Z', dir, kind: dir === 'out' ? 'con' : 'ind', src, dst, group: true,
        prio: 'low', hops: 6, repeat: false, service, apci: service === 'read' ? 0 : service === 'response' ? 0x40 : 0x80, data, small, raw: '' });
      const telegrams = [tg(1, 'in', 'write', 0x100b, 0x711f, [0x0c, 0xe1]), tg(2, 'in', 'read', 0x10d3, 0x103d, []), tg(3, 'in', 'response', 0x10e8, 0x103d, [1], true),
        tg(4, 'out', 'write', 0x10f0, 0x0101, [1], true), tg(5, 'in', 'write', 0x10fc, 0x70c7, [0x45, 0x63, 0x20, 0x00])];
      const project = { groupAddresses: { style: 'ThreeLevel', mains: [{ address: 0, middles: [{ address: 1, addresses: [{ address: 1, name: 'Licht Küche', dpt: 'DPST-1-1' }] }] },
        { address: 2, middles: [{ address: 0, addresses: [{ address: 61, name: 'Fenster Bad', dpt: 'DPST-1-19' }] }] },
        { address: 14, middles: [{ address: 0, addresses: [{ address: 199, name: 'Zähler Takt', dpt: null }] }, { address: 1, addresses: [{ address: 31, name: 'Temperatur Wohnen', dpt: 'DPST-9-1' }] }] }] },
        devices: [{ address: '1.0.11', name: 'Wetterstation' }, { address: '1.0.240', name: 'OpenKNX: IP-Router (Dev)' }] };
      const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, String(x)), removeItem: (k) => m.delete(k) }; };
      const seedMonitor = (v, id, list, lastId) => { const m = v.core.get(id); m.status = status; m.lastId = lastId; for (const x of list) m.telegrams.push(x); };
      const view = (seed, withProject) => {
        const host = el('section', 'diag-host');
        const api = { status: async () => ({ ...status, lastId: 5, telegrams: [] }), start: async () => status, stop: async () => status, clear: async () => status, send: async () => ({ ok: true }) };
        const v = createDiagnosticsView({ config: { api: { diagnostics: { monitor: api }, projects: { get: async () => project } } }, renderProps() {}, setStatus() {},
          monitorProjects: () => (withProject ? [{ id: 'p', name: 'Eigenheim' }] : []), activeProjectId: () => 'p' }, { storage: memStorage() });
        seedMonitor(v, 'group', telegrams, 5);
        Object.assign(v.state, { ...seed }, withProject ? { project: 'p', projectChosen: true } : { project: '' });
        if (withProject) v.state.names = monitorNames(project);
        v.render(host);
        host.querySelectorAll('[id]:not(.diag-ga):not(.diag-dpt)').forEach((x) => x.removeAttribute('id'));
        host.querySelectorAll('label[for]').forEach((x) => x.removeAttribute('for'));
        host.querySelectorAll('[data-section]').forEach((x) => x.removeAttribute('data-section'));
        return host;
      };
      const fcs = (b) => [...b, (~b.reduce((x, y) => x ^ y, 0)) & 0xff];
      const busEntry = (id, frame, st = 0) => ({ id, time: '2026-10-22T14:22:1' + id + '.490Z', dir: 'in', ...busmonTelegram(Uint8Array.from([0x2b, 0x07, 0x03, 0x01, st, 0x04, 0x02, 0x00, 0x10 + id, ...frame])) });
      const busTelegrams = [busEntry(1, fcs([0xbc, 0x10, 0x0b, 0x71, 0x1f, 0xe3, 0x00, 0x80, 0x0c, 0xe1])), busEntry(2, [0xcc]),
        busEntry(3, fcs([0xb4, 0x10, 0x0b, 0x11, 0x05, 0x61, 0x43, 0x00])), busEntry(4, [0x0c]), busEntry(5, fcs([0x9c, 0x10, 0x0b, 0x71, 0x1f, 0xe3, 0x00, 0x80, 0x0c, 0xe1]), 0x20),
        busEntry(6, [0xc0])];
      const busView = () => {
        const host = el('section', 'diag-host');
        const api = { status: async () => ({ ...status, mode: 'busmon', lastId: 6, telegrams: [] }), start: async () => status, stop: async () => status, clear: async () => status };
        const v = createDiagnosticsView({ config: { api: { diagnostics: { busmonitor: api, monitor: api }, projects: { get: async () => project } } }, renderProps() {}, setStatus() {},
          monitorProjects: () => [{ id: 'p', name: 'Eigenheim' }], activeProjectId: () => 'p' }, { storage: memStorage() });
        v.switchArea('busmonitor');
        seedMonitor(v, 'busmon', busTelegrams, 6);
        Object.assign(v.state, { sel: 1, project: 'p', projectChosen: true, names: monitorNames(project) });
        v.render(host);
        host.querySelectorAll('[id]:not(.diag-ga):not(.diag-dpt)').forEach((x) => x.removeAttribute('id'));
        host.querySelectorAll('label[for]').forEach((x) => x.removeAttribute('for'));
        host.querySelectorAll('[data-section]').forEach((x) => x.removeAttribute('data-section'));
        return host;
      };
      const monBar = (ic, text, cls) => el('div', 'view-frame diag-frame', { style: 'width:760px;height:auto' },
        el('div', 'cat-toolbar', {},
          el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-play'), el('span', '', { text: 'Start' })),
          el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-delete-outline'), el('span', '', { text: 'Leeren' })),
          el('span', 'spacer'),
          el('div', 'search-box', {}, el('input', '', { type: 'text', placeholder: 'Suchen' })),
          el('span', 'tool-sep'),
          el('span', 'diag-conn-host', {},
            el('div', 'ui-sel tool-select conn-sel monitor-conn-sel ' + cls, { role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Schnittstelle' },
              el('span', 'ui-sel-body', {}, el('span', 'mdi conn-ic mdi-' + ic, { 'aria-hidden': 'true' }), el('span', 'ui-sel-text', { text }))))));
      body.append(row(
        sample('mit Projekt „Eigenheim“: Namen, Datentypen, Werte; Telegramm 4 gesendet („zum Bus“), Telegramm 1 gewählt', frame('sg-fixed sg-flex', 'width:980px;height:300px', view({ sel: 1 }, true))),
        sample('ohne Projekt: Rohdaten', frame('sg-fixed sg-flex', 'width:980px;height:300px', view({}, false)))),
      row(sample('Busmonitor: Rahmen 1 mit ACK, 3 mit NAK, 5 mit Paritätsfehler (rot), Rahmen 6 = BUSY; Rahmen 1 gewählt; Zeitstempel und Rahmen ausgeblendet', frame('sg-fixed sg-flex', 'width:980px;height:300px', busView()))),
      row(sample('Schnittstelle je Monitor (nur Editor, letztes Element der Leiste, 200 px, Höhe 24 px = Suchfeld): Automatisch verbunden (st-on, grün) · in Benutzung (st-busy, lan-pending, Akzentfarbe) · nicht verbunden (st-idle, grau) · gestört (st-err, rot) · eigene Wahl verbunden · eigene Wahl nicht verfügbar, Automatisch gilt (is-auto, kursiv) · keine Verbindung (is-none, auto-fix, grau-kursiv)', frame('sg-wide', '',
        ...[['lan-connect', 'Automatisch', 'st-on', false], ['lan-pending', 'Automatisch', 'st-busy', false], ['lan-connect', 'Automatisch', 'st-idle', false], ['lan-disconnect', 'Automatisch', 'st-err', false],
          ['lan-connect', 'OpenKNX: IP-Router (Dev)', 'st-on', false], ['lan-connect', 'OpenKNX: IP-Router (Dev)', 'st-on is-auto', true], ['auto-fix', 'Automatisch', 'is-none', true]].map(([ic, text, cls, bus]) => monBar(ic, text, cls, bus)))),
        sample('Menü im Gruppenmonitor: oben „Automatisch“, Schnittstelle im Busmonitor-Modus gesperrt „(Busmonitor)“ (is-disabled, Haken bleibt, Tooltip „Die Schnittstelle ist im Busmonitor-Modus.“), Routing nie gesperrt', frame('sg-wide sg-fixed', 'height:190px',
          el('div', 'tool-menu tool-menu-split', { role: 'menu', style: 'position:static;display:inline-block' },
            ...[['auto-fix', 'Automatisch', '', ''], ['lan-connect', 'OpenKNX: IP-Router (Dev) (Busmonitor)', 'is-disabled', 'Die Schnittstelle ist im Busmonitor-Modus.'], ['lan-connect', 'KNX-USB-Tunnel 192.168.1.20', '', ''], ['lan-connect', 'Routing 224.0.23.12', '', '']].map(([ic, text, cls, tip]) =>
              el('div', 'tool-menu-item ' + cls, { role: 'menuitemradio', title: tip }, el('span', 'tool-menu-check mdi' + (text.includes('(Busmonitor)') ? ' mdi-check' : '')), el('span', 'tool-menu-icon mdi mdi-' + ic), text))))),
        sample('Menü im Busmonitor: Tunnel eines Routers gesperrt „(Router – kein Busmonitor)“ (is-disabled, gedämpft, Tooltip „Ein Router unterstützt keinen Busmonitor.“), Interface und Routing wählbar', frame('sg-wide sg-fixed', 'height:170px',
          el('div', 'tool-menu tool-menu-split', { role: 'menu', style: 'position:static;display:inline-block' },
            ...[['auto-fix', 'Automatisch', ''], ['lan-connect', 'Enertex IP-Router (Router – kein Busmonitor)', 'is-disabled'], ['lan-connect', 'KNX-USB-Tunnel 192.168.1.20', ''], ['lan-connect', 'Routing 224.0.23.12', '']].map(([ic, text, cls]) =>
              el('div', 'tool-menu-item ' + cls, { role: 'menuitemradio', title: cls ? 'Ein Router unterstützt keinen Busmonitor.' : '' }, el('span', 'tool-menu-check mdi'), el('span', 'tool-menu-icon mdi mdi-' + ic), text)))))));
    } },

  { name: 'row-progress', group: 'Tabellen', title: 'Zeilen-Fortschritt (Zustandszelle, Auswahlspalte)', css: 'src/shared/design/components/row-progress.css', api: 'row-progress.js: createProgressItem(steps) · setProgressStep(item, id, { state, text, progress }) · finishProgressItem(item, { state, text, warn }) · progressState/-Fraction/-Text · rowProgress(item) → Zelle · Verwendung: device-page.js / device-info.js (Zelle „Zustand“), reconstruct-dialog.js (Zustandsobjekte); line-scan-view.js: Auswahlspalte (Kästchen + Gerätesymbol)',
    intro: 'Fortschritt eines mehrstufigen Ablaufs in einer Zelle (Nutzervorgabe 2026-10-22): Balken (Anteil erledigter Schritte) + Zustandssymbol + kurzer Text; Fehlertext rot, voller Wortlaut und alle Schritte im Tooltip. Die Tabelle des Linien-Scans zeigt keinen Fortschritt mehr (DIAG-39); die Zelle steht heute als „Zustand“ auf der Seite „Gerät“ und in der Geräteinfo, die Läufe zeigt der Dialog „Rekonstruktion“. Dazu die Auswahlspalte des Linien-Scans (Kästchen + Gerätesymbol, Kopf = alle/keine); fertig mit Hinweis (`finishProgressItem(…, { warn: true })`, `.is-warn`, gelb statt grün, kein Fehler). Eigener Entwurf.',
    build(body) {
      const steps = [{ id: 'catalog', label: 'Produktdaten übernehmen' }, { id: 'device', label: 'Gerät anlegen' }];
      const make = (fn) => fn(createProgressItem(steps));
      const items = [
        ['1.1.5', 'Zähler (Z-1)', null],
        ['1.1.6', 'Aktor global (S-9)', make((i) => i)],
        ['1.1.7', 'Aktor global (S-9)', make((i) => setProgressStep(i, 'catalog', { state: 'running' }))],
        ['1.1.8', 'Zähler (Z-1)', make((i) => { setProgressStep(i, 'catalog', { state: 'ok', text: 'Produktdaten übernommen' }); return setProgressStep(i, 'device', { state: 'running' }); })],
        ['1.1.9', 'Zähler (Z-1)', make((i) => { setProgressStep(i, 'catalog', { state: 'ok', text: 'Produktdaten übernommen' }); return setProgressStep(i, 'device', { state: 'ok', text: 'Gerät angelegt' }); })],
        ['1.1.10', 'Zähler (Z-1)', make((i) => setProgressStep(i, 'device', { state: 'error', text: 'Die physikalische Adresse 1.1.10 ist bereits vergeben (Gerät „Taster“).' }))],
        ['1.1.11', '', finishProgressItem(createProgressItem([]), { state: 'skipped', text: 'Übersprungen – schon im Projekt' })],
        ['1.1.12', 'Zähler (Z-1)', finishProgressItem(createProgressItem(steps), { state: 'cancelled' })],
        ['1.1.13', 'Dimmer 4fach (D-4)', null],
        ['1.1.14', 'Zähler (Z-1)', finishProgressItem(createProgressItem(steps), { state: 'ok', text: '13 Parameter, 4 Gruppenadressen, 6 Verknüpfungen übernommen – Parameter trotz fehlender Rekonstruierbarkeit übernommen – vom Hersteller nicht vorgesehen', warn: true })],
      ];
      const host = el('section', 'content', { style: 'height:340px' });
      const pickCell = (address, on, disabled) => {
        const cb = el('input', 'ui-checkbox', { type: 'checkbox', 'aria-label': 'Zum Rekonstruieren wählen' });
        cb.checked = on;
        cb.disabled = disabled;
        return el('span', 'pick-box', {}, cb, el('span', `mdi mdi-${DEVICE_ICON} is-device`, { 'aria-hidden': 'true' }));
      };
      createColumnTable(host, { storeKey: 'sg.cols.rowprogress', cls: 'data-table project-devices-table diag-table is-pick', lead: true, fitCells: true, items,
        columns: [{ key: 'address', title: 'Adresse', sample: '15.15.255' }, { key: 'product', title: 'Produkt', sample: 'Dimmer 4fach (D-4)' }, { key: 'progress', title: 'Fortschritt', minWidth: 330 }],
        row: ([address, product, item]) => ({ tr: el('tr', address === '1.1.7' ? 'selected' : ''), lead: pickCell(address, address !== '1.1.5' && address !== '1.1.13', address === '1.1.13'),
          cells: { address, product, progress: rowProgress(item) ?? '' } }) });
      const head = host.querySelector('thead th.lead');
      const all = el('input', 'ui-checkbox', { type: 'checkbox', 'aria-label': 'Alle wählen oder abwählen' });
      all.indeterminate = true;
      head?.append(el('span', 'pick-box', {}, all));
      force(host.querySelector('tbody tr:not(.selected)'), 'hover');
      body.append(sample('Auswahlspalte (.is-pick, z. B. Aufgaben unter „Erweitert“; Kopf-Kästchen unbestimmt; 1.1.13 gesperrt), Fortschritt: ohne Eintrag · wartet · Schritt 1 läuft · Schritt 2 läuft · fertig · Fehler · übersprungen · abgebrochen · fertig mit Hinweis (gelb)', frame('', 'width:760px', host)));
    } },

  { name: 'select', group: 'Überlagerungen', title: 'Auswahlfeld (Klappliste)', css: 'src/shared/design/components/select.css', api: 'ui-select.js: uiSelect(cls, attrs, options, props) → Element · createUiSelect(host, props) → { element, open, close, isOpen, setOptions, update, destroy } · ui-multiselect.js: createUiMultiSelect(host, { options [{ value, label, title, color, divider, dividerAfter }], values, cls, attrs, summary, placeholder, onChange, onOpen }) → { element, open, close, isOpen, setOptions, setValues, values, update, destroy } · Element: value, options, setOptions, disabled, selectedIndex, focus(), Ereignisse input/change · ensureUiSelect(element) · props: options [{ value, label, disabled, group, hidden, search }], value, disabled, search, placeholder, cls, attrs, onChange',
    intro: 'Seit 2026-10-23 gibt es im ganzen Projekt keine nativen Klapplisten mehr (Nutzervorgabe): das Feld ist ein div.ui-sel, seine Optik kommt von den Klassen des Aufrufers (.ui-select der Parameterseite, .tool-select der Leisten, .project-select der Formulare, .cell-select in Tabellenzellen, .rich-size), der Pfeil gehört zum Feld. Die Klappliste wird erst beim Öffnen gebaut, ist mindestens so breit wie das Feld, öffnet nach unten bzw. oben (größere Seite), bleibt im Fenster und rollt ab 12 Zeilen. Zeilen 20 px: Häkchen (#4a922c) am aktuellen Wert, Hervorhebung unter Maus und Tastatur (Farbe des Split-Knopfs), Gruppenüberschriften, gesperrte Einträge. Ab 16 Einträgen (oder mit search: true) steht oben ein Suchfeld: filtert beim Tippen (Groß/Klein, Teilwort, Umlaute), Treffer sind hervorgehoben. Tastatur: Enter/Leertaste/Pfeil/F4 öffnen, Pfeile, Pos1/Ende, Bild↑/↓, Enter wählt, Esc schließt, Tab, Tippen springt zum Eintrag. Die offenen Listen sind Abbilder der echten Klappliste im Rahmen.',
    build(body) {
      const FRUIT = [{ value: 'a', label: 'Apfel' }, { value: 'b', label: 'Birne' }, { value: 'k', label: 'Kirsche' }, { value: 'p', label: 'Pflaume' }];
      const GROUPED = [{ value: 'a', label: 'Apfel', group: 'Obst' }, { value: 'b', label: 'Birne', group: 'Obst' }, { value: 'k', label: 'Karotte', group: 'Gemüse' },
        { value: 'r', label: 'Rote Bete (gesperrt)', group: 'Gemüse', disabled: true }, { value: 'z', label: 'Zwiebel', group: 'Gemüse' }];
      const NAMES = ['Müller', 'Möller', 'Mayer', 'Meier', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Schwarz', 'Zimmermann']
        .map((n, i) => ({ value: String(i), label: `${n} GmbH` }));
      const field = (cls, options, props = {}, make = createUiSelect) => make(null, { cls, options, attrs: { 'aria-label': 'Beispiel' }, ...props }).element;
      const ets = (n) => el('div', 'param', { style: 'display:block;padding:0;min-height:0' }, n);
      const st = (caption, n, w = 280) => sample(caption, frame('sg-pad', `width:${w}px`, n));
      const hover = field('tool-select', FRUIT, { value: 'b' }); force(hover, 'hover');
      const focus = field('ui-select', FRUIT, { value: 'b' }); force(focus, 'focus');
      const shots = [];
      const openFrame = (props, h = 200, act = () => {}, make = createUiSelect) => {
        const f = frame('sg-fixed', `width:300px;height:${h}px`);
        const us = make(f, { attrs: { 'aria-label': 'Beispiel' }, ...props });
        us.element.style.margin = '8px 0 0 16px';
        us.element.style.width = '200px';
        shots.push(() => {
          us.open();
          act(us);
          const c = document.querySelector('body > .ui-sel-pop');
          if (!c) { us.destroy(); return; }
          const r = us.element.getBoundingClientRect();
          const fr = f.getBoundingClientRect();
          const copy = c.cloneNode(true);
          const open = us.element.classList.contains('is-open');
          us.close();
          copy.removeAttribute('id');
          copy.style.left = `${Math.round(r.left - fr.left - f.clientLeft)}px`;
          copy.style.top = `${Math.round(r.bottom + 1 - fr.top - f.clientTop)}px`;
          if (open) us.element.classList.add('is-open');
          f.append(copy);
        });
        return f;
      };
      const mdi = (name) => () => el('span', `ui-icon mdi mdi-${name}`, { 'aria-hidden': 'true' });
      const ICONS = [{ value: 'l', label: 'Licht', icon: mdi('lightbulb-outline') }, { value: 'j', label: 'Jalousie', icon: mdi('blinds') }, { value: 'v', label: 'Lüftung', icon: mdi('fan') },
        { value: 'n', label: 'Ohne Symbol' }, { value: 'x', label: 'Gesperrt', icon: mdi('thermometer'), disabled: true }];
      const type = (text) => () => { const i = document.querySelector('body > .ui-sel-pop .ui-sel-search-input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); };
      body.append(
        row(
          st('normal (Parameterseite, .ui-select 22 px)', ets(field('ui-select', FRUIT, { value: 'b' }))),
          st('Werkzeugleiste (.tool-select 26 px)', field('tool-select', FRUIT, { value: 'k' }), 220),
          st('Formular (.project-input.project-select, Pfeil als MDI-Chevron daneben)', el('div', 'project-select-box', {}, field('project-input project-select', FRUIT, { value: 'p' }), el('span', 'project-select-chevron mdi mdi-chevron-down'))),
          st('allgemein (ohne Klasse des Aufrufers)', field('', FRUIT, { value: 'a' }), 220)),
        row(
          st('unter der Maus (Werkzeugleiste: Fläche und Rahmen wie die Werkzeugknöpfe)', hover, 220),
          st('Fokus (Rahmen --color-accent)', focus),
          st('gesperrt', ets(field('ui-select', FRUIT, { value: 'b', disabled: true }))),
          st('ohne Wahl (placeholder)', field('tool-select', FRUIT, { placeholder: 'bitte wählen …', value: '' }), 220)),
        row(
          sample('offen: Häkchen am aktuellen Wert (Birne), Eintrag unter der Tastatur/Maus (Kirsche)', openFrame({ cls: 'ui-select', options: FRUIT, value: 'b' }, 160, (us) => us.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })))),
          sample('offen mit Gruppen (optgroup) und gesperrtem Eintrag', openFrame({ cls: 'ui-select', options: GROUPED, value: 'k' }, 190)),
          sample('offen mit Suche (ab 16 Einträgen): Suchfeld oben, Liste rollt', openFrame({ cls: 'ui-select', options: NAMES, value: '2' }, 330)),
          sample('Suche „mue“ findet „Müller“ (Umlaute), Treffer hervorgehoben', openFrame({ cls: 'ui-select', options: NAMES, value: '2' }, 150, type('mue'))),
          sample('Suche ohne Treffer', openFrame({ cls: 'ui-select', options: NAMES, value: '2' }, 120, type('xyz')))),
        row(
          sample('offen mit Symbolen (SICH-30): Symbol am Zeilenanfang, Häkchen rechts, Eintrag ohne Symbol ohne Lücke, gesperrter Eintrag blass', openFrame({ cls: 'ui-select', options: ICONS, value: 'j' }, 170)),
          st('geschlossen: Symbol des gewählten Eintrags vor dem Text', ets(field('ui-select', ICONS, { value: 'j' }))),
          st('gewählter Eintrag ohne Symbol: keine Lücke', ets(field('ui-select', ICONS, { value: 'n' }))),
          st('gesperrtes Feld mit Symbol', ets(field('ui-select', ICONS, { value: 'v', disabled: true })))),
        row(
          st('Mehrfachwahl, nichts gewählt (Feldtext „Alle“)', field('tool-select', FRUIT, { placeholder: 'Alle' }, createUiMultiSelect), 220),
          st('Mehrfachwahl, ein Eintrag gewählt (Feldtext = Name)', field('tool-select', FRUIT, { values: ['b'] }, createUiMultiSelect), 220),
          st('Mehrfachwahl, mehrere gewählt (Feldtext „2 gewählt“)', field('tool-select', FRUIT, { values: ['a', 'k'] }, createUiMultiSelect), 220),
          st('Mehrfachwahl unter der Maus', (() => { const n = field('tool-select', FRUIT, { values: ['p'] }, createUiMultiSelect); force(n, 'hover'); return n; })(), 220)),
        row(
          sample('Mehrfachwahl offen: Kontrollkästchen (.project-check) je Zeile (angehakt = gewählt), Zeile unter Maus/Tastatur hervorgehoben', openFrame({ cls: 'tool-select', options: FRUIT, values: ['b', 'p'] }, 130, (us) => us.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })), createUiMultiSelect)),
          sample('Mehrfachwahl offen wie der Tag-Filter: „Ohne Tags“ zuerst mit Trennlinie darunter, dann die Tags – das Kästchen trägt die Tag-Farbe (Haken nach Helligkeit, Weiß mit Rand)', openFrame({ cls: 'tool-select', values: ['t1', 'none'], options: [
            { value: 'none', label: 'Ohne Tags', dividerAfter: true },
            { value: 't1', label: 'Blau', color: '#0C4B9D' }, { value: 't2', label: 'Grün', color: '#22A63C' }, { value: 't3', label: 'Gelb', color: '#F5C400' }, { value: 't4', label: 'Weiß', color: '#FFFFFF' }] }, 130, () => {}, createUiMultiSelect))),
        (() => {
          const check = (label, on, color) => {
            const box = el('input', 'project-check', { type: 'checkbox', ...(on && { checked: '' }) });
            if (color) {
              box.style.setProperty('--check-bg', color);
              box.style.setProperty('--check-mark', luminance(color) <= 0.25 ? 'var(--color-surface)' : 'var(--color-text)');
              if (luminance(color) > 0.8) box.style.setProperty('--check-edge', 'var(--color-tag-light-edge)');
            }
            return el('label', 'project-check-row', {}, box, el('span', '', { text: label }));
          };
          const cell = (caption, color) => sample(caption, frame('sg-pad', 'width:180px; display:flex; flex-direction:column; gap:6px', check('aus', false, color), check('an', true, color)));
          return row(
            cell('Kästchen ungefärbt: aus / an', ''),
            cell('gefärbt dunkel (#0C4B9D): Haken hell', '#0C4B9D'),
            cell('gefärbt hell (#F5C400): Haken dunkel', '#F5C400'),
            cell('gefärbt sehr hell (#FFFFFF): Haken dunkel, Rand --color-tag-light-edge', '#FFFFFF'));
        })());
      return () => { for (const s of shots) s(); };
    } },

  { name: 'input-button', group: 'Überlagerungen', title: 'Eingabefeld mit Knopf', css: 'src/shared/design/components/input-button.css', api: 'Muster „ein Rahmen um Eingabefeld und Knopf“: .date-picker | .color-picker | .search-box · Knopf .date-picker-button | .color-picker-button | .search-drop · Popups .date-calendar | .color-popup (Grundlage mit .tool-menu)',
    intro: 'Gemeinsame Grundlage von Datumswähler, Farbwähler und Suchfeld (Nutzervorgabe 2026-10-23): Höhe 24, Knopf 23 px mit Trennlinie links, Text 6 px vom Rand; Maus: Fläche --color-surface-hover und Trennlinie --color-border-hover; offen: --color-surface-pressed; Fokus im Feld: Rahmen in Akzentfarbe; gesperrt: weiße Schicht. Das Suchfeld behält die Maße der ETS6 (kein Akzentrahmen, Chevron in --color-search-chevron). Die Popups (Kalender, Farbwähler) teilen Rahmen, Fläche, Polster und Schatten; die Klappmenüs teilen Rahmen und Fläche. Je Zeile ein Zustand, je Spalte eine Variante.',
    build(body) {
      const cell = (make) => { const box = el('div', 'sg-pad'); const node = make(box); return [box, node]; };
      const variants = [
        ['Datum', (box) => createDatePicker(box, { value: '2026-10-21' }).element],
        ['Datum + Uhrzeit', (box) => createDatePicker(box, { value: '2026-10-21', time: true, clock: '19:04:43' }).element],
        ['Farbe RGB', (box) => createColorPicker(box, { value: '#3E78B3' }).element],
        ['Farbe RGBW', (box) => createColorPicker(box, { value: '#3E78B3CC', white: true }).element],
        ['Suche', (box) => { const b = searchBox('catalog', ''); box.append(b); return b; }],
      ];
      const states = [
        ['Ruhe', () => {}],
        ['Maus auf dem Knopf (Hover)', (n) => force(n.querySelector('.search-drop, .date-picker-button, .color-picker-button'), 'hover')],
        ['Fokus im Feld (Rahmen Akzent; Suchfeld unverändert)', (n) => force(n, 'focus-within')],
        ['offen (Popup sichtbar): Knopf gedrückt; das Suchfeld hat keinen Offen-Zustand', (n) => n.classList.add('is-open')],
        ['gesperrt: weiße Schicht (Suchfeld: Pfeil ohne Verlauf)', (n) => { if (n.matches('.search-box')) n.querySelector('.search-drop').disabled = true; else n.classList.add('is-disabled'); }],
      ];
      for (const [stateName, apply] of states) {
        body.append(row(...variants.map(([name, make]) => {
          const [box, node] = cell(make);
          apply(node);
          return sample(`${name} – ${stateName}`, box);
        })));
      }
    } },

  { name: 'search-box', group: 'Überlagerungen', title: 'Suchfeld', css: 'src/shared/design/components/search-box.css', api: 'search-box.js: createSearchBox(box, { onChange, value, history, theme, themeFields, fields, gaStyle }) → { set, update, destroy } · search-builder.js: createSearchBuilder() → { open({ anchor, owner, fields, gaStyle, text, onApply }), close, isOpen, element, destroy }',
    intro: '192×24 px, Rahmen #cccccc; Lupe 14 px, Text ab 34 px, Dropdown 23 px mit Chevron #5e88be; aktiver Filter: nur das Textfeld hellblau. Tab-Reihenfolge (EINST-5.10): Textfeld, ✕ (wenn sichtbar), Zusammensteller (wenn vorhanden), ▾ (ohne Verlauf gesperrt, nicht fokussierbar). ✕ (EINST-5.11): eckiger Knopf 23 px × volle Höhe, das Zeichen sitzt wie zuvor 10 px hinter dem Textende, Tastaturfokus als 1-px-Rahmen innen in Akzentfarbe. Verlaufsmenü (EINST-5.12): je Eintrag ✕ rechts (Entf auf dem per Tastatur markierten Eintrag löscht ebenso). Bei schmaler Leiste (BED-40.9/40.10) zugeklappt auf die Lupe, 33 px.',
    build(body) {
      const hover = searchBox('catalog');
      force(hover.querySelector('.search-drop'), 'hover');
      body.append(row(
        sample('leer (Platzhalter)', frame('sg-pad', '', searchBox('device'))),
        sample('mit Text: aktiv (gelb) + Kreuz ✕ (löscht den Text)', frame('sg-pad', '', searchBox('memory', 'Dimmer'))),
        sample('Dropdown unter der Maus', frame('sg-pad', '', hover)),
        sample('in einer Leiste: 4 px von oben (Geräte-Reiter)', frame('', 'width:420px', (() => { const n = el('nav', 'device-tabs', {}, el('span', 'spacer'), searchBox('device', 'Kanal')); return n; })()))));
      const focusX = searchBox('memory', 'Dimmer');
      force(focusX.querySelector('.search-clear'), 'focus-visible');
      const focusDrop = helpBox('ga:4/1/');
      focusDrop.querySelector('.search-drop').disabled = false;
      force(focusDrop.querySelector('.search-drop'), 'focus-visible');
      const histRow = (text, hover) => {
        const trash = el('button', 'tool-menu-remove', { type: 'button', tabindex: '-1', title: 'Suchbegriff löschen', 'aria-label': 'Suchbegriff löschen' }, el('span', 'mdi mdi-close'));
        if (hover) force(trash, 'hover');
        return el('div', 'tool-menu-item' + (hover ? ' is-active' : ''), { role: 'menuitem' }, el('span', 'tool-menu-icon mdi mdi-history'), el('span', '', { text }), trash);
      };
      const history = el('div', 'tool-menu search-menu', { role: 'menu', style: 'position:static;display:block;width:260px' }, histRow('ga:4/1/'), histRow('name:Licht || name:Dimmer', true), histRow('Dimmer'));
      const compact = (value, state) => { const b = searchBox('catalog', value); b.classList.add('is-fit-compact'); if (state) force(b, state); return b; };
      body.append(row(
        sample('Tastaturfokus am ✕: eckiger Rahmen 1 px innen in Akzentfarbe (Knopf 23 px breit, volle Höhe)', frame('sg-pad', '', focusX)),
        sample('Tastaturfokus an ▾ (mit Verlauf; Pfeil ist per Tab erreichbar)', frame('sg-pad', '', focusDrop)),
        sample('Suchverlauf: ✕ je Eintrag rechts (24 × 24, eckig, gedämpft), unter der Maus --color-surface-pressed; Entf löscht den per Tastatur markierten Eintrag', frame('sg-pad', 'width:290px', history))));
      body.append(sample('als Lupe zugeklappt (is-fit-compact, bei schmaler Leiste): 33 × 24 px, Rahmen und Fläche durchsichtig · unter der Maus: Fläche und Rand wie ein Symbolknopf · mit aktivem Suchtext: Fläche --color-search-head, Rand --color-search-hit', frame('sg-pad', 'display:flex;gap:16px;align-items:center', compact('', ''), compact('', 'hover'), compact('Dimmer', ''))));
      const hoverHelp = helpBox('');
      force(hoverHelp.querySelector('.search-help'), 'hover');
      const openHelp = helpBox('ga:4/1/');
      openHelp.querySelector('.search-help').classList.add('is-open');
      body.append(row(
        sample('mit Zusammensteller: leer, Knopf zwischen Text und Pfeil (Breite 192 + 23 px)', frame('sg-pad', '', helpBox(''))),
        sample('mit Zusammensteller: Text, aktiv (gelb)', frame('sg-pad', '', helpBox('ga:4/1/'))),
        sample('Knopf unter der Maus', frame('sg-pad', '', hoverHelp)),
        sample('Zusammensteller offen: Knopf gedrückt', frame('sg-pad', '', openHelp)),
        sample('ungültiger regulärer Ausdruck: Textteil rot, Grund im Tooltip', frame('sg-pad', '', helpBox('name:/(/')))));
    } },

  { name: 'search-builder', group: 'Überlagerungen', title: 'Suche zusammenstellen', css: 'src/shared/design/components/search-builder.css', api: 'search-builder.js: createSearchBuilder() → { open({ anchor, owner, fields, gaStyle, text, onApply, restoreFocus }), close, isOpen, element, destroy } · geöffnet vom Knopf .search-help des Suchfelds (createSearchBox mit fields)',
    intro: 'Popup 560 px (höchstens 96 vw) auf #f5f5f5 mit Schatten: Bedingungszeilen (Feld 180, Vergleich 130, Wert, Entfernen), ODER-Alternativen in einer Gruppe, Gruppen mit UND, Vorschau des Suchtexts, Fuß mit „Syntax“/„Felder“, „Leeren“, „Abbrechen“, „Übernehmen“.',
    build(body) {
      const popup = (text, after) => {
        const h = createSearchBuilder();
        h.open({ anchor: el('div'), fields: SEARCH_FIELDS, gaStyle: 'ThreeLevel', text });
        after?.(h.element);
        for (const i of h.element.querySelectorAll('input')) i.setAttribute('value', i.value);
        const copy = h.element.cloneNode(true);
        h.destroy();
        copy.style.position = 'relative'; copy.style.left = '0'; copy.style.top = '0'; copy.style.maxHeight = 'none';
        return copy;
      };
      body.append(row(
        sample('leer (eine Zeile „Alle Felder / enthält“, Vorschau „(leer – zeigt alles)“)', frame('sg-pad', '', popup(''))),
        sample('„ga:4/1/ name:Licht || name:Dimmer“ zurückgelesen (zwei Gruppen mit UND, die zweite mit zwei ODER-Zeilen)', frame('sg-pad', '', popup('ga:4/1/ name:Licht || name:Dimmer')))));
      body.append(row(
        sample('ungültige Zeile (Regex): rot markiert, Fehlertext statt Hinweis, Übernehmen gesperrt', frame('sg-pad', '', popup('name:/(/ ga:4/1/'))),
        sample('Fuß: Bereich „Felder“ aufgeklappt', frame('sg-pad', '', popup('', (pop) => pop.querySelectorAll('.sb-toggle')[1]?.click()))),
        sample('Fuß: Bereich „Syntax“ aufgeklappt', frame('sg-pad', '', popup('', (pop) => pop.querySelectorAll('.sb-toggle')[0]?.click())))));
      body.append(row(sample('zum Ausprobieren: Knopf im Suchfeld öffnet den echten Zusammensteller', frame('sg-pad', 'min-height:420px', helpBox('ga:4/1/ name:Licht || name:Dimmer')))));
    } },

  { name: 'search-folder', group: 'Überlagerungen', title: 'Suchordner (Dialog und Einstellungen)', css: 'src/shared/design/components/search-folder.css', api: 'search-folder-dialog.js: askSearchFolder({ folder, kind, gaStyle, count, host }) → Promise<{ name, kind, query } | null> · search-folders-section.js: renderSearchFoldersSection(ctx, { sectionHead }) · eingebettet: createQueryEditor (search-builder.js)',
    intro: 'Eigene Suchordner (nur Editor): der Dialog „Neuer Suchordner“ / „Suchordner bearbeiten“ auf dem Dialog-Gerüst (Größe M, 560 px, Titel mit Symbol im Kopf) mit Name und Inhalt (Felder 24 px), eingebettetem Query-Editor und Trefferzeile „Im aktuellen Projekt“; Fußleiste: links die Umschalter „Syntax“/„Felder“, rechts „Speichern“ (primär) und „Abbrechen“; „Speichern“ gesperrt, solange der Name fehlt oder eine Bedingung ungültig ist. Dazu die Karte „Suchordner“ der Einstellungen (Liste mit Symbol, Name, Inhalt, Suchtext).',
    async build(body) {
      const shot = async (opts, name) => {
        const done = askSearchFolder({ host: document.body, gaStyle: 'ThreeLevel', count: () => 3, ...opts });
        const dlg = [...document.querySelectorAll('dialog.search-folder-dialog')].pop();
        if (name) dlg.querySelector('.sf-name').value = name;
        await new Promise((r) => setTimeout(r, 0));
        for (const i of dlg.querySelectorAll('input')) i.setAttribute('value', i.value);
        const copy = dlg.cloneNode(true);
        dlg.querySelector('.msg-btn.is-cancel').click();
        await done;
        copy.setAttribute('open', '');
        copy.style.position = 'relative'; copy.style.inset = 'auto'; copy.style.margin = '0';
        return copy;
      };
      body.append(row(
        sample('Neu: Name leer, „Speichern“ gesperrt (Tooltip „Bitte zuerst einen Namen eingeben“)', frame('sg-scrim', '', await shot({}))),
        sample('Bearbeiten: Name und Suchtext „name:Dimmer“, Trefferzeile', frame('sg-scrim', '', await shot({ folder: { id: 's1', name: 'Alle Dimmer', kind: 'topology', query: 'name:Dimmer' } })))));
      const head = (icon, title, action = null) => el('header', 'settings-section-head', {},
        el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('h3', 'settings-section-title', { text: title }), action);
      const items = [
        { id: 's1', name: 'Alle Dimmer', kind: 'topology', query: 'name:Dimmer' },
        { id: 's2', name: 'Licht', kind: 'gas', query: 'ga:4/1/ name:Licht' },
        { id: 's3', name: 'Alle Geräte im Erdgeschoss', kind: 'buildings', query: '' },
      ];
      const card = (list) => {
        const host = el('div', 'settings-sections');
        host.append(renderSearchFoldersSection({ config: { api: { searchFolders: { list: async () => list } } }, setStatus() {} }, { sectionHead: head }));
        return host;
      };
      const full = card(items);
      const empty = card([]);
      await new Promise((r) => setTimeout(r, 0));
      for (const h of [full, empty]) h.querySelector('[data-section]')?.removeAttribute('data-section');
      body.append(row(
        sample('Einstellungen → Suchordner: Liste mit Symbol (--color-icon-folder), Name, Inhalt, Suchtext in Festbreitschrift, Bearbeiten/Löschen', frame('sg-fixed', 'width:760px;height:260px', full)),
        sample('ohne eigene Suchordner: Leerhinweis', frame('sg-fixed', 'width:520px;height:180px', empty))));
    } },

  { name: 'dialog', group: 'Überlagerungen', title: 'Dialog (Rückfrage/Hinweis, Dialogknöpfe)', css: 'src/shared/design/components/dialog.css', api: 'dialog.js: createDialog(host, { text, content, icon, kind, title, buttons, check: { label, checked }, onClose }) → { result ({ value, checked } mit check), element, update, destroy } · ask(text, opts) · messageBox(text, { title, kind }) · Knöpfe .msg-btn (.is-primary, .is-danger, .is-cancel)',
    intro: 'ask() und messageBox() laufen auf dem Dialoggerüst (Abschnitt „Dialog-Gerüst“); dialog.css liefert die Dialogknöpfe .msg-btn für alle Dialoge und die Inhaltsklassen von ask() (.msg-text, .msg-para, .msg-list, .msg-more); das frühere Altgerüst .msg-dialog ist entfallen (EINST-11). Hier die echten Rückfragen als Abbild.',
    build(body) {
      const shot = (opts, mark) => {
        const d = createDialog(document.body, opts);
        const copy = d.element.cloneNode(true);
        d.destroy();
        copy.setAttribute('open', '');
        mark?.(copy);
        return copy;
      };
      body.append(el('div', 'sg-col', {},
        sample('Rückfrage: „Ja“ primär mit Tastaturfokus (focus-visible)', frame('sg-scrim', '', shot({ text: 'Alle Parameter auf Standardwerte zurücksetzen?' }, (c) => force(c.querySelector('.is-primary'), 'focus-visible')))),
        sample('zerstörend (Symbol Warnung): „Nein“ vorgewählt, „Ja“ unter der Maus', frame('sg-scrim', '', shot({ text: '„Musterseite.knxprod“ aus dem Katalog entfernen?', icon: 'alert-outline',
          buttons: [{ label: 'Ja', value: true }, { label: 'Nein', value: false, primary: true }] }, (c) => force(c.querySelector('.msg-btn'), 'hover')))),
        sample('Hinweis mit „OK“', frame('sg-scrim', '', shot({ text: 'Bereits identisch im Katalog vorhanden – es wurde nichts geändert.', icon: 'information-outline',
          buttons: [{ label: 'OK', value: true, primary: true }] }))),
        sample('Hinweis mit Kontrollkästchen in der Fußleiste (Option check, Muster .project-check-row): Gerätemanager, knxprod ohne Signatur (DEV-23.11)', frame('sg-scrim', '', shot({
          title: 'Produktdatei kann nicht signiert werden', icon: 'alert-outline', kind: 'warning',
          text: 'Die Produktdatei kann nicht signiert werden. Voraussetzung ist die Desktopversion des Gerätemanagers unter Windows sowie eine originale ETS inkl. gültiger Lizenz.',
          buttons: [{ label: 'Unsigniert herunterladen', value: true, primary: true }, { label: 'Abbrechen', value: false }], check: { label: 'Diesen Dialog erneut anzeigen' } }))),
        sample('Bearbeitungssperre (BED-36): Projekt ist bereits geöffnet – Warnung, Symbol Schloss, „Nur lesen“ primär, „Übernehmen“, „Abbrechen“ (Esc)', frame('sg-scrim', '', shot({
          title: 'Projekt ist bereits geöffnet', icon: 'lock-outline', kind: 'warning',
          text: 'Das Projekt „Eigenheim“ wird seit 07.11.26, 09:12 in einem anderen Fenster bearbeitet.\n\n„Nur lesen“ zeigt das Projekt ohne Änderungen. „Übernehmen“ bearbeitet es hier; das andere Fenster wechselt dann auf „nur lesen“.',
          buttons: [{ label: 'Nur lesen', value: 'readonly', primary: true }, { label: 'Übernehmen', value: 'takeover' }, { label: 'Abbrechen', value: null, cancel: true }] }))),
        sample('Bearbeitungssperre, Fenster verwaist: „zuletzt vor … gemeldet“', frame('sg-scrim', '', shot({
          title: 'Projekt ist bereits geöffnet', icon: 'lock-outline', kind: 'warning',
          text: 'Das Projekt „Eigenheim“ ist in einem anderen Fenster geöffnet, das sich zuletzt vor 12 Minuten gemeldet hat (vermutlich geschlossen).\n\n„Nur lesen“ zeigt das Projekt ohne Änderungen. „Übernehmen“ bearbeitet es hier; das andere Fenster wechselt dann auf „nur lesen“.',
          buttons: [{ label: 'Nur lesen', value: 'readonly', primary: true }, { label: 'Übernehmen', value: 'takeover' }, { label: 'Abbrechen', value: null, cancel: true }] }))),
        sample('Hinweis nach Übernahme durch ein anderes Fenster (setStatus „hint“: Dialog mit „OK“, Symbol information-outline)', frame('sg-scrim', '', shot({
          text: 'Ein anderes Fenster bearbeitet dieses Projekt jetzt. Dieses Fenster zeigt es nur noch zum Lesen.', icon: 'information-outline',
          buttons: [{ label: 'OK', value: true, primary: true }] }))),
        sample('Meldung mit Titel (messageBox, Art Fehler): abgelehnter Wert einer ParameterValidation', frame('sg-scrim', '', shot({
          text: 'Zwischen minimaler und maximaler Entfernung muss immer mindestens 1 Meter liegen!', title: 'Parameter Validation', kind: 'error',
          buttons: [{ label: 'OK', value: true, primary: true }] })))));
    } },
  { name: 'dialog-frame', group: 'Überlagerungen', title: 'Dialog-Gerüst (alle Dialoge)', css: 'src/shared/design/components/dialog-frame.css', api: 'dialog-frame.js: createDialogFrame({ kind, size, title, icon, text, closable, onCancel(source: esc | close), escape, bar, className, enterSubmits }) → { dialog, head, titleEl, closeBtn, bar, body, foot, statusEl, setKind, setTitle, setIcon, setStatus(Text | Knoten), setButtons, focusDefault, open(host), close() } · DIALOG_KINDS, defaultIcon(kind), defaultTitle(kind), kindFromIcon(icon)',
    intro: 'Das eine Gerüst „OpenKNX-Streifen“ aller Dialoge (EINST-11): eckige Karte mit 4-px-Streifen oben in der Farbe der Art, Kopf mit Symbol im getönten Kreis, Titel und ✕, optionale Werkzeugleiste, Inhalt, Fußleiste mit Status links und Knöpfen rechts (Handlung links, Abbrechen ganz rechts). Breiten S 420 / M 560 / L 760 / XL 1000 px. Esc-Stufen (Suche leeren, Zusammensteller schließen) regelt bei Bedarf die Besitzerin (escape: false, guardDialogEsc). Auf dem Gerüst laufen alle Dialoge außer „Firmware aufspielen“ (Devices, Schritt 4). Ausgenommen: Anmeldebildschirm, Popover, Kontextmenüs, Toasts.',
    build(body) {
      const shot = (opts, fill, mark) => {
        const f = createDialogFrame(opts);
        fill(f);
        f.dialog.setAttribute('open', '');
        mark?.(f);
        return f.dialog;
      };
      const btn = (label, cls = '') => el('button', `msg-btn${cls ? ` ${cls}` : ''}`, { type: 'button', text: label });
      const textFill = (text, buttons) => (f) => { f.body.append(el('div', 'msg-text', { text })); f.setButtons(buttons); };
      const sizeFill = (label) => (f) => { f.body.append(el('div', 'sg-fill', { text: label })); f.setButtons([btn('Abbrechen', 'is-cancel')]); };
      const field = (label, value) => el('div', '', {}, el('label', 'form-label', { text: label }), el('input', 'form-input', { type: 'text', value, style: 'display:block;width:100%' }));
      body.append(el('div', 'sg-col', {},
        sample('Art Rückfrage (blau, S): „Ja“ primär mit Tastaturfokus (focus-visible)', frame('sg-scrim', '', shot({ kind: 'question', size: 's', text: true },
          textFill('Alle Parameter auf Standardwerte zurücksetzen?', [btn('Ja', 'is-primary'), btn('Nein')]), (f) => force(f.foot.querySelector('.is-primary'), 'focus-visible')))),
        sample('Art Gefahr (rot): Handlung links mit .is-danger, „Abbrechen“ (.is-cancel) ganz rechts und vorgewählt', frame('sg-scrim', '', shot({ kind: 'danger', size: 's', title: 'Gerät löschen', text: true },
          textFill('„Musterseite.knxprod“ aus dem Katalog entfernen? Das lässt sich nicht rückgängig machen.', [btn('Löschen', 'is-danger'), btn('Abbrechen', 'is-primary is-cancel')])))),
        sample('Art Warnung (gelb): erster Knopf unter der Maus (hover)', frame('sg-scrim', '', shot({ kind: 'warning', size: 's', text: true },
          textFill('Beim Wechsel des Inhalts werden die Bedingungen entfernt. Fortfahren?', [btn('Ja'), btn('Nein', 'is-primary')]), (f) => force(f.foot.querySelector('.msg-btn'), 'hover')))),
        sample('Art Fehler (rot): Meldung mit Titel, nur „OK“', frame('sg-scrim', '', shot({ kind: 'error', size: 's', title: 'Parameter Validation', text: true },
          textFill('Zwischen minimaler und maximaler Entfernung muss immer mindestens 1 Meter liegen!', [btn('OK', 'is-primary')])))),
        sample('Art Hinweis (OpenKNX-Grün, Standard): „OK“', frame('sg-scrim', '', shot({ kind: 'info', size: 's', text: true },
          textFill('Bereits identisch im Katalog vorhanden – es wurde nichts geändert.', [btn('OK', 'is-primary')])))),
        sample('Eingabe im Gerüst (M): Feld 24 hoch und eckig, Beschriftung darüber, „OK“ gesperrt (Pflichtfeld leer), „Abbrechen“ rechts', frame('sg-scrim', '', shot({ kind: 'info', size: 'm', title: 'Projekt umbenennen', icon: 'pencil-outline' },
          (f) => { f.body.append(field('Name', '')); f.setButtons([Object.assign(btn('OK', 'is-primary'), { disabled: true }), btn('Abbrechen', 'is-cancel')]); }))),
        sample('Großer Dialog (XL) mit Werkzeugleiste (.dlg-bar), Inhalt und Fußleiste: Status links („3 Einträge“), „Schließen“ rechts', frame('sg-scrim', '', shot({ kind: 'info', size: 'xl', title: 'Geräteinfo 1.1.5', icon: 'information-outline', bar: true },
          (f) => {
            f.bar.append(btn('Kopieren'), btn('Speichern'));
            f.body.append(el('div', 'sg-fill', { text: 'Inhalt (Tabellen, Listen …)' }));
            f.setStatus('3 Einträge');
            f.setButtons([btn('Schließen', 'is-primary is-cancel')]);
          }))),
        sample('Größe S (420 px)', frame('sg-scrim', 'width:452px', shot({ kind: 'info', size: 's', title: 'Klein' }, sizeFill('S')))),
        sample('Größe M (560 px, Standard)', frame('sg-scrim', 'width:592px', shot({ kind: 'info', size: 'm', title: 'Mittel' }, sizeFill('M')))),
        sample('Größe L (760 px)', frame('sg-scrim', 'width:792px', shot({ kind: 'info', size: 'l', title: 'Groß' }, sizeFill('L')))),
        sample('Größe XL (1000 px)', frame('sg-scrim', 'width:1032px', shot({ kind: 'info', size: 'xl', title: 'Sehr groß' }, sizeFill('XL'))))));
    } },
  { name: 'form-dialog', group: 'Überlagerungen', title: 'Eingabedialog', css: 'src/shared/design/components/form-dialog.css', api: 'form-dialog.js: createFormDialog(host, { title, icon, fields, okLabel, validate }) → { result, update, destroy } · askForm(opts)',
    intro: 'Eingabedialog auf dem Dialog-Gerüst (Größe M, 560 px, Streifen und Symbol in der Farbe der Art, Titel und ✕ im Kopf, Felder 24 hoch und eckig mit Beschriftung darüber, Fußleiste mit „OK“/„Abbrechen“); „OK“ gesperrt, solange ein Pflichtfeld fehlt. Feldzustände: normal, Fokus, gesperrt, ungültig. Editor (Projekte, Sicherungen, Umbenennen), Virtual (Gerät hinzufügen), Devices (Rückfrage-Form). Dazu der Anmeldebildschirm des Editors (Docker): eigener Markenbildschirm im OpenKNX-Grün mit weißer Karte, Passwortfeld mit Auge, „Anmelden“ und Fehlermeldung unter dem Knopf.',
    build(body) {
      const shot = (opts, mark) => {
        const d = createFormDialog(document.body, opts);
        const copy = d.element.cloneNode(true);
        d.destroy();
        copy.setAttribute('open', '');
        mark?.(copy);
        return copy;
      };
      const fields = (name) => [{ key: 'name', label: 'Name', value: name, required: true }, { key: 'description', label: 'Beschreibung', value: 'EG und OG', multiline: true }];
      body.append(el('div', 'sg-col', {},
        sample('Projekt anlegen: Name markiert, „Anlegen“ primär', frame('sg-scrim', '', shot({ title: 'Neues Projekt', icon: 'plus-box-outline', okLabel: 'Anlegen', fields: fields('Haus') }))),
        sample('Pflichtfeld leer: „OK“ gesperrt, Feld mit Fokus', frame('sg-scrim', '', shot({ title: 'Projekt umbenennen', fields: fields('') }, (c) => force(c.querySelector('.form-input'), 'focus')))),
        sample('Feldzustände: Name ungültig (.is-invalid, Fehlerzeile, „OK“ gesperrt), Beschreibung gesperrt (:disabled), Hinweis darunter', frame('sg-scrim', '', shot({ title: 'Gerät hinzufügen', icon: 'plus-circle-outline', fields: fields('Dimmer 4/1'), note: 'Die Geräteadresse wird vergeben.', validate: () => 'Dieser Name ist schon vergeben.' }, (c) => {
          c.querySelectorAll('.form-input')[0].classList.add('is-invalid');
          c.querySelectorAll('.form-input')[1].disabled = true;
        }))),
        sample('Neues Passwort: Stärkebalken unter dem Feld ohne Stufentext (`strength: true`, password-strength-bar.js; „Passwort ändern“)', frame('sg-scrim', '', shot({ title: 'Passwort ändern', icon: 'lock-outline', fields: [{ key: 'next', label: 'Neues Passwort', type: 'password', value: 'Mgmt-00FA00000001', strength: true }] }))),
        sample('Rückfrage-Form (Devices-Dateimanager): Text bündig unter dem Titel, Wahl mit .is-danger links, „Abbrechen“ rechts', frame('sg-scrim', '', shot({ title: 'Datei löschen', icon: 'delete-outline', text: '„log.txt“ wird vom Gerät gelöscht.',
          choices: [{ label: 'Löschen', value: 'del', danger: true }, { label: 'Abbrechen', value: null, primary: true }] }))),
        sample('Anmeldebildschirm (Docker): Feld leer, „Anmelden“ gesperrt; ohne Logo-Bild (Kachel leer)', loginShot()),
        sample('Anmeldebildschirm: Passwort falsch – Feldrahmen und Meldung unter dem Knopf in Fehlerfarbe (--color-error-border)',
          loginShot('geheim', (c) => {
            c.querySelector('.login-input').classList.add('is-invalid');
            c.querySelector('.login-error').classList.add('has-error');
            c.querySelector('.login-error-text').textContent = 'Das Passwort ist falsch.';
          })),
        sample('Gerätezertifikat hinzufügen mit Kamera (Kamerafläche 320 × 180 schwarz, roter Zielrahmen 132 × 132): sechs leere Felder (Platzhalter „______“), „OK“ gesperrt',
          certificateShot({ device: '14.6.1 Virtual: Taster Flur', serial: '00FA0E000001', camera: certCamera })),
        sample('Ohne Kamera oder QR-Erkennung: grauer Hinweis statt Kamerafläche, nur Eingabe; Gerät hat schon ein Zertifikat (Notiz „OK ersetzt es“), „OK“ gesperrt',
          certificateShot({ device: '14.6.1 Virtual: Taster Flur', serial: '00FA0E000001', existing: true, camera: certNoCamera })),
        sample('Gerätezertifikat gültig (Prüfsumme und Seriennummer passen): „OK“ freigegeben',
          certificateShot({ device: '14.6.1 Virtual: Taster Flur', serial: '00FA0E000001', camera: certNoCamera }, CERT_SAMPLE)),
        sample('Sicherheitshinweis (Art Warnung, gelber Streifen, Schild; Weiter links, Abbrechen ganz rechts): Unterzeile, Text und umrahmter Kasten mit den Nebenwirkungen',
          noticeShot({ subtitle: 'Gerätesicherheit von 1.1.1 Taster deaktiviert.', toolKey: true, groupAddresses: [{ id: 'g1', address: '1/0/2', name: 'Licht Flur schalten' }, { id: 'g2', address: '1/0/3', name: 'Licht Flur Status' }] })),
        sample('Schlüsselbund mit Passwort schützen (Größe M, einspaltig): Hinweis, Feld mit Schloss und Auge, „OK“ gesperrt (kein Passwort)', keyringShot()),
        sample('Schlüsselbund mit Passwort: Passwort eingetragen (verdeckt), „OK“ frei', keyringShot('Geheim-1!')),
        sample('Schlüsselbund des Projekts (Erweitert → Sicherheit): zusätzlich das Kästchen „Gerätezertifikate (FDSK) mitexportieren“', keyringShot('Geheim-1!', { withCertificates: true })),
        sample('Zugang zur Secure-Schnittstelle (Größe M): Benutzer 2, Passwort, Authentifizierungscode; ohne Schlüsselbund-Angebot (Server meldet kein canRemember) kein Kästchen', secureAccessShot()),
        sample('Zugang mit „Im Schlüsselbund merken“ (Standard aus), Schlüsselbund entsperrt: kein weiteres Feld', secureAccessShot({ keyring: { exists: true, protected: true, locked: false } })),
        sample('Zugang, Kästchen angehakt, Schlüsselbund gesperrt: zusätzlich „Passwort des Schlüsselbunds“', secureAccessShot({ keyring: { exists: true, protected: true, locked: true }, remember: true })),
        sample('Zugang, Passwort des Schlüsselbunds falsch: Hinweis oben, Kästchen bleibt angehakt, Fokus im Schlüsselbund-Passwort', secureAccessShot({ keyring: { exists: true, protected: true, locked: true }, keyringWrong: true })),
        sample('Zugang, Schnittstellen-Passwort falsch: Hinweis „Passwort falsch …“', secureAccessShot({ wrong: true })),
        sample('Backbone Key (Größe M): Hinweis, Feld „Backbone Key (32 Hex-Zeichen)“, „oder“, „.knxkeys laden …“; „Übernehmen“ gesperrt, ohne Schlüsselbund-Angebot kein Kästchen', backboneKeyShot()),
        sample('Backbone Key eingegeben (Trennzeichen erlaubt), Schlüsselbund entsperrt, „Im Schlüsselbund merken“ aus: „Übernehmen“ frei', backboneKeyShot({ key: '00112233445566778899aabbccddeeff', keyring: { exists: true, protected: true, locked: false } })),
        sample('Backbone Key aus .knxkeys: Dateiname mit ✕, Feld gesperrt, „Passwort der Datei“; Kästchen angehakt, Schlüsselbund gesperrt: zusätzlich „Passwort des Schlüsselbunds“', backboneKeyShot({ file: 'Backbone.knxkeys', remember: true, keyring: { exists: true, protected: true, locked: true } })),
        sample('Backbone Key, Schlüsselbund beschädigt: Kästchen gesperrt mit Hinweis', backboneKeyShot({ keyring: { exists: true, protected: true, locked: false, damaged: true } })),
        sample('Backbone Key, Server lehnt ab: Fehlerzeile in Fehlerfarbe (--color-error-border)', backboneKeyShot({ key: '00112233445566778899aabbccddeeff', problem: 'Der Router hat den Backbone Key nicht angenommen.' })),
        sample('Gerätezertifikat gehört zu einer anderen Seriennummer: Meldung in Fehlerfarbe (--color-error-border), Felder rot, „OK“ gesperrt',
          certificateShot({ device: '14.6.1 Virtual: Taster Flur', serial: '00FA0E000002', camera: certNoCamera }, CERT_SAMPLE)),
        sample('Wert schreiben (nur Editor, DIAG-51): Unterzeile, Datentyp fest, Wert mit Einheit und „Senden“ hinter dem Feld; Fuß nur „Schließen“', writeValueShot({ dpt: 'DPST-9-1' })),
        sample('Wert schreiben, Datentyp 3.007 Dimmen: Zeile „Schrittweite“, Tasten „Dunkler“/„Heller“; „Heller“ gedrückt (.is-pressed: Grund --color-accent)', writeValueShot({ dpt: 'DPST-3-7' }, 1))));
    } },

  { name: 'import-dialog', group: 'Überlagerungen', title: 'Import-Dialog', css: 'src/shared/design/components/import-dialog.css', api: 'import-dialog.js: createImportDialog(host, { title, files | file + steps | steps: [] + log + total | steps: [] + body, cancelNote, onCancel, onClose }) → { result, add(row), set(i | id, item), finish(summary), setBusy, cancelled, closed, update({ cancellable, count, fraction }), destroy } · catalog-view.js: importFiles · project-transfer.js: Projekt-Import · reconstruct-dialog.js: createReconstructDialog(host, { subtitle, entries: [{ id, name, item, report }], onCancel, onClose }) → { result, update, finish, cancellable, destroy } – Dialog „Rekonstruktion“ (Linien-Scan, Seite Gerät, Geräteinfo, .okxmem-Import)',
    intro: 'Import in den Katalog (Gerüst, Größe L, Titel mit Symbol im Kopf, Knöpfe in der Fußleiste): je Datei Name, Größe und Zustand, darüber „n von m“ mit Balken; identische Dateien übersprungen, andere Datei derselben Version gelb mit „Trotzdem importieren“. Projekt-Import (.knxproj, genau eine Datei): Schritte statt Dateien, Datei unter dem Titel, „n %“ mit Balken aus den Schritten. Rekonstruktion aus einer Speicherabbild-Datei (.okxmem): mitlaufender Ablauf – Schritte und Zeilen je Runde/Hinweis entstehen unten im Lauf, die Liste rollt mit; Hinweise gelb, Fehler rot, Bericht am Ende. Dialog „Rekonstruktion“ (ein Dialog für alle Startpunkte – Seite „Rekonstruktion“, Seite „Gerät“, Geräteinfo, .okxmem): je Gerät ein Block mit eigenem Fortschrittsbalken und den Schritten darunter, „n von m Geräten“ oben, Ergebnis je Gerät (Zusammenfassung, gelbe Hinweise, roter Fehler, „Im Projekt öffnen“ am Ende).',
    build(body) {
      const shot = (files, fill, opts = {}) => {
        const d = createImportDialog(document.body, { files, ...opts });
        fill(d);
        const copy = d.element.cloneNode(true);
        d.finish();
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const files = [
        { name: 'Dimmermodul.knxprod', size: 7317 }, { name: 'RaumController.knxprod', size: 4.6 * 1048576 },
        { name: 'Logikmodul.knxprod', size: 26865 }, { name: 'Notizen.txt', size: 120 },
      ];
      const running = shot(files, (d) => {
        d.set(0, { state: 'ok', text: 'Importiert: Dimmermodul 4fach (1 Applikation)' });
        d.set(1, { state: 'running', progress: 0.45 });
        d.set(3, { state: 'skipped', text: 'Übersprungen – keine .knxprod-Datei' });
      });
      const done = shot(files.slice(0, 3).concat({ name: 'kaputt.knxprod', size: 3000 }), (d) => {
        d.set(0, { state: 'same', text: 'Übersprungen – bereits identisch vorhanden (17.10.26, 19:00)' });
        d.set(1, { state: 'conflict', text: 'Andere Datei derselben Version vorhanden („RaumController-alt.knxprod“, 17.10.26, 19:00)',
          action: { label: 'Trotzdem importieren', onClick() {} } });
        d.set(2, { state: 'ok', text: 'Überschrieben: Logikmodul (2 Applikationen)' });
        d.set(3, { state: 'error', text: 'Fehler: Datei konnte nicht gelesen werden: invalid zip data' });
        d.finish('Import abgeschlossen. 1 überschrieben · 1 übersprungen (bereits identisch vorhanden) · 1 nicht importiert (andere Datei derselben Version vorhanden) · 1 mit Fehler');
      });
      const checking = shot(files.slice(0, 3), (d) => {
        d.set(0, { state: 'ok', text: 'Importiert: Dimmermodul 4fach (1 Applikation)' });
        d.set(1, { state: 'running', progress: 0.25, text: 'Wird geprüft … (Stufe 2 von 4)' });
        d.set(2, { state: 'cancelled', text: 'Abgebrochen – nicht importiert' });
      });
      const held = shot([], (d) => {
        d.add({ label: 'Dimmermodul 4fach', state: 'ok', text: 'Übernommen' });
        d.add({ label: 'RaumController', state: 'warning', text: 'Übernommen – Die Applikation enthält Parameter ohne Text.' });
        d.add({ label: 'Logikmodul', state: 'error', text: 'Die Datei ist keine gültige knxprod.' });
        d.finish('1 von 3 Einträgen mit Fehler beendet.');
      }, { title: 'In den Projektkatalog übernehmen', steps: [], log: true, total: 3 });
      const steps = [['upload', 'Datei übertragen'], ['decrypt', 'Entschlüsseln und prüfen'], ['read', 'Projekt lesen'], ['products', 'Produktdaten übernehmen'],
        ['structure', 'Topologie, Gebäude, Gruppenadressen'], ['devices', 'Geräte und Parameterwerte'], ['save', 'Speichern']].map(([id, label]) => ({ id, label }));
      const stepped = shot([], (d) => {
        d.set('upload', { state: 'ok', text: '18,4 MiB übertragen' });
        d.set('decrypt', { state: 'ok', text: 'Mit Passwort entschlüsselt' });
        d.set('read', { state: 'ok' });
        d.set('products', { state: 'ok', text: 'Applikationen: 76' });
        d.set('structure', { state: 'ok', text: 'Linien: 18 · Orte: 33 · Gruppenadressen: 1.205' });
        d.set('devices', { state: 'running', progress: 0.42, text: '57 von 137 Geräten' });
      }, { title: 'Projekt importieren', file: { name: 'Eigenheim.knxproj', size: 18.4 * 1048576 }, steps });
      const logged = shot([], (d) => {
        d.add({ id: 'read', label: 'Datei lesen', state: 'ok', text: '2 Segmente · 21.115 Byte' });
        d.add({ id: 'check', label: 'Applikation prüfen', state: 'ok', text: 'Gleiche Applikation, Version 1.0' });
        d.add({ id: 'compute', label: 'Werte zurückrechnen', state: 'running' });
        d.add({ label: 'Runde 1', detail: true, state: 'ok', text: '412 Werte gelesen' });
        d.add({ label: 'Schalter ableiten', detail: true, state: 'ok', text: '3 Schalter ohne Speicherort aus dem Speicher gesetzt' });
        d.add({ label: 'Runde 2', detail: true, state: 'ok', text: '418 Werte gelesen · keine Änderung (Fixpunkt)' });
        d.add({ label: 'Hinweis', detail: true, state: 'warning', text: '2 aktive Parameter nicht übernommen – ihr Speicherbereich fehlt in der Datei oder ist zu kurz' });
        d.set('compute', { state: 'warning', text: '418 Parameter · 2 Runden, 2 nicht übernommen' });
        d.add({ id: 'apply', label: 'Übernehmen', state: 'ok', text: '418 Parameter übernommen' });
      }, { title: 'Rekonstruktion', file: { name: 'Zisterne 1.0.okxmem', size: 43000 }, steps: [], log: true, total: 4 });
      const failed = shot([], (d) => {
        d.add({ id: 'read', label: 'Datei lesen', state: 'ok', text: '2 Segmente · 21.115 Byte' });
        d.add({ id: 'check', label: 'Applikation prüfen', state: 'error', text: 'Das Speicherabbild gehört zu einer anderen Version dieser Applikation.' });
        d.add({ label: 'Speicherabbild', detail: true, state: 'same', text: 'Version 1.1 · M-00FA_A-F004-11-3E31' });
        d.add({ label: 'Gerät', detail: true, state: 'same', text: 'Version 1.0 · M-00FA_A-F004-10-3E30' });
        const report = el('div', 'import-report', {}, el('section', 'import-report-section is-warnings', {}, el('h3', '', { text: 'Fehler' }),
          el('ul', 'import-report-list', {}, el('li', '', { text: 'Das Speicherabbild gehört zu einer anderen Version dieser Applikation.' }))), el('p', '', { text: 'Das Gerät wurde nicht verändert.' }));
        d.finish(report);
      }, { title: 'Rekonstruktion', file: { name: 'Zisterne 1.1.okxmem', size: 43000 }, steps: [], log: true, total: 4 });
      const stepsOf = (...ids) => ids.map((id) => ({ id, label: ({ connect: 'Verbinden', detect: 'Applikation prüfen', device: 'Gerät anlegen', memory: 'Speicher lesen', params: 'Parameter', groups: 'Gruppenadressen und Verknüpfungen' })[id] }));
      const ALL = ['connect', 'detect', 'device', 'memory', 'params', 'groups'];
      const mk = (texts, running) => {
        const item = createProgressItem(stepsOf(...ALL));
        for (const [id, text] of Object.entries(texts)) setProgressStep(item, id, { state: 'ok', text });
        if (running) setProgressStep(item, running.id, { state: 'running', progress: running.progress, text: running.text });
        return item;
      };
      const reconShot = (entries, props, after) => {
        const d = createReconstructDialog(document.body, { subtitle: '3 Geräte', entries, ...props });
        after?.(d);
        const copy = d.element.cloneNode(true);
        d.finish();
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const done1 = mk({ connect: 'Gerät antwortet', detect: 'Logikmodul v1.2', device: 'Gerät angelegt', memory: '21.115 Byte gelesen', params: '418 Parameter', groups: '12 Gruppenadressen, 20 Verknüpfungen' });
      const run2 = mk({ connect: 'Gerät antwortet', detect: 'Sensormodul v0.9', device: 'Gerät angelegt' }, { id: 'memory', progress: 0.42, text: '8.870 von 21.115 Byte' });
      const wait3 = createProgressItem(stepsOf(...ALL));
      const rec = (id, name, item, report) => ({ id, name, item, report: () => report ?? {} });
      const running3 = reconShot([
        rec('a', '1.1.5 Logikmodul', done1, { summary: '418 Parameter, 12 Gruppenadressen, 20 Verknüpfungen übernommen', hints: ['Wert im Gerät ungültig: Zyklischer Analysereset = 132'] }),
        rec('b', '1.1.6 Sensormodul', run2), rec('c', '1.1.7 Taster 4fach', wait3)], {});
      const bad3 = mk({ connect: 'Gerät antwortet', detect: 'Taster v2.0' });
      setProgressStep(bad3, 'device', { state: 'error', text: 'Adresse 1.1.7 ist schon vergeben.' });
      const ended = reconShot([
        rec('a', '1.1.5 Logikmodul', mk({ connect: 'Gerät antwortet', detect: 'Logikmodul v1.2', device: 'Gerät angelegt', memory: '21.115 Byte gelesen', params: '418 Parameter', groups: '12 Gruppenadressen, 20 Verknüpfungen' }),
          { summary: '418 Parameter, 12 Gruppenadressen, 20 Verknüpfungen übernommen', open: { label: 'Im Projekt öffnen', href: '#' } }),
        rec('c', '1.1.7 Taster 4fach', bad3, { error: 'Adresse 1.1.7 ist schon vergeben.' })], { subtitle: '2 Geräte' }, (d) => d.finish());
      body.append(el('div', 'sg-col', {},
        sample('läuft: 2 von 4 erledigt (importiert, übersprungen), zweite Datei wird hochgeladen (45 %), „Abbrechen“', frame('sg-scrim', '', running)),
        sample('abgeschlossen: übersprungen, Konflikt mit „Trotzdem importieren“, überschrieben, Fehler; „Schließen“', frame('sg-scrim', '', done)),
        sample('Katalog-Import mit Prüfung im Server: erste Datei importiert, zweite „Wird geprüft … (Stufe 2 von 4)“ mit anteiligem Balken, dritte „Abgebrochen – nicht importiert“', frame('sg-scrim', '', checking)),
        sample('„In den Projektkatalog übernehmen“ am Ende: Zeile „Übernommen“, gelbe Zeile „Übernommen – <Hinweis>“, Fehlerzeile, Notiz „n von m Einträgen …“, Balken 100 %, „Schließen“', frame('sg-scrim', '', held)),
        sample('Projekt-Import in Schritten: fünf erledigt mit Kurzinfo, „Geräte und Parameterwerte“ läuft (57 von 137), „Speichern“ ausstehend', frame('sg-scrim', '', stepped)),
        sample('Rekonstruktion aus .okxmem (mitlaufend): Schritte und Runden eingerückt, Teilimport als gelber Hinweis mit Zahl, „Übernehmen“ erledigt', frame('sg-scrim', '', logged)),
        sample('Rekonstruktion mit Fehler: „Applikation prüfen“ rot, beide Applikationen, Bericht „Das Gerät wurde nicht verändert.“, „Schließen“', frame('sg-scrim', '', failed)),
        sample('Dialog „Rekonstruktion“, drei Geräte im Lauf: erstes fertig mit gelbem Hinweis (zugeklappt), zweites liest den Speicher (Schritte offen, Balken, „8.870 von 21.115 Byte“), drittes wartet; „1 von 3 Geräten“, „Abbrechen“', frame('sg-scrim', '', running3)),
        sample('Dialog „Rekonstruktion“ am Ende: fertiges Gerät mit Zusammenfassung und „Im Projekt öffnen“, Gerät mit rotem Fehler (Schritt „Gerät anlegen“ rot, aufgeklappt), Zusammenfassung, „Schließen“', frame('sg-scrim', '', ended))));
      const app = (n) => ({ manufacturer: 0xFA, number: n, version: 0x12 });
      const appId = (n) => `M-00FA_A-${n.toString(16).toUpperCase().padStart(4, '0')}-12-0000`;
      const item = (id, n, text, order) => ({ id, appId: appId(n), name: text, product: { text, orderNumber: order } });
      const catalog = { project: [{ id: 'M-00FA_H-1_P-1', apps: [{ id: appId(0xA0F0), name: 'Logikmodul', reconstructable: 'yes' }, { id: appId(0xA0F1), name: 'Sensormodul', reconstructable: 'no' }],
        items: [item('M-00FA_H-1_P-1_CI-1', 0xA0F0, 'Logikmodul', 'OAM-LOGIC'), item('M-00FA_H-1_P-1_CI-2', 0xA0F1, 'Sensormodul 2fach', 'OAM-SENS2'), item('M-00FA_H-1_P-1_CI-3', 0xA0F1, 'Sensormodul 4fach', 'OAM-SENS4')] }], global: [] };
      const found = (ia, address, application, extra = {}) => ({ ia, address, state: 'read', application, mask: 0x07B0, manufacturer: 0xFA, serial: '00FA00000001', ...extra });
      const prepRows = (list) => (index) => lineScanRows(list, new Map(), { compare: true, index });
      const okRows = prepRows([found(0x1105, '1.1.5', app(0xA0F0)), found(0x1106, '1.1.6', app(0xA0F1))]);
      const blockedRows = prepRows([found(0x1105, '1.1.5', app(0xA0F0)), found(0x1107, '1.1.7', app(0xA0F0), { conflict: { kinds: ['identity'], masks: [], serials: [] } }), found(0x1108, '1.1.8', { empty: true })]);
      const onlineRows = prepRows([found(0x1109, '1.1.9', app(0xB001)), found(0x110A, '1.1.10', app(0xB002))]);
      const onlineItem = (id, name, order, appKey, versionNum) => ({ id, name, order, manufacturer: 'OpenKNX', app: appKey, versionNum });
      const onlineApi = { search: async (q, m, { app: base }) => ({ items: base === 'M-00FA_B001'
        ? [onlineItem('B1', 'Logikmodul', 'OK-LOG-1', 'M-00FA_B001_12', 0x12), onlineItem('B2', 'Logikmodul kompakt', 'OK-LOG-2', 'M-00FA_B001_12', 0x12)]
        : [onlineItem('B3', 'Sensormodul', 'OK-SEN-1', 'M-00FA_B002_10', 0x10)] }) };
      const prepShot = async (rowsFor, catalogs, subtitle, online = null, wait = 30) => {
        const d = createReconstructDialog(document.body, { subtitle, prepare: { api: {}, project: 'Beispiel', canAdd: true, catalogs, rowsFor, online, onStart: async () => {} } });
        await new Promise((r) => setTimeout(r, wait));
        const copy = d.element.cloneNode(true);
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const prep = el('div', 'sg-col');
      body.append(prep);
      return async () => {
        prep.append(
          sample('Vorbereitung vor dem Lauf, Zustand „Laden“: Hinweis „Die Kataloge werden geladen …“, „Rekonstruieren“ gesperrt (Tooltip mit demselben Grund), „Abbrechen“', frame('sg-scrim', '', await prepShot(okRows, () => new Promise(() => {}), '2 Geräte'))),
          sample('Vorbereitung bereit: Hinweis, „Was lesen?“ mit zwei Kästchen, je Gerät Name, Applikation, Katalog, Produkt (zweites Gerät als Auswahlliste), Rekonstruierbar, „Parameter übernehmen“ (bei „nein“ des Herstellers abgewählt); „Rekonstruieren“ (primär) und „Abbrechen“', frame('sg-scrim', '', await prepShot(okRows, async () => catalog, '2 Geräte'))),
          sample('Vorbereitung mit gesperrten Geräten: Adresskonflikt und fehlende Applikation grau mit gelbem Grund; das ausführbare Gerät bleibt wählbar, „Rekonstruieren“ frei', frame('sg-scrim', '', await prepShot(blockedRows, async () => catalog, '3 Geräte'))),
          sample('Vorbereitung mit Fehler: rote Meldung statt der Geräteliste, „Rekonstruieren“ gesperrt', frame('sg-scrim', '', await prepShot(() => { throw new Error('Die Gerätedaten konnten nicht gelesen werden.'); }, async () => catalog, '2 Geräte'))),
          sample('Vorbereitung mit Online-Katalog (nur Editor): erstes Gerät mit zwei Treffern (Name · Bestellnummer · Hersteller) und Knopf „Aus dem Online-Katalog laden“, zweites Gerät mit grauem Hinweis „Im Online-Katalog nur Version 1.0.“', frame('sg-scrim', '', await prepShot(onlineRows, async () => catalog, '2 Geräte', { api: onlineApi, lang: () => 'de-DE', importFiles: async () => {} }, 150))),
          sample('Vorbereitung mit Online-Katalog nicht erreichbar: je Gerät roter Hinweis „Online-Katalog nicht erreichbar: …“ (`.is-error`)', frame('sg-scrim', '', await prepShot(onlineRows, async () => catalog, '2 Geräte', { api: { search: async () => { throw new Error('Keine Verbindung zum Server.'); } }, lang: () => 'de-DE', importFiles: async () => {} }, 150))));
      };
    } },

  { name: 'snapshot-dialog', group: 'Überlagerungen', title: 'Listendialog Sicherungen', css: 'src/shared/design/components/snapshot-dialog.css', api: 'snapshot-dialog.js: createSnapshotDialog(host, { title, icon, columns, rows, actions, note, empty, onAction, onClose }) → { result, element, update, selected, destroy } · project-snapshots.js: Abläufe',
    intro: 'Sicherungen eines Projekts (Editor, 2026-10-22/23; Gerüst, Größe L): gemeinsame Liste der automatischen (Checkpoints) und manuellen Sicherungen mit Art, Name/Anlass, Datum und Größe, gewählte Zeile, Aktionen als Werkzeugleiste unter dem Kopf (.dlg-bar, tool-btn; gesperrt ohne passende Zeile), „Schließen“ (primär) in der Fußleiste; leere Liste mit Hinweis. Eigener Entwurf – Maße und Farben wie die Dateiliste des Import-Dialogs.',
    build(body) {
      const shot = (props, select) => {
        const d = createSnapshotDialog(document.body, props);
        if (select) d.element.querySelector(`.snapshot-row[data-id="${select}"]`)?.click();
        const copy = d.element.cloneNode(true);
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const columns = [{ key: 'kind', label: 'Art', width: '120px' }, { key: 'name', label: 'Text / Anlass' }, { key: 'created', label: 'Datum', width: '170px' }, { key: 'size', label: 'Größe', width: '80px', cls: 'is-right' }];
      const cell = (text, icon) => ({ text, icon });
      const rows = [
        { id: 'a1', kind: 'backup', cells: { kind: cell('Manuell', 'content-save-outline'), name: cell('Haus – 22.10.2026', 'lock-outline'), created: '22.10.2026 10:15:00', size: '2.048 KiB' } },
        { id: 'c2', kind: 'checkpoint', cells: { kind: cell('Automatisch', 'history'), name: cell('Vor dem Löschen eines Geräts', 'lock-outline'), created: '22.10.2026 09:40:12', size: '2.048 KiB' } },
        { id: 'c1', kind: 'checkpoint', cells: { kind: cell('Automatisch', 'history'), name: cell('Nach Änderungen', 'lock-outline'), created: '22.10.2026 08:30:00', size: '2.048 KiB' } },
      ];
      const warnRows = [{ id: 'w1', kind: 'backup', cells: { kind: cell('Manuell', 'content-save-outline'),
        name: { text: 'Haus – 22.10.2026', icon: 'lock-outline', warn: 'Hinweise zu dieser Sicherung:\n• Ohne Stammdaten gesichert.' }, created: '22.10.2026 10:15:00', size: '2.048 KiB' } }, ...rows.slice(1)];
      const actions = [{ id: 'create', label: 'Sicherung erstellen …', icon: 'content-save-outline', enabled: () => true }, { id: 'restore', label: 'Zurücksetzen …', icon: 'backup-restore' },
        { id: 'remove', label: 'Löschen …', icon: 'delete-outline' }];
      const note = 'Automatische Sicherungen entstehen vor riskanten Aktionen und zeitgesteuert bei Änderungen. Manuelle löscht nur Sie.';
      body.append(el('div', 'sg-col', {},
        sample('manuelle Sicherung gewählt', frame('sg-scrim', '', shot({ title: 'Sicherungen – Projekt „Haus“', columns, rows, actions, note }, 'a1'))),
        sample('automatische Sicherung gewählt', frame('sg-scrim', '', shot({ title: 'Sicherungen – Projekt „Haus“', columns, rows, actions, note }, 'c2'))),
        sample('Sicherung mit Hinweisen des Exportberichts: Warnsymbol (alert-outline, --color-warning-border) hinter dem Namen, Tooltip mit den Hinweisen', frame('sg-scrim', '', shot({ title: 'Sicherungen – Projekt „Haus“', columns, rows: warnRows, actions, note }, 'w1'))),
        sample('leer: Hinweistext statt Liste, Aktionen ohne Zeile gesperrt', frame('sg-scrim', '', shot({ title: 'Sicherungen – Projekt „Haus“', columns, rows: [], actions, note,
          empty: 'Noch keine Sicherungen. Automatische entstehen vor riskanten Aktionen und zeitgesteuert bei Änderungen, eine manuelle legt „Sicherung erstellen …“ an.' })))));
    } },

  { name: 'online-catalog', group: 'Überlagerungen', title: 'Dialog „Online-Katalog“', css: 'src/shared/design/components/online-catalog.css', api: 'online-catalog-dialog.js: createOnlineCatalogDialog(host, { api, lang, importFiles, catalogList, onClose }) → { result, element, ready, selected, update, destroy }',
    intro: 'Online-Katalog der KNX Association durchsuchen (nur Editor, 2026-10-23; Gerüst, Größe XL): Markt, Hersteller, Suche, „Aktualisieren“ in der Werkzeugleiste (.dlg-bar); Trefferliste im Stil des Katalogs mit Spalte „Im Katalog“; Stand und Treffer links in der Fußleiste, rechts „In den Katalog laden“ (primär) und „Schließen“. Eigener Entwurf – Maße und Farben wie Katalog und Listendialog.',
    build(body) {
      const item = (id, manufacturer, name, order, application, version, secure) => ({ id, manufacturer, name, order, application, app: `M-0001_00${id}_10`, version, medium: 'TP', secure, langs: ['de-DE'], lang: 'de-DE' });
      const items = [item('A1', 'OpenKNX', 'Logikmodul', 'OK-LOG-1', 'Logik', '1.2', true), item('A2', 'OpenKNX', 'Sensormodul', 'OK-SEN-1', 'Sensor', '0.9', false), item('A3', 'Beispiel AG', 'Taster 4fach', 'BSP-4T', 'Taster', '2.0', false)];
      const api = { onlineCatalog: {
        status: async () => ({ market: 'DE', markets: [{ id: 'DE', name: 'Deutschland', names: { 'de-DE': 'Deutschland' } }], fetchedAt: '2026-10-23T10:00:00Z', count: 31234, manufacturers: 255, manufacturerList: [{ id: 1, name: 'Beispiel AG', count: 1 }, { id: 2, name: 'OpenKNX', count: 2 }] }),
        search: async () => ({ total: items.length, items }), refresh: async () => ({}), download: async () => ({}),
      } };
      const shot = async () => {
        const d = createOnlineCatalogDialog(document.body, { api, lang: () => 'de-DE', catalogList: async () => [{ apps: [{ id: 'M-0001_A-00A2-10-0000' }] }] });
        await d.ready;
        const input = d.element.querySelector('input'); input.value = 'o'; input.dispatchEvent(new Event('input'));
        await new Promise((r) => setTimeout(r, 400));
        d.element.querySelector('tr.data-row')?.click();
        const copy = d.element.cloneNode(true);
        copy.querySelector('input').value = 'o';
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const col = el('div', 'sg-col');
      body.append(col);
      return async () => { col.append(sample('Treffer für „o“, erste Zeile gewählt, „In den Katalog laden“ frei; zweite Zeile „Im Katalog“', frame('sg-scrim', '', await shot()))); };
    } },

  { name: 'app-change-dialog', group: 'Überlagerungen', title: 'Dialog „Applikationsprogramm ändern“', css: 'src/shared/design/components/app-change-dialog.css', api: 'app-change-dialog.js: createAppChangeDialog(doc, { deviceLabel, fromName, toName, onCancel }) → { step(n), progress({ pct, title, sub }), showResult(result) → Promise (migrate | reset | null), stale(note), error(text), destroy() }',
    intro: 'Applikationsprogramm ändern in vier Schritten (APP-40; Gerüst, Größe L): Vorabprüfung → Ergebnis → Übernehmen → Applikation laden, Schrittleiste mit Ladekreisel, Fortschrittsbalken mit Prozent und Unterzeile. Ergebnis: zwei Wahlkarten (Datenübernahme / Standardeinstellung) mit Plakette „empfohlen“, darunter bei Datenübernahme die Reiter „Nicht übernommene Einstellungen“ und „Wegfallende Kommunikationsobjekte“ (Pfad als reiner Text). Fußleiste nur „Fortfahren“ und „Abbrechen“; Abbrechen nur in Schritt 1 und 2.',
    build(body) {
      const shot = (fill, opts = {}) => {
        const d = createAppChangeDialog(document, { deviceLabel: '1.0.49 RC04 SZ OpenKNX: RaumController', fromName: 'RaumController V5.6', toName: 'RaumController V5.7', ...opts });
        fill(d);
        const copy = document.querySelector('dialog.app-change-dialog').cloneNode(true);
        const live = document.querySelectorAll('dialog.app-change-dialog input');
        copy.querySelectorAll('input').forEach((inp, i) => { if (live[i]?.checked) inp.setAttribute('checked', ''); if (live[i]?.disabled) inp.setAttribute('disabled', ''); });
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const path = (...names) => names.map((text, i) => ({ id: String(i), text }));
      const liveDialog = (fill, opts = {}) => {
        const d = createAppChangeDialog(document, { deviceLabel: '1.0.49 RC04 SZ OpenKNX: RaumController', fromName: 'RaumController V5.6', toName: 'RaumController V5.7', ...opts });
        fill(d);
        const dlg = document.querySelector('dialog.app-change-dialog');
        dlg.remove();
        dlg.setAttribute('open', '');
        return dlg;
      };
      const dropped = [
        { text: 'Verfügbare Kanäle', display: '10', reason: 'gibt es in der neuen Version nicht', path: path('Logiken', 'Allgemein') },
        { text: 'Verfügbare Kanäle', display: '99', reason: 'gibt es in der neuen Version nicht', path: path('Präsenzmelder', 'Allgemein') },
        { text: 'Transfer-String', display: 'OpenKNX,cv1,0xAC0D:0x8/LOG:0x40/17', reason: 'Berechnung beim Übernehmen fehlgeschlagen', path: path('Konfigurationstransfer', 'Import') },
      ];
      const migrate = { dropped, warnings: [], coms: [], comSettings: [], mapped: [] };
      const result = (compat, mig) => ({ compat, ways: changeWays(compat), variants: { migrate: mig, reset: { links: 14 } } });
      const run = (n, p) => (d) => { d.step(n); d.progress(p); };
      body.append(el('div', 'sg-col', {},
        sample('Schritt 1: Vorabprüfung (Abbrechen)', frame('sg-scrim', '', shot(run(1, { pct: 45, title: 'Update-Pfad wird ermittelt …', sub: 'Werte übertragen, Durchgang 2 von 3' })))),
        sample('Ergebnis, Upgrade: Datenübernahme empfohlen und gewählt, Reiter mit Listen', frame('sg-scrim', '', liveDialog((d) => { void d.showResult(result('upgrade', migrate)); }))),
        sample('Ergebnis, Downgrade: Standardeinstellung empfohlen, Datenübernahme „nicht vorgesehen“ mit Warnzeile', frame('sg-scrim', '', liveDialog((d) => { void d.showResult(result('revert', migrate)); }, { fromName: 'RaumController V5.7', toName: 'RaumController V5.6' }))),
        sample('Ergebnis ohne Migrationsweg: Datenübernahme ausgegraut, nur Standardeinstellung', frame('sg-scrim', '', liveDialog((d) => { void d.showResult(result('incompatible', null)); }))),
        sample('Schritt 3: Übernehmen (nicht schließbar, Abbrechen gesperrt)', frame('sg-scrim', '', shot(run(3, { pct: 60, title: 'Einstellungen werden übernommen …', sub: 'Berechnungen ausführen …' })))),
        sample('Schritt 4: Applikation laden', frame('sg-scrim', '', shot(run(4, { pct: 85, title: 'Applikation wird geladen …', sub: 'Parameter und Kommunikationsobjekte werden aufgebaut' }))))));
    } },

  { name: 'share-dialog', group: 'Überlagerungen', title: 'Dialog „Projekt teilen“', css: 'src/shared/design/components/share-dialog.css', api: 'share-dialog.js: createShareDialog(host, { project, selected, name, onClose }) → { result, element, update, destroy } · askShare(opts) → Promise ({ devices, name } | null)',
    intro: 'Support-Export (Editor, 2026-10-22; Gerüst, Größe L): Geräte nach Linie wählen, Suche, „Alle“/„Keine“, Zusammenfassung als Status links in der Fußleiste, rechts „Teilen“ (primär) und „Abbrechen“. Linien-Kästchen unbestimmt bei gemischter Wahl, Geräte ohne Produktdaten grau und gesperrt, „Teilen“ gesperrt ohne Wahl. Eigener Entwurf – Maße und Farben wie der Listendialog.',
    build(body) {
      const shot = (props, query) => {
        const d = createShareDialog(document.body, props);
        if (query) { const s = d.element.querySelector('.share-search input'); s.value = query; s.dispatchEvent(new Event('input')); }
        const copy = d.element.cloneNode(true);
        const live = d.element.querySelectorAll('input');
        copy.querySelectorAll('input').forEach((inp, i) => {
          inp.value = live[i].value;
          if (live[i].checked) inp.setAttribute('checked', '');
          inp.checked = live[i].checked;
          inp.indeterminate = live[i].indeterminate;
          if (live[i].disabled) inp.setAttribute('disabled', '');
        });
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const topology = { areas: [
        { address: 0, name: 'Backbone', lines: [] },
        { address: 1, name: 'Haus', lines: [{ address: 1, name: 'Erdgeschoss' }, { address: 2, name: 'Obergeschoss' }] },
      ] };
      const product = (text) => ({ text, orderNumber: '' });
      const devices = [
        { id: 'd1', name: 'Taster 4fach', address: '1.1.1', pid: 'P-1', product: product('Taster 4fach') },
        { id: 'd2', name: 'Schaltaktor 8fach', address: '1.1.2', pid: 'P-2', product: product('Schaltaktor 8fach') },
        { id: 'd3', name: 'Präsenzmelder', address: '1.2.1', pid: 'P-3', product: product('Präsenzmelder') },
        { id: 'd4', name: 'Netzteil', address: '1.1.3', product: product('') },
      ];
      const project = { devices, topology, groupAddresses: { mains: [] } };
      body.append(el('div', 'sg-col', {},
        sample('Vorwahl eines Geräts: Linie 1.1 gemischt (unbestimmt, 1/2), Netzteil ohne Produktdaten grau und gesperrt', frame('sg-scrim', '', shot({ project, selected: ['d1'], name: 'Support-Export' }))),
        sample('keine Wahl: „Teilen“ gesperrt, Zusammenfassung „Keine Geräte gewählt“', frame('sg-scrim', '', shot({ project, selected: [], name: 'Support-Export' }))),
        sample('leere Suche: Hinweis statt Liste', frame('sg-scrim', '', shot({ project, selected: ['d1', 'd2'], name: 'Support-Export' }, 'zzz')))));
    } },

  { name: 'device-info', group: 'Überlagerungen', title: 'Geräteinfo', css: 'src/shared/design/components/device-info.css', api: 'device-info.js: createDeviceInfo(ctx, { pollMs, onChanged }) → { open({ project, device, address }), close, element } · infoSections(view) · infoTable(section) · infoText · infoHtml',
    intro: 'Geräteinfo eines Projektgeräts (Editor, Kontextmenü „Geräteinfo abfragen“, 2026-10-23): Dialog auf dem Gerüst (Größe XL, feste Höhe) – Kopf mit Symbol und Titel, Werkzeugleiste (Speichern, Kopieren | Gruppenadressen lesen, Rekonstruieren …), je Abschnitt eine einfache Tabelle Element/Wert, Fußleiste mit Status/Fortschritt links und „Schließen“ (primär) rechts. Kein ETS-Vorbild (bewusst eigenes Design).',
    build(body) {
      const info = { address: '1.0.59', reachable: true, mask: 0x07b0, manufacturer: 0xfa, serial: '00FA:E7494B31', orderInfo: '4F70656E4B6E78526175', hardwareType: '0000A0125400', progMode: false, loadState: 1, runState: null,
        application: { manufacturer: 0xfa, number: 0xa012, version: 0x54, empty: false, source: 'property' }, conflict: null, progModeDevices: [], apduDevice: 254, apdu: null, firmware: { magic: 3, version: 5, revision: 4 }, tables: { address: 1, association: 1, groupObject: 1 } };
      const project = { name: 'RaumController', appId: 'M-00FA_A-A012-54-1111', appName: 'RaumController V5.4', manufacturerId: 'M-00FA', manufacturer: 'KNX Association', reconstructable: 'yes' };
      const groups = { gas: 3, links: 2, hasProject: true, issues: [], rows: [
        { ga: 0x0801, asap: 1, state: 'same', text: '1/0/1', name: 'Licht Küche', ko: '1 Schalten' }, { ga: 0x0802, asap: 1, state: 'extra', text: '1/0/2', name: '', ko: '1 Schalten' }, { ga: 0x0900, asap: 9, state: 'missing', text: '1/1/0', name: 'Dimmen', ko: '9 Wert' }] };
      const shot = (view, footer, loading = '') => {
        const btn = (icon, text, off) => el('button', 'tool-btn', { type: 'button', ...(off && { disabled: '' }) }, el('span', `mdi mdi-${icon}`), el('span', '', { text }));
        const f = createDialogFrame({ kind: 'info', size: 'xl', title: infoTitle('1.0.59'), icon: 'information-outline', bar: true, className: 'devinfo' });
        f.bar.append(btn('content-save-outline', 'Speichern'), btn('content-copy', 'Kopieren'),
          el('span', 'tool-sep'), btn('table-search', 'Gruppenadressen lesen'), btn('hammer-wrench', 'Rekonstruieren …'));
        f.body.append(loading === 'main' ? el('div', 'devinfo-content is-loading', {}, loadingBox('Geräteinfo wird abgefragt …'))
          : el('div', 'devinfo-content', {}, ...infoSections(view).map(infoTable), ...(loading === 'groups' ? [el('section', 'devinfo-section', { 'data-section': 'groups' }, el('h2', '', { text: 'Gruppenadressen' }), loadingBox('Gruppenadressen werden gelesen …', true))] : [])));
        f.statusEl.append(el('span', 'devinfo-status', { text: footer }));
        f.setButtons([el('button', 'msg-btn is-primary', { type: 'button', text: 'Schließen' })]);
        f.dialog.setAttribute('open', '');
        Object.assign(f.dialog.style, { position: 'relative', margin: '0', height: loading === 'main' ? '360px' : 'auto' });
        return f.dialog;
      };
      body.append(el('div', 'sg-col', {},
        sample('Zustand „lädt“: die Abfrage läuft, noch keine Abschnitte – Ladesymbol mit Text mittig im Inhalt', frame('sg-scrim', '', shot({ info }, 'Lese das Gerät …', 'main'))),
        sample('„Gruppenadressen lesen“ läuft: kleines Ladesymbol im Abschnitt, die übrigen Abschnitte bleiben stehen', frame('sg-scrim', '', shot({ info, project }, 'Lese die Gruppenadressen …', 'groups'))),
        sample('Ergebnis der Abfrage: Allgemein, Applikationsprogramm, Gruppenkommunikation, APDU, Projekt', frame('sg-scrim', '', shot({ info, project }, ''))),
        sample('Nach „Gruppenadressen lesen“: Abgleich der Tabellen im Gerät mit den Verknüpfungen des Projekts (gleich · fehlt im Gerät · nur im Gerät)', frame('sg-scrim', '', shot({ info: { ...info, groups }, project }, '3 Gruppenadressen und 2 Verknüpfungen im Gerät')))));
    } },

  { name: 'add-dialog', group: 'Überlagerungen', title: 'Hinzufügen-Dialog', css: 'src/shared/design/components/add-dialog.css', api: 'add-dialog.js: createAddDialog(host, { title, under, rows: [{ name, usage?, medium? }], placeholder, usages?, medias?, numbers?, paste?, brief?, max, onClose }) → { result, element, update, destroy } · askAdd(props) → Promise ({ rows: [{ name, usage?, medium?, number? }], mode?, start? } | { count, mode, start, offset, numbers } | null) · topology-add-dialog.js: askTopologyAdd(…) (Hülle mit Spalte „Medientyp“)',
    intro: 'Hinzufügen-Dialog nach dem Vorbild „Linien hinzufügen“ (PFA-14, EINST-14) für alle Orte, auf dem Dialog-Gerüst (Größe M, 480 px): Titel einzeilig „<Art> hinzufügen“ mit gedämpftem „unter <Ziel>“, keine Unterzeile. Zeilen als Raster aus Name (flexibel, Platzhalter = Standardname), optional Nutzung (140, nur Räume) bzw. Medientyp (80) und „+“ + Papierkorb (51) am Zeilenende; jede Zeile ist genau ein Element, keine Spalte „Anzahl“. Optional die Gruppe „Adresse erzeugen“ (Auffüllen · Anhängen · Starte mit [Adressfeld], fester Teil grau, Eingabe wählt „Starte mit“, Live-Prüfung: Feld bzw. Option rot, OK gesperrt). Variante `paste` („Inhalte einfügen“, GA-16): statt der Zeilen „Anzahl der Kopien“ (Zahlfeld mit Spinner, ab 1), die Kurzbeschreibung der Inhalte als gedämpfte Zeile, in „Adresse erzeugen“ zusätzlich „Versatz“ (Zahlfeld, auch negativ). Fußleiste „OK“/„Abbrechen“, ✕ im Kopf. Nur Editor (Projekte).',
    build(body) {
      const gaNumbers = { min: 0, max: 255, taken: new Set([1, 2, 3]), prefix: '1/2/', label: (n) => `1/2/${n}`, wide: true };
      const shot = (props, drive) => {
        const d = createAddDialog(document.body, props);
        drive?.(d.element);
        const copy = d.element.cloneNode(true);
        const live = d.element.querySelectorAll('input');
        copy.querySelectorAll('input').forEach((inp, i) => { inp.value = live[i].value; if (live[i].checked) inp.setAttribute('checked', ''); inp.checked = live[i].checked; });
        d.destroy();
        copy.setAttribute('open', '');
                return copy;
      };
      const tshot = (props, drive) => {
        askTopologyAdd(props);
        const d = [...document.querySelectorAll('dialog.topology-add')].at(-1);
        drive?.(d);
        const copy = d.cloneNode(true);
        const live = d.querySelectorAll('input');
        copy.querySelectorAll('input').forEach((inp, i) => { inp.value = live[i].value; if (live[i].checked) inp.setAttribute('checked', ''); inp.checked = live[i].checked; });
        d.querySelector('.is-cancel').click();
        copy.setAttribute('open', '');
        return copy;
      };
      const cshot = (props) => {
        const d = createCatalogAddDialog(document.body, props);
        const copy = d.element.cloneNode(true);
        const live = d.element.querySelectorAll('input');
        copy.querySelectorAll('input').forEach((inp, i) => { inp.value = live[i].value; });
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      const cViews = [{ value: 'topology', label: 'Topologie' }, { value: 'buildings', label: 'Gebäude' }, { value: 'trades', label: 'Gewerke' }];
      const cTargets = { topology: [{ value: 'line:1.1', label: '1.1 Hauptlinie' }, { value: 'line:1.2', label: '1.2 Obergeschoss' }, { value: 'none', label: 'Keiner Linie zugewiesen' }],
        buildings: [{ value: 'space:r1', label: 'Haus › Erdgeschoss › Wohnzimmer' }, { value: 'noroom', label: 'Keinem Raum zugewiesen' }], trades: [] };
      const cProducts = [{ name: 'Binäreingang 4fach', order: 'BE-4' }, { name: 'Schaltaktor 8fach 16 A mit Strommessung und Handbetätigung', order: 'SA-8.16' }];
      body.append(el('div', 'sg-col', {},
        sample('Geräte hinzufügen aus dem Katalog (START-19, Größe L): Produktliste „Name (Bestellnummer)“ über der zweizeiligen Tabelle Anzahl 74 | Sicht 150 | Ziel (Rest), Klapplisten wie im Eigenschaften-Panel, Fußleiste „Hinzufügen“/„Abbrechen“', frame('sg-scrim', '', cshot({ products: cProducts, views: cViews, view: 'topology', value: 'line:1.1', count: 2, targetsOf: (v) => cTargets[v] }))),
        sample('Sicht ohne Ziel (Gewerke ohne Gewerk): Ziel gesperrt, Hinweis darunter, „Hinzufügen“ gesperrt', frame('sg-scrim', '', cshot({ products: [cProducts[0]], views: cViews, view: 'trades', value: null, count: 1, targetsOf: (v) => cTargets[v] }))),
        sample('Ohne „Adresse erzeugen“ (eine Zeile: Papierkorb ausgeblendet): Funktion „Licht schalten“ unter „Wohnen“, Platzhalter = Standardname', frame('sg-scrim', '', shot({ title: 'Licht schalten hinzufügen', under: 'unter „Wohnen“', placeholder: 'Licht schalten', rows: [{ name: '' }] }))),
        sample('Gruppenadressen unter Mittelgruppe 1/2, zwei Zeilen (Papierkorb sichtbar), „Auffüllen (erste freie)“ gewählt; fester Teil „1/2/“ grau im Adressfeld', frame('sg-scrim', '', shot({ title: 'Gruppenadressen hinzufügen', under: 'unter „1/2 Beleuchtung“', placeholder: 'Neue Gruppenadresse', rows: [{ name: 'Schalten' }, { name: 'Status' }], numbers: gaNumbers }))),
        sample('Gruppenadressen: Fehlerfall – „Starte mit 1“ ist vergeben: nur das Adressfeld rot (Tooltip), OK gesperrt', frame('sg-scrim', '', shot({ title: 'Gruppenadressen hinzufügen', under: 'unter „1/2 Beleuchtung“', placeholder: 'Neue Gruppenadresse', rows: [{ name: '' }], numbers: gaNumbers }, (d) => { const i = d.querySelector('.ui-address input'); i.value = '1'; i.dispatchEvent(new Event('input', { bubbles: true })); }))),
        sample('Variante „Inhalte einfügen“ (paste): „Anzahl der Kopien“ statt der Zeilen, Kurzbeschreibung gedämpft darüber, „Adresse erzeugen“ mit vierter Wahl „Versatz“', frame('sg-scrim', '', shot({ title: 'Inhalte einfügen', under: 'unter „1/2 Beleuchtung“', brief: '2 Gruppenadressen „Schalten“, „Status“', paste: true, max: 99, numbers: { ...gaNumbers, sources: [1, 2] } }))),
        sample('Räume hinzufügen mit Spalte „Nutzung“ (140): Name flexibel, Klappliste mit Rahmen und Chevron wie im Eigenschaften-Panel, Papierkorb und „+“', frame('sg-scrim', '', shot({ title: 'Räume hinzufügen', under: 'unter „Erdgeschoss“', placeholder: 'Raum', rows: [{ name: 'Wohnzimmer', usage: 'livingroom' }, { name: 'Zimmer', usage: '' }],
          usages: [{ value: '', label: '-' }, { value: 'livingroom', label: 'Wohnzimmer' }, { value: 'kitchen', label: 'Küche' }] }))),
        sample('Topologie anlegen: Linien unter Bereich 1, zwei Zeilen, „Auffüllen (erste freie)“ – Titel einzeilig mit gedämpftem „unter 1.0“, Papierkorb nur ab der zweiten Zeile', frame('sg-scrim', '', tshot({ kind: 'line', title: 'Linien hinzufügen', under: 'unter 1.0', medias: ['TP', 'RF'], defaultMedium: 'TP', prefix: '1.', taken: new Set([1, 2]), label: (n) => `Linie 1.${n}` }, (d) => { d.querySelector('[data-row="add"]').click(); d.querySelectorAll('.add-dialog-name')[1].value = 'Außen'; }))),
        sample('Topologie anlegen: Bereiche unter dem Backbone, „Starte mit 5“ (Adressfeld „[5].0“)', frame('sg-scrim', '', tshot({ kind: 'area', title: 'Bereiche hinzufügen', under: 'unter Backbone', medias: ['TP', 'RF', 'IP'], defaultMedium: 'TP', suffix: '.0', taken: new Set([1, 2]), label: (n) => `Bereich ${n}` }, (d) => { const i = d.querySelector('.ui-address input'); i.value = '5'; i.dispatchEvent(new Event('input', { bubbles: true })); }))),
        sample('Topologie anlegen: Segmente unter Linie 1.1 – ohne „Adresse erzeugen“ (der Editor vergibt die Nummer)', frame('sg-scrim', '', tshot({ kind: 'segment', title: 'Segmente hinzufügen', under: 'unter 1.1', medias: ['TP', 'RF'], defaultMedium: 'TP' }))),
        sample('Topologie anlegen: Fehlerfall – „Starte mit 1“ ist vergeben: nur das Adressfeld rot (Tooltip), OK gesperrt', frame('sg-scrim', '', tshot({ kind: 'line', title: 'Linien hinzufügen', under: 'unter 1.0', medias: ['TP', 'RF'], defaultMedium: 'TP', prefix: '1.', taken: new Set([1, 2]), label: (n) => `Linie 1.${n}` }, (d) => { const i = d.querySelector('.ui-address input'); i.value = '1'; i.dispatchEvent(new Event('input', { bubbles: true })); })))));
    } },
  { name: 'project-home', group: 'Projekte (Editor)', title: 'Startseite', css: 'src/shared/design/components/project-home.css', api: 'project-home.js: createProjectHome(host, { projects, selected, open, onSelect, onOpen, onNew, onRename, onDelete, onImport, onExport, onShare?, onArchive?, onUnarchive?, onSnapshotCreate?, onSnapshots?, coverSrc }) → { element, update, destroy }',
    intro: 'Startseite des Editors, bewusst ohne ETS-Vorbild (Nutzervorgabe 2026-10-23): Werkzeugleiste wie die des Katalogs – links Neues Projekt, Importieren, Exportieren, Teilen (Exportieren/Teilen ohne gewählte Kachel gesperrt, der Grund steht im Tooltip), rechts Sortieren (gestylte Klappliste, gemerkt) und das normale Suchfeld mit Suchverlauf –, darunter direkt die Projekt-Kacheln (die erste Spalte beginnt auf der Linie des ersten Knopfsymbols); ins Archiv verschobene Projekte stehen unter der Überschrift „Archiv“ im selben Raster, gedämpft und mit Archiv-Symbol – nur ansehen; ohne Projekte bzw. Treffer eine gedämpfte Hinweiszeile (`.empty-hint`). Die Kacheln sind wie die der ETS6: 264 × 254 (Schatten 0 2px 5px) mit Platzhalter-Symbol oder Projektbild (264 × 170 ab der Oberkante, gefüllt und mittig beschnitten). Geöffnetes Projekt (Reiter offen): blaue Oberkante 4 px über dem Bild, geschlossen ohne – nie ein weißer Streifen. Ausgewählte Kachel (Eigenschaften, Export): normale Fläche, 1-px-Rahmen innen in Akzentblau und Schatten 0 4px 12px (bewusst nicht wie die ETS6, KACHEL-11). Ohne Projektbild: Symbol im hellblauen Kreis (104 px) auf hellblauem Verlauf, ohne Rahmen. Maus darüber: nur der stärkere Schatten (0 2px 6px), keine graue Fläche; Fokus: blaues Leuchten (0 0 8px); kombiniert gewinnt der Schatten der Maus über das Leuchten und die Auswahl (Rahmen + Schatten) über beide.',
    build(body) {
      const host = el('div', 'sg-flex', { style: 'height:660px' });
      const projects = [
        { id: 'p1', name: 'Eigenheim', description: 'EG, OG, Garten', devices: 12, created: '2024-03-02T09:15:00Z', projectStart: '2013-11-27T21:11:48Z', modified: '2026-10-17T19:00:39Z' },
        { id: 'p2', name: 'Test', description: '', devices: 4, created: '2025-12-01T08:00:00Z', modified: '2025-12-11T18:58:08Z' },
        { id: 'p3', name: 'Garage', description: '', devices: 2, created: '2026-05-04T10:00:00Z', modified: '2026-06-01T07:30:00Z' },
        { id: 'p4', name: 'Altbau', description: '', devices: 7, created: '2022-01-10T08:00:00Z', modified: '2024-05-02T12:00:00Z', archived: true },
        { id: 'p5', name: 'Ferienhaus', description: '', devices: 5, created: '2021-06-01T08:00:00Z', modified: '2023-08-20T09:00:00Z', archived: true, encrypted: true, locked: true },
      ];
      createProjectHome(host, { projects, selected: 'p2', open: ['p1'], onShare: () => {}, onArchive: () => {}, onUnarchive: () => {}, onSnapshotCreate: () => {}, onSnapshots: () => {} });
      force(host.querySelectorAll('.project-tile')[1], 'hover');
      force(host.querySelector('.home-toolbar .tool-btn'), 'hover');
      body.append(sample('Werkzeugleiste, drei Projekte und der Abschnitt „Archiv“ mit zwei archivierten (Standardsortierung „Zuletzt geändert“): „Eigenheim“ geöffnet (blaue Oberkante), „Test“ ausgewählt (Rahmen), „Garage“ und „Neues Projekt“ unter der Maus', frame('sg-wide sg-flex', 'height:660px', host)));
      const found = el('div', 'sg-flex', { style: 'height:360px' });
      createProjectHome(found, { projects, onShare: () => {} });
      const q = found.querySelector('.home-toolbar .search-box input');
      q.value = 'gar';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      body.append(sample('ohne gewählte Kachel: „Exportieren“ und „Teilen“ gesperrt; Suche „gar“ filtert und hebt den Treffer im Namen hervor', frame('sg-wide sg-flex', 'height:360px', found)));
      const none = el('div', 'sg-flex', { style: 'height:360px' });
      createProjectHome(none, { projects: [], onShare: () => {} });
      body.append(sample('leerer Zustand ohne Projekte: eine gedämpfte Zeile „Noch keine Projekte.“ (`.empty-hint`), die Knöpfe stehen in der Werkzeugleiste', frame('sg-wide sg-flex', 'height:360px', none)));
      const miss = el('div', 'sg-flex', { style: 'height:360px' });
      createProjectHome(miss, { projects });
      const qm = miss.querySelector('.home-toolbar .search-box input');
      qm.value = 'xyz';
      qm.dispatchEvent(new Event('input', { bubbles: true }));
      body.append(sample('Suche ohne Treffer: „Keine Projekte gefunden.“', frame('sg-wide sg-flex', 'height:360px', miss)));
      const coverHost = el('div', 'sg-flex', { style: 'height:440px' });
      const covered = [
        { id: 'c1', name: 'Eigenheim', description: '', devices: 137, created: '2026-10-20T08:35:26Z', modified: '2026-10-20T08:35:26Z', cover: true },
        { id: 'c2', name: 'Neues Eigenheim', description: '', devices: 137, created: '2026-10-19T06:12:27Z', modified: '2026-10-19T06:12:27Z', cover: true },
        { id: 'c3', name: 'Ferienhaus', description: '', devices: 8, created: '2026-10-20T16:59:07Z', modified: '2026-10-20T16:59:07Z', cover: true, encrypted: true, locked: true },
      ];
      createProjectHome(coverHost, { projects: covered, selected: 'c2', open: ['c1', 'c3'], coverSrc: () => COVER });
      body.append(sample('mit Projektbild (4:3, gefüllt und mittig beschnitten): „Eigenheim“ geöffnet, „Neues Eigenheim“ geschlossen und ausgewählt, „Ferienhaus“ verschlüsselt und gesperrt',
        frame('sg-wide sg-flex', 'height:440px', coverHost)));
      const stateHost = el('div', 'sg-flex', { style: 'height:990px' });
      const st = (id, name) => ({ id, name, description: '', devices: 0, created: '2026-10-21T08:00:00Z', modified: '2026-10-21T08:00:00Z' });
      createProjectHome(stateHost, { projects: [st('s1', 'Normal'), st('s2', 'Maus darüber'), st('s3', 'Fokus'), st('s4', 'Fokus + Maus'),
        st('s5', 'Ausgewählt + Fokus'), st('s6', 'Ausgewählt + Maus'), st('s7', 'Geöffnet + Fokus'), st('s8', 'Geöffnet + Maus')], selected: 's5', open: ['s7', 's8'] });
      const stTile = (id) => stateHost.querySelector(`.project-tile[data-id="${id}"]`);
      force(stTile('s2'), 'hover'); force(stTile('s3'), 'focus'); force(stTile('s4'), 'hover focus'); force(stTile('s5'), 'focus');
      force(stTile('s7'), 'focus'); force(stTile('s8'), 'hover');
      stTile('s6').classList.add('is-selected'); force(stTile('s6'), 'hover');
      body.append(sample('Maus und Fokus: normal, Maus darüber (stärkerer Schatten, keine graue Fläche), Fokus (Leuchten), Fokus + Maus (Schatten der Maus gewinnt), ausgewählt + Fokus, ausgewählt + Maus (Rahmen + Auswahlschatten bleiben), geöffnet + Fokus, geöffnet + Maus (Akzent bleibt)',
        frame('sg-wide sg-flex', 'height:990px', stateHost)));
      return async () => {
        const imgs = [...coverHost.querySelectorAll('img.tile-cover')];
        await Promise.all(imgs.map((i) => i.decode()));
        for (let k = 0; k < 200 && coverHost.querySelectorAll('canvas.tile-cover-pixels').length < imgs.length; k++) await new Promise((r) => setTimeout(r, 10));
      };
    } },

  { name: 'project-bar', group: 'Projekte (Editor)', title: 'Projektleiste', css: 'src/shared/design/components/project-bar.css', api: 'project-bar.js: createProjectBar(toolbar, props) → { nav, fixed, split, shareBtn, update, destroy }; split-button.js: createSplitButton(props); Klappmenü tool-menu.js: createToolMenu() → { open, close, isOpen, destroy }',
    intro: 'In der Werkzeugleiste (hinter den globalen Zurück/Vor-Knöpfen, siehe Abschnitt „Werkzeugleiste“): Pfadleiste (Bereich blau, Linie grün, aktuelles Segment fett) und am rechten Ende der feste Teilungsknopf „Geteilte Ansicht“ mit ▾ (gedrückt = zweites Panel offen; Klappmenü Aus / Horizontal (Panel unten) / Vertikal (Panel rechts) mit Häkchen am gewählten Eintrag, Nutzerwunsch 2026-10-20). Kein Hinzufügen/Löschen – das bieten die Kontextmenüs von Baum und Tabellen (Nutzervorgabe 2026-10-20). Dazu das Klappmenü (tool-menu.js) in ETS6-Optik, genutzt von der Teilung, der Panel-Auswahl und dem Suchverlauf.',
    build(body) {
      const bar = (props) => {
        const tb = el('div', 'shell-toolbar', {}, el('span', 'spacer'));
        createProjectBar(tb, props);
        return tb;
      };
      const crumbs = [{ label: 'Eigenheim', icon: 'home-city-outline', hash: '#' }, { label: '1.0 TP Hauptlinie', icon: 'lan', iconCls: 'is-tp', hash: '#' },
        { label: '1.1 IP Linie', icon: 'lan', iconCls: 'is-ip', hash: '#' }, { label: '1.2 Funklinie', icon: 'lan', iconCls: 'is-rf', hash: '#' }, { label: '1.1.5 Dimmaktor Flur', ...DEVICE_ICON_PROPS }];
      const first = bar({ crumbs, split: false });
      force(first.querySelectorAll('.project-crumb')[1], 'hover');
      const { B, d } = buildingsDemo({ kind: 'space', space: 'kueche' });
      const roomBar = bar({ crumbs: B.crumbs(d), split: false });
      const readOnlyBar = bar({ crumbs: crumbs.slice(0, 2), split: false, readOnly: true, program: { disabled: true, title: '' }, onShare: () => {} });
      const splitBar = bar({ crumbs: crumbs.slice(0, 3), split: true });
      force(splitBar.querySelector('[data-action="split"]'), 'hover');
      const splitVBar = bar({ crumbs: crumbs.slice(0, 3), split: true, splitDir: 'v' });
      const menuSplit = splitBtn({ on: true, dir: 'v' });
      const splitMenuFrame = frame('sg-wide sg-fixed', 'height:150px', el('div', 'shell-toolbar', {}, el('span', 'toolbar-context', { text: 'Projekt' }), el('span', 'tool-sep'), menuSplit.element));
      const anchor = el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-chevron-down'), el('span', '', { text: 'Klappmenü' }));
      const menuFrame = frame('sg-wide sg-fixed', 'height:212px', el('div', 'shell-toolbar', {}, anchor));
      body.append(el('div', 'sg-col', {},
        sample('Gerät gewählt: Segment unter der Maus; „Geteilte Ansicht“ fest rechts', frame('sg-wide', '', first)),
        sample('Projekt gewählt: nur das Projekt im Pfad', frame('sg-wide', '', bar({ crumbs: crumbs.slice(0, 1), split: false }))),
        sample('Gebäude-Ansicht, Raum „Küche“ gewählt: Pfad mit Orts-Symbolen', frame('sg-wide', '', roomBar)),
        sample('Lesemodus (Projekt wird in einem anderen Fenster bearbeitet): Plakette „Lesemodus“ (`.project-readonly-mark`, Symbol eye-outline) hinter dem Pfad, Knopf „Bearbeitung übernehmen“ (`.project-takeover`) links vor „Programmieren“', frame('sg-wide', '', readOnlyBar)),
        sample('„Geteilte Ansicht“ eingeschaltet (gedrückt, horizontal) und unter der Maus', frame('sg-wide', '', splitBar)),
        sample('„Geteilte Ansicht“ vertikal eingeschaltet (gedrückt, Symbol view-agenda-outline gedreht)', frame('sg-wide', '', splitVBar)),
        sample('Klappmenü der Teilung offen (Abbild des echten Menüs unter dem Hauptknopf): Häkchen-Spalte 16 px, „Vertikal (nebeneinander)“ gewählt (Häkchen, halbfett), „Horizontal“ unter der Maus; Pfeilteil offen', splitMenuFrame),
        sample('Klappmenü (tool-menu.js, Abbild des echten Menüs direkt unter dem Knopf, linksbündig): Einträge 32 px mit Symbol in Art-Farbe, zweiter unter der Maus', menuFrame)));
      return () => {
        menuSplit.drop.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        const sm = document.querySelector('body > .tool-menu-split');
        if (sm) {
          const sr = menuSplit.button.getBoundingClientRect();
          const sf = splitMenuFrame.getBoundingClientRect();
          const sc = sm.cloneNode(true);
          menuSplit.drop.click();
          sc.style.left = `${Math.round(sr.left - sf.left - splitMenuFrame.clientLeft)}px`;
          sc.style.top = `${Math.round(sr.bottom - sf.top - splitMenuFrame.clientTop)}px`;
          force(sc.querySelectorAll('.tool-menu-item')[1], 'hover');
          menuSplit.drop.classList.add('is-open');
          splitMenuFrame.append(sc);
        }
        const menu = createToolMenu();
        const items = B.addFor(buildingsDemo({ kind: 'space', space: 'haus' }).d).menu;
        menu.open({ items, anchor, owner: anchor, onPick: () => {} });
        const m = document.querySelector('body > .tool-menu');
        if (!m) { menu.destroy(); return; }
        const r = anchor.getBoundingClientRect();
        const f = menuFrame.getBoundingClientRect();
        const copy = m.cloneNode(true);
        menu.destroy();
        copy.style.left = `${Math.round(r.left - f.left - menuFrame.clientLeft)}px`;
        copy.style.top = `${Math.round(r.bottom - f.top - menuFrame.clientTop)}px`;
        force(copy.querySelectorAll('.tool-menu-item')[1], 'hover');
        menuFrame.append(copy);
      };
    } },

  { name: 'project-window', group: 'Projekte (Editor)', title: 'Projektfenster', css: 'src/shared/design/components/project-window.css', api: 'project-window.js: createProjectWindow(host, props) → { upper, lower, tree, deviceSlot, update, destroy }; je Panel project-pane.js: createProjectPane(host, props) → { panel, head, tree, deviceSlot, catTreeSlot, catalogSlot, update, destroy }; Klappmenü tool-menu.js',
    intro: 'Je Panel links der Baum (Gebäude | Topologie | Gruppenadressen | Projektkatalog-Navigation; beim Globalen Katalog dessen Herstellerbaum), Mitte Reiter mit Suchfeld und Tabelle (Spalten wie ETS6), Ablageziel beim Ziehen blau. Panel-Auswahl im Kopf als Klappmenü über die ganze Kopfbreite (Symbol, Text, Pfeil rechts; Gebäude, Topologie, Gruppenadressen, Projektkatalog, Globaler Katalog). Mit „Geteilte Ansicht“ ein zweites Panel: horizontal (untereinander, ETS6 „Panels horizontal aufteilen“) unten mit Trenner 12 px über die ganze Breite, vertikal (nebeneinander, lowerDir \'v\') rechts mit senkrechtem Trenner 12 px über die ganze Höhe, jedes Panel mindestens 400 px breit; das aktive Panel hat wie in der ETS6 keine eigene Markierung.',
    build(body) {
      const devices = [
        { id: 'd1', address: '1.1.1', room: '', description: 'Flur', app: 'Dimmer 1.2', manufacturer: 'OpenKNX', order: 'OAM-DIM4', product: 'Dimmermodul 4fach', name: 'Dimmaktor Flur' },
        { id: 'd2', address: '1.1.2', room: '', description: '', app: 'Logikmodul 4.3', manufacturer: 'OpenKNX', order: 'OAM-LOG', product: 'Logikmodul', name: 'Logik' },
      ];
      const nodes = [
        { key: 'search', label: 'Suchordner', icon: 'folder', iconCls: 'is-folder', kids: [{ key: 'none', label: 'Keiner Linie zugewiesen', icon: 'folder', iconCls: 'is-folder', count: 0, drop: true },
          { key: 'dlreq', label: 'Programmieren notwendig', title: 'Geräte, die noch nicht vollständig programmiert sind', icon: 'folder', iconCls: 'is-folder', count: 3, mirror: true },
          { key: 'sfolder:s1', label: 'Alle Dimmer', icon: 'folder-search', iconCls: 'is-folder', count: 2 }] },
        { key: 'line:0.0', label: '0.0 IP Backbone', icon: 'lan', iconCls: 'is-ip', drop: true, kids: [
          { key: 'line:1.0', label: '1.0 TP Hauptlinie', icon: 'lan', iconCls: 'is-tp', drop: true, kids: [{ key: 'line:1.1', label: '1.1 TP Linie', icon: 'lan', iconCls: 'is-tp', drop: true, kids: [{ key: 'tunnel:d1:0', label: `1.1.- ${slotName({ bus: 0 }, 0)}`, ...slotIconProps({ bus: 0 }) }, { key: 'tunnel:d1:1', label: `1.1.- ${slotName({}, 1)}`, ...slotIconProps({}) }] }, { key: 'line:1.2', label: '1.2 Funklinie (RF)', icon: 'lan', iconCls: 'is-rf', drop: true }] }] },
      ];
      const tables = el('div', 'sg-flex', { style: 'height:240px' });
      const wins = [];
      wins.push(createProjectWindow(tables, { panel: 'topology', devices, deviceSel: 'd1', tree: { nodes, selected: 'line:1.1', expanded: new Set(['line:1.0', 'line:1.1']) } }));
      const catalog = el('div', 'sg-flex', { style: 'height:200px' });
      const entries = [
        { id: 'e1', name: 'Dimmermodul 4fach', version: '1.2', manufacturer: 'OpenKNX', file: 'dimmer.knxprod', source: 'globaler Katalog', used: '1 Gerät', usedBy: 1, global: 'Ja', inGlobal: true, removeReason: 'Entfernen: Wird von 1 Gerät verwendet …' },
        { id: 'e2', name: 'Logikmodul', version: '4.3', manufacturer: 'OpenKNX', file: 'logik.knxprod', source: 'Datei', used: 'ungenutzt', usedBy: 0, global: 'Nein', inGlobal: false },
      ];
      wins.push(createProjectWindow(catalog, { panel: 'catalog', entries, entrySel: 'e2', tree: { nodes: [] } }));
      tables.querySelector('.project-devices-list').classList.add('is-drop-target');
      const lineRows = [
        { key: '1.1', address: '1.1', name: 'Außenlinie', description: 'Garten und Garage', medium: 'TP', devices: 12 },
        { key: '1.2', address: '1.2', name: 'Obergeschoss', description: '', medium: 'TP', devices: 7 },
        { key: '1.3', address: '1.3', name: 'Funk', description: 'Funkgeräte', medium: 'RF', devices: 0 },
      ];
      const areaRows = [
        { key: '1.0', address: '1.0', name: 'TP Hauptlinie', description: '', medium: 'TP', devices: 19, icon: 'lan', iconCls: 'is-tp' },
        { key: '2.0', address: '2.0', name: 'Nebengebäude', description: '', medium: 'TP', devices: 3, icon: 'lan', iconCls: 'is-tp' },
        { key: '0.1', address: '0.1', name: '', description: '', medium: 'IP', devices: 0 },
      ];
      const tabs = (lines) => [{ key: 'lines', label: lines, icon: lines === 'Bereiche' ? 'lan' : 'transit-connection-variant' }, { key: 'devices', label: 'Geräte', icon: DEVICE_ICON }];
      const lineWin = (props) => {
        const h = el('div', 'sg-flex', { style: 'height:150px' });
        wins.push(createProjectWindow(h, { panel: 'topology', devices, tree: { nodes, selected: 'line:1.0', expanded: new Set(['line:1.0']) }, center: 'lines', ...props }));
        return h;
      };
      const linesArea = lineWin({ centerTabs: tabs('Linien'), lines: lineRows, lineSel: '1.2' });
      const linesBackbone = lineWin({ centerTabs: tabs('Bereiche'), lines: areaRows, lineSel: '1.0' });
      const devicesTab = lineWin({ centerTabs: tabs('Linien'), lines: lineRows, center: 'devices', deviceSel: 'd1' });
      const statusDevices = [
        { id: 's1', address: '1.1.1', description: 'alle geladen', app: 'Dimmer 1.2', manufacturer: 'OpenKNX', order: 'OAM-DIM4', product: 'Dimmermodul 4fach', loaded: { address: true, application: true, parameters: true, groups: true, config: true }, secureCommissioning: true },
        { id: 's2', address: '1.1.2', description: 'keiner geladen', app: 'Logikmodul 4.3', manufacturer: 'OpenKNX', order: 'OAM-LOG', product: 'Logikmodul', loaded: {} },
        { id: 's3', address: '1.1.3', description: 'nur Adresse', app: 'Logikmodul 4.3', manufacturer: 'OpenKNX', order: 'OAM-LOG', product: 'Logikmodul', loaded: { address: true } },
        { id: 's4', address: '1.1.4', description: 'ohne Gruppenadressen', app: 'Dimmer 1.2', manufacturer: 'OpenKNX', order: 'OAM-DIM4', product: 'Dimmermodul 4fach', loaded: { address: true, application: true, parameters: true, config: true } },
      ];
      const statusWin = lineWin({ centerTabs: tabs('Linien'), lines: lineRows, center: 'devices', devices: statusDevices, deviceSel: 's3' });
      const { B: bB, d: bD } = buildingsDemo({ kind: 'space', space: 'eg' });
      const splitWin = el('div', 'sg-flex', { style: 'height:360px' });
      const gaNodes = [
        { key: 'gsearch', label: 'Suchordner', icon: 'folder', iconCls: 'is-folder', kids: [{ key: 'gunassigned', label: 'Nicht zugeordnete Adressen', icon: 'folder', iconCls: 'is-folder', count: 1 },
          { key: 'sfolder:s2', label: 'Licht', icon: 'folder-search', iconCls: 'is-folder', count: 2 }] },
        { key: 'groot', label: 'Gruppenadressen', icon: 'view-grid-outline', iconCls: 'is-ga-root', kids: [
          { key: 'ga:m0', label: '0 Allgemein', icon: 'view-grid-outline', iconCls: 'is-ga-main', kids: [
            { key: 'ga:m03', label: '0/3 Aktionen', icon: 'view-grid-outline', iconCls: 'is-ga-middle', kids: [
              { key: 'ga:g10', label: '0/3/10 Licht schalten', icon: 'view-grid-outline', iconCls: 'is-ga', dragGa: 'g10', dropCom: true },
              { key: 'ga:g11', label: '0/3/11 Licht Status', icon: 'view-grid-outline', iconCls: 'is-ga', dragGa: 'g11', dropCom: true }] }] }] },
      ];
      const gaRows = [
        { id: 'g10', address: '0/3/10', name: 'Licht schalten', description: '', central: 'Nein', dpt: '1.001 Schalten', length: '1 bit', count: '1', last: '' },
        { id: 'g11', address: '0/3/11', name: 'Licht Status', description: '', central: 'Nein', dpt: '', length: '', count: '0', last: '' },
      ];
      wins.push(createProjectWindow(splitWin, {
        panel: 'topology', devices, tree: { nodes, selected: 'line:1.1', expanded: new Set(['line:1.0']) },
        lower: { panel: 'groups', centerTabs: [{ key: 'gas', label: 'Gruppenadressen', icon: 'view-grid-outline' }], center: 'gas', gas: gaRows, gaSel: 'g10',
          tree: { nodes: gaNodes, selected: 'ga:m03', expanded: new Set(['ga:m0', 'ga:m03']) } },
        focus: 'lower', lowerHeight: 170,
      }));
      const splitVWin = el('div', 'sg-flex', { style: 'height:360px;flex:1;min-width:0' });
      wins.push(createProjectWindow(splitVWin, {
        panel: 'topology', devices, tree: { nodes, selected: 'line:1.1', expanded: new Set(['line:1.0']) },
        lower: { panel: 'groups', centerTabs: [{ key: 'gas', label: 'Gruppenadressen', icon: 'view-grid-outline' }], center: 'gas', gas: gaRows, gaSel: 'g10',
          tree: { nodes: gaNodes, selected: 'ga:m03', expanded: new Set(['ga:m0', 'ga:m03']) } },
        focus: 'lower', lowerDir: 'v', lowerWidth: 477,
      }));
      const pickerHost = el('div', 'sg-flex', { style: 'height:230px' });
      const pickerWin = createProjectWindow(pickerHost, { panel: 'groups', tree: { nodes: [] }, centerTabs: [{ key: 'gas', label: 'Gruppenadressen', icon: 'view-grid-outline' }], center: 'gas', gas: [] });
      wins.push(pickerWin);
      const pickerFrame = frame('sg-wide sg-flex sg-fixed', 'height:230px', pickerHost);
      const buildingsWin = el('div', 'sg-flex', { style: 'height:240px' });
      wins.push(createProjectWindow(buildingsWin, {
        panel: 'buildings', center: 'spaces', centerTabs: bB.centerTabs(bD), spaces: bB.spaceRows(bD), spaceSel: 'kueche',
        devices: bB.devices(bD).map((x) => ({ id: x.id, address: x.address, room: 'Haustechnik', description: '', app: '', manufacturer: 'OpenKNX', order: '', product: '', name: x.name })),
        tree: { nodes: bB.treeNodes(bD), selected: 'space:eg', expanded: new Set(['haus', 'eg', 'technik'].map((k) => `space:${k}`)) },
      }));
      const narrowCatalog = el('div', 'sg-flex', { style: 'height:160px' });
      wins.push(createProjectWindow(narrowCatalog, { panel: 'catalog', readonly: true, entries, entrySel: 'e2', tree: { nodes: [] } }));
      const funcWin = el('div', 'sg-flex', { style: 'height:150px' });
      wins.push(createProjectWindow(funcWin, {
        panel: 'buildings', center: 'funcs', funcSel: 'f1',
        centerTabs: [{ key: 'devices', label: 'Geräte', icon: DEVICE_ICON }, { key: 'funcs', label: 'Funktionen', icon: 'square-root' }],
        funcs: [{ id: 'f1', name: 'Deckenlicht', description: '', number: '1', ...functionIcon('FT-1') }, { id: 'f2', name: 'Rollladen', description: 'Süd', number: '2', ...functionIcon('FT-7') },
          { id: 'f3', name: 'Heizung', description: '', number: '3', ...functionIcon('FT-9') }],
        tree: { nodes: bB.treeNodes(bD), selected: 'space:eg', expanded: new Set(['haus', 'eg'].map((k) => `space:${k}`)) },
      }));
      const tradeWin = el('div', 'sg-flex', { style: 'height:150px' });
      wins.push(createProjectWindow(tradeWin, {
        panel: 'buildings', center: 'trades', tradeSel: 't1',
        centerTabs: [{ key: 'devices', label: 'Geräte', icon: DEVICE_ICON }, { key: 'trades', label: 'Gewerke', icon: 'tools' }],
        trades: [{ id: 't1', name: 'Elektro', description: '', number: '1', ...TRADE_ICON }, { id: 't2', name: 'Heizung/Sanitär', description: '', number: '2', ...TRADE_ICON }],
        tree: { nodes: bB.treeNodes(bD), selected: 'space:eg', expanded: new Set(['haus', 'eg'].map((k) => `space:${k}`)) },
      }));
      const prepareFull = el('div', 'shell-main');
      createProjectPrepare(prepareFull).update({ step: 'devices', steps: { devices: { done: 18, total: 40 } } });
      const prepareText = el('div', 'shell-main');
      createProjectPrepare(prepareText);
      body.append(el('div', 'sg-col', {},
        sample('Panel „Gebäude“: Erdgeschoss gewählt, Reiter „Gebäudeteile“ (Name mit Symbol je Nutzung, Beschreibung, Nummer) vor „Geräte“, Zeile „Küche“ gewählt', frame('sg-wide sg-flex', 'height:240px', buildingsWin)),
        sample('Ladeanzeige beim Öffnen eines Projekts (TITEL-23): `.project-prepare` belegt `.shell-main`, Ladesymbol + Text, Balken 240 px, Zähler „x von y Geräten“; ohne Fortschritt nur der Text', row(frame('sg-flex', 'width:420px;height:200px', prepareFull), frame('sg-flex', 'width:420px;height:200px', prepareText))),
        sample('Topologie, Linie 1.1 gewählt, Geräte-Tabelle (Zeile gewählt) als Ablageziel', frame('sg-wide sg-flex', 'height:240px', tables)),
        sample('Panel-Auswahl geöffnet: Knopf über die ganze Kopfbreite (Symbol, Text, Pfeil rechts), Klappmenü so breit wie der Knopf mit Symbol + Text je Art (Gebäude, Topologie, Gruppenadressen, Projektkatalog, Globaler Katalog), aktuelle halbfett, „Topologie“ unter der Maus', pickerFrame),
        sample('Zwei Panels (ETS6 „Panels horizontal aufteilen“): oben Topologie, unten „Gruppenadressen“ (aktiv) mit eigener Auswahl, Trenner 12 px über die ganze Breite (Linien #dddddd, Griff 40 × 2 mittig)',
          frame('sg-wide sg-flex', 'height:360px', splitWin)),
        sample('Zwei Panels vertikal (nebeneinander, lowerDir \'v\'): links Topologie, rechts „Gruppenadressen“ (aktiv), senkrechter Trenner 12 px über die ganze Höhe (Linien #dddddd links/rechts, Griff 2 × 40 mittig), Panel-Baum schrumpft vor der Mitte',
          frame('sg-wide sg-flex', 'height:360px', splitVWin)),
        sample('Bereich 1.0 gewählt: Reiter „Linien“ (aktiv, Symbol blau) | „Geräte“ (inaktiv, transparent) mit Zählern, Linien-Tabelle mit Symbol „lan“ in der Farbe des Mediums (TP grün is-tp, RF orange is-rf, IP blau is-ip), Zeile 1.2 gewählt', frame('sg-wide sg-flex', 'height:150px', linesArea)),
        sample('Backbone gewählt: Reiter „Bereiche“ | „Geräte“; Bereiche mit Symbol „lan“ in der Farbe des Mediums (is-tp), Zeile 1.0 gewählt', frame('sg-wide sg-flex', 'height:150px', linesBackbone)),
        sample('Bereich gewählt, Reiter „Geräte“ aktiv („Linien“ inaktiv)', frame('sg-wide sg-flex', 'height:150px', devicesTab)),
        sample('Geräteliste mit Statusspalte „Adr Prg Par Grp Cfg“ (device.loaded): Zeile 1 alle fünf geladen (grüner Kreis #69b14e mit weißem Pixel-Haken), Zeile 2 keiner (Strich 6 × 2 #818382), Zeile 3 nur Adr, Zeile 4 ohne Grp; Zeile 3 gewählt; Tooltip je Symbol; Spalte „Sicherheit“ ganz links: Zeile 1 mit zweifarbigem blauem Schild (--color-secure-shield-left/-right, sichere Inbetriebnahme aktiviert), die übrigen leer', frame('sg-wide sg-flex', 'height:150px', statusWin)),
        sample('Reiter „Funktionen“ (Symbol √ = mdi square-root) wie „Gebäudeteile“: Name mit Symbol je Funktionstyp (Licht, Sonnenschutz, Heizung), Beschreibung, Nummer; Zeile „Deckenlicht“ gewählt', frame('sg-wide sg-flex', 'height:150px', funcWin)),
        sample('Reiter „Gewerke“ (Wurzel „Gewerke“): Name mit Werkzeug-Symbol (grau), Beschreibung, Nummer', frame('sg-wide sg-flex', 'height:150px', tradeWin)),
        sample('Viewer-Projektkatalog (nur lesend, Mitte ≤ 760 px): Werkzeugleiste nur „In den globalen Katalog übernehmen“ (frei: „Logikmodul“ ist gewählt und liegt noch nicht im globalen Katalog) und „Alle in globalen Katalog übernehmen“ als Symbolknöpfe (Text im Tooltip); Spalte „Im globalen Katalog“', frame('', 'width:700px', narrowCatalog)),
        sample('Panel „Projektkatalog“: Navigation (Projektkatalog → Hersteller), Tabelle der Einträge mit Werkzeugleiste, ungenutzter Eintrag gewählt (Ersetzen/Entfernen möglich)', frame('sg-wide sg-flex', 'height:200px', catalog))));
      return () => {
        for (const w of wins) w.update({});
        const btn = pickerHost.querySelector('.project-panel-select');
        btn.click();
        const m = document.querySelector('body > .tool-menu-panels');
        if (!m) return;
        const r = btn.getBoundingClientRect();
        const f = pickerFrame.getBoundingClientRect();
        const copy = m.cloneNode(true);
        btn.click();
        copy.style.left = `${Math.round(r.left - f.left - pickerFrame.clientLeft)}px`;
        copy.style.top = `${Math.round(r.bottom - f.top - pickerFrame.clientTop)}px`;
        force(copy.querySelectorAll('.tool-menu-item')[1], 'hover');
        btn.classList.add('is-open');
        pickerFrame.append(copy);
      };
    } },

  { name: 'topology-tree', group: 'Projekte (Editor)', title: 'Topologie-Baum', css: 'src/shared/design/components/topology-tree.css', api: 'topology-tree.js: createTopologyTree(host, { nodes, selected, expanded, onSelect, onToggle, onDrop, menu, onMenu }) → { update, closeMenu, destroy }',
    intro: 'Zeilen 24 px, 7 px je Ebene: Suchordner gelb mit Zähler, Bereich blau, Linie grün, Geräte „1.1.5 Name“ (ziehbar; das Feld `badge` setzt ein kleines Symbol hinter den Namen, hier den Favoritenstern an „Präsenzmelder Bad“), darunter die Parameterseiten; Ablageziel blau; Kontextmenü per Rechtsklick. Dieselbe Komponente zeigt in der Gebäude-Ansicht die Wurzel (das Projekt), Orte mit Symbol je Art/Nutzung (ziehbar) und Schaltschränke, dazu Funktionen (Symbol und Farbe je Typ) mit ihren Gruppenadressen und die Wurzel „Gewerke“; Kontextmenüs können Untermenüs haben („Funktionen hinzufügen ▸“).',
    build(body) {
      const host = el('div', 'project-panel-body', { style: 'width:298px' });
      const pages = [{ key: 'page:d1:a', label: 'Allgemein', icon: 'file-outline' }, { key: 'page:d1:b', label: 'Kanal A', icon: 'file-outline' }];
      const nodes = [
        { key: 'search', label: 'Suchordner', icon: 'folder', iconCls: 'is-folder', collapsible: true, kids: [{ key: 'none', label: 'Keiner Linie zugewiesen', icon: 'folder', iconCls: 'is-folder', count: 1, drop: true,
          kids: [{ key: 'dev:d3', label: 'Präsenzmelder Bad', ...DEVICE_ICON_PROPS, badge: 'star' }] },
          { key: 'dlreq', label: 'Programmieren notwendig', title: 'Geräte, die noch nicht vollständig programmiert sind', icon: 'folder', iconCls: 'is-folder', count: 1, mirror: true },
          { key: 'sfolder:s1', label: 'Alle Dimmer', icon: 'folder-search', iconCls: 'is-folder', count: 1 }] },
        { key: 'line:1.0', label: '1.0 TP Hauptlinie', icon: 'lan', iconCls: 'is-tp', drop: true, kids: [
          { key: 'line:1.1', label: '1.1 TP Linie', icon: 'lan', iconCls: 'is-tp', drop: true, kids: [
            { key: 'dev:d1', label: '1.1.1 Dimmaktor Flur', ...DEVICE_ICON_PROPS, drag: 'd1', kids: pages },
            { key: 'dev:d2', label: '1.1.2 Logikmodul', ...DEVICE_ICON_PROPS, drag: 'd2', kids: [{ key: 'page:d2:a', label: 'Allgemein' }] },
            { key: 'dev:d4', label: '1.1.3 IP-Router', title: '1.1.3 IP-Router\nbelegt zusätzlich 2 Adressen: 1.1.240–1.1.241', icon: DEVICE_ICON_PROPS.icon, iconCls: `${DEVICE_ICON_PROPS.iconCls} ${PA_MARK_CLS}`, drag: 'd4', kids: [
              { key: 'tunnel:d4:0', label: '1.1.240 Tunnel 1', ...tunnelIconProps(false) }, { key: 'tunnel:d4:1', label: '1.1.241 Tunnel 2', ...tunnelIconProps(false) }] },
            { key: 'dev:d5', label: '1.1.4 IP-Router (gesichert)', title: '1.1.4 IP-Router (gesichert)\nbelegt zusätzlich 2 Adressen: 1.1.242–1.1.243', ...secureBadgeProps({ icon: DEVICE_ICON_PROPS.icon, iconCls: `${DEVICE_ICON_PROPS.iconCls} ${PA_MARK_CLS}` }), drag: 'd5' }] },
          { key: 'line:1.2', label: '1.2 Linie (IP)', icon: 'lan', iconCls: 'is-ip', drop: true }] },
      ];
      nodes[1] = { key: 'line:0.0', label: '0.0 IP Backbone', icon: 'lan', iconCls: 'is-ip', drop: true, kids: [nodes[1]] };
      const menu = (n) => (n.key === 'line:1.0'
        ? [{ action: 'add-line', icon: 'plus', label: 'Linien hinzufügen' }, { action: 'add', icon: 'plus', label: 'Geräte hinzufügen' },
          { action: 'rename', icon: 'pencil-outline', label: 'Umbenennen' },
          { action: 'remove', icon: 'close', label: 'Löschen', disabled: true, title: 'Enthält 2 Geräte – nur leere Bereiche können gelöscht werden.' }]
        : [{ action: 'open', icon: 'folder-open-outline', label: 'Öffnen' }, { action: 'rename', icon: 'pencil-outline', label: 'Umbenennen' }, { action: 'remove', icon: 'close', label: 'Löschen' }]);
      const open = new Set(['none', 'line:1.0', 'line:1.1', 'dev:d1']);
      createTopologyTree(host, { nodes, selected: 'dev:d1', expanded: open, menu });
      host.querySelector('[data-key="line:1.2"]').classList.add('is-drop-target');
      force(host.querySelector('[data-key="page:d1:b"]'), 'hover');
      const menuHost = el('div', 'project-panel-body', { style: 'width:250px;height:160px' });
      const menuTree = createTopologyTree(menuHost, { nodes, selected: 'line:1.0', expanded: new Set(['line:1.0']), menu });
      const menuFrame = frame('sg-fixed', 'width:298px;height:160px', menuHost);
      body.append(row(
        sample('Gerät 1.1.1 gewählt und aufgeklappt (Seiten), Linie 1.2 als Ablageziel, Seite unter der Maus; Geräte sind ziehbar (draggable, Zeiger normal)', frame('', '', host)),
        sample('Kontextmenü (Abbild des geöffneten Menüs) am Bereich 1.0: Einträge mit Symbol, „Löschen“ gesperrt (Tooltip: Begründung), „Umbenennen“ unter der Maus', menuFrame)));
      const { B, d } = buildingsDemo({ kind: 'space', space: 'kueche' });
      const SFdemo = createProjectSearchFolders({ api: { searchFolders: {} }, setStatus() {}, ask() {}, YES_NO_SAFE: [], rowsOf: () => [], kidsOf: () => [], gaStyle: () => 'ThreeLevel', nav() {}, changed() {} });
      const bNodes = B.treeNodes(d).map((n) => (n.key === 'search'
        ? { ...n, collapsible: true, kids: [...n.kids, { key: 'sfolder:s1', label: 'Beleuchtung', icon: 'folder-search', iconCls: 'is-folder', count: 1, mirror: true,
          kids: [{ key: 'dev:d1', label: '1.1.7 Präsenzmelder Bad', ...DEVICE_ICON_PROPS, drag: 'd1' }] }] } : n));
      const bMenu = (n) => SFdemo.menu(n) ?? B.menu(d, n) ?? [];
      const bHost = el('div', 'project-panel-body', { style: 'width:298px' });
      createTopologyTree(bHost, { nodes: bNodes, selected: 'space:kueche', menu: bMenu,
        expanded: new Set(['search', 'sfolder:s1', 'space:haus', 'space:eg', 'space:technik', 'space:vt']) });
      bHost.querySelector('[data-key="space:og"]').classList.add('is-drop-target');
      force(bHost.querySelector('[data-key="space:garage"]'), 'hover');
      const bMenuHost = el('div', 'project-panel-body', { style: 'width:250px;height:230px' });
      const bMenuTree = createTopologyTree(bMenuHost, { nodes: bNodes, selected: 'space:haus', menu: bMenu, expanded: new Set(['space:haus']) });
      const bMenuFrame = frame('sg-fixed', 'width:298px;height:230px', bMenuHost);
      body.append(row(
        sample('Gebäude-Baum: Suchordner „Keinem Raum zugewiesen“ (Zähler, Ablageziel für Geräte) und ein eigener Suchordner „Beleuchtung“ (Inhalt Geräte (Gebäude), Symbol folder-search, Zähler, aufgeklappt mit seinem Treffer – der steht zugleich unter „Keinem Raum zugewiesen“), Wurzel = Projekt „Eigenheim“, Haus, Etagen, Räume mit Symbol je Nutzung, Schaltschrank unter seinem Raum; Raum „Küche“ gewählt, „Obergeschoss“ als Ablageziel (Ort ziehbar), „Garage“ unter der Maus', frame('', '', bHost)),
        sample('Kontextmenü am Gebäude „Haus“ (Abbild): „<Typen> hinzufügen“ je erlaubter Art, „Umbenennen“, „Löschen“; „Etagen hinzufügen“ unter der Maus', bMenuFrame)));
      const closedHost = el('div', 'project-panel-body', { style: 'width:298px' });
      createTopologyTree(closedHost, { nodes, selected: 'line:1.0', expanded: new Set(['search:closed', 'line:1.0']), menu });
      body.append(row(sample('Einklappbare Wurzel „Suchordner“ zugeklappt (Chevron rechts; Pfeil x 1, Symbol x 19, Text x 40 wie die Linie 1.0 darunter); aufgeklappt zeigen sie die Bäume oben (Kinder eine Ebene tiefer)', frame('', '', closedHost))));
      const fNodes = [
        { key: 'space:wohnen', label: 'Wohnen', icon: 'door', iconCls: 'is-space-room', drop: true, kids: [
          { key: 'func:f1', label: 'Deckenlicht', ...functionIcon('FT-1'), kids: [{ key: 'fga:f1:g1', label: '1/1/1 Wohnen schalten', icon: 'view-grid-outline', iconCls: 'is-ga' }] },
          { key: 'func:f2', label: 'Rollladen', ...functionIcon('FT-7') },
          { key: 'func:f3', label: 'Heizung', ...functionIcon('FT-9') },
          { key: 'func:f4', label: 'Steckdose', ...functionIcon('FT-10') },
          { key: 'func:f5', label: 'Eigene Funktion', ...functionIcon('FT-0') }] },
        { key: 'trades', label: 'Gewerke', ...TRADE_ICON, kids: [{ key: 'trade:t1', label: 'Elektro', ...TRADE_ICON }] },
      ];
      const fMenu = (n) => (n.key === 'space:wohnen'
        ? [{ icon: 'plus', label: 'Funktionen hinzufügen', items: [['FT-0', 'Benutzerdefiniert'], ['FT-1', 'Licht schalten'], ['FT-7', 'Sonnenschutz'], ['FT-9', 'Heizung (stetige Stellgröße)'], ['FT-10', 'Steckdose schalten']]
          .map(([ft, label]) => ({ action: `add:func:${ft}`, ...functionIcon(ft), label })) },
        { action: 'rename', icon: 'pencil-outline', label: 'Umbenennen' }, { action: 'remove', icon: 'close', label: 'Löschen' }]
        : []);
      const fHost = el('div', 'project-panel-body', { style: 'width:298px' });
      createTopologyTree(fHost, { nodes: fNodes, selected: 'func:f1', menu: fMenu, expanded: new Set(['space:wohnen', 'func:f1', 'trades']) });
      force(fHost.querySelector('[data-key="trade:t1"]'), 'hover');
      const fMenuHost = el('div', 'project-panel-body', { style: 'width:250px;height:190px' });
      const fMenuTree = createTopologyTree(fMenuHost, { nodes: fNodes, selected: 'space:wohnen', menu: fMenu, expanded: new Set(['space:wohnen']) });
      const fMenuFrame = frame('sg-fixed', 'width:298px;height:190px', fMenuHost);
      body.append(row(
        sample('Funktionen und Gewerke: Raum „Wohnen“ mit Funktionen je Typ (Licht, Sonnenschutz, Heizung, Steckdose, benutzerdefiniert – Farbe je Typ) und der Gruppenadresse unter „Deckenlicht“ (rot); Wurzel „Gewerke“ mit „Elektro“ (Werkzeug grau)', frame('', '', fHost)),
        sample('Kontextmenü mit Untermenü (Abbild): „Funktionen hinzufügen ▸“ geöffnet (hinterlegt, Pfeil rechts), Untermenü bündig rechts daneben, „Licht schalten“ unter der Maus', fMenuFrame)));
      function subMenuImage(tree, hostEl, key, frameEl, at, hoverIdx) {
        hostEl.querySelector(`[data-key="${key}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
        const main = document.querySelector('body > .topology-menu');
        if (!main) return;
        main.querySelector('.has-sub')?.click();
        const sub = document.querySelector('body > .topology-menu.is-sub');
        const mr = main.getBoundingClientRect();
        const sr = sub?.getBoundingClientRect();
        const copies = [main, sub].filter(Boolean).map((m) => m.cloneNode(true));
        tree.closeMenu();
        copies[0].style.left = `${at[0]}px`;
        copies[0].style.top = `${at[1]}px`;
        if (sub) {
          copies[1].style.left = `${at[0] + Math.round(sr.left - mr.left)}px`;
          copies[1].style.top = `${at[1] + Math.round(sr.top - mr.top)}px`;
          if (hoverIdx != null) force(copies[1].querySelectorAll('.topology-menu-item')[hoverIdx], 'hover');
        }
        frameEl.append(...copies);
      }
      return () => {
        menuImage(menuTree, menuHost, 'line:1.0', menuFrame, [120, 30], 2);
        menuImage(bMenuTree, bMenuHost, 'space:haus', bMenuFrame, [120, 30], 1);
        subMenuImage(fMenuTree, fMenuHost, 'space:wohnen', fMenuFrame, [20, 30], 1);
      };
    } },

  { name: 'project-props', group: 'Projekte (Editor)', title: 'Projekt-Eigenschaften', css: 'src/shared/design/components/project-props.css', api: 'project-props.js: renderSettings(fields, onCommit, { variant }), renderInfo(tabs, active, onTab)',
    intro: 'Reiter „Einstellungen“ (Name, Physikalische Adresse B.L . T, bei Bereich/Linie „B . L“ mit Spinner, Klappliste Medium, Beschreibung, Zuletzt geändert; bei Orten der Gebäude-Ansicht Name, Nutzung als Klappliste, Beschreibung, Nummer; Tunnel-Eigenschaften mit Adresszeile aus gesperrter Linienauswahl, Zahl mit Spinner und Knopf „Parken“ / „Automatisch vergeben“) und „Info“ mit Unterreitern Katalog | Applikation; Einstellungen eines Kommunikationsobjekts (variant „com“) mit ✕ je Feld und Datentyp-Baumliste.',
    build(body) {
      const settings = renderSettings([
        { key: 'name', label: 'Name', kind: 'text', value: 'Dimmaktor Flur' },
        { key: 'address', label: 'Physikalische Adresse', kind: 'address', value: '1.1.5' },
        { key: 'description', label: 'Beschreibung', kind: 'textarea', value: 'Unterverteilung EG' },
        { key: 'serialNumber', label: 'Seriennummer', kind: 'text', value: '', placeholder: 'XXXX:XXXXXXXX' },
        { key: 'modified', label: 'Zuletzt geändert', kind: 'readonly', value: '18.10.2026, 14:46:08' },
        { key: 'programmed', label: 'Letzte Programmierung', kind: 'readonly', value: '-' },
      ], () => {});
      const info = renderInfo([
        { key: 'catalog', label: 'Katalog', content: el('div', 'details', {}, el('header', 'details-head', {}, el('h2', '', { text: 'Dimmermodul 4fach' }), el('div', 'muted', { text: 'OpenKNX' })),
          dlist([['Bestellnummer', 'OAM-DIM4'], ['Hutschienenmontage', '18 mm'], ['Busstrom', '10 mA']])) },
        { key: 'application', label: 'Applikation', content: el('div') },
      ], 'catalog', () => {});
      force(settings.querySelector('.project-input'), 'focus');
      const media = ['TP', 'IP', 'RF'].map((m) => ({ value: m, label: m }));
      const lineSettings = (address, kind, extra = {}) => {
        const L = LINE_LABELS[address === '0.0' ? 'backbone' : kind === 'area' ? 'area' : 'line'];
        return renderSettings([
          { key: 'name', label: L.name, kind: 'text', value: extra.name ?? '' },
          { key: 'address', label: 'Adresse', kind, value: address, readonly: extra.readonly },
          { key: 'description', label: 'Beschreibung', kind: 'textarea', value: '' },
          { key: 'medium', label: L.medium, kind: 'select', value: extra.medium ?? 'TP', options: media },
        ], () => {});
      };
      const lineForm = lineSettings('1.1', 'lineaddr', { name: 'Außenlinie' });
      force(lineForm.querySelector('.project-spin-btn.is-up'), 'hover');
      const areaForm = lineSettings('1.0', 'area', { name: 'Hauptlinie' });
      force(areaForm.querySelector('.project-select'), 'focus');
      const backboneForm = lineSettings('0.0', 'area', { name: 'Backbone', readonly: true, medium: 'IP' });
      const spaceForm = (id) => { const { B, d } = buildingsDemo({ kind: 'space', space: id }); return B.props(d, 'settings', () => {}); };
      const roomForm = spaceForm('kueche');
      force(roomForm.querySelector('.project-select'), 'focus');
      const buildingForm = spaceForm('haus');
      const comForm = (own) => {
        const dpts = [['12.* 4-Byte vorzeichenlos', 'DPT-12', 0], ['12.001 Zählimpulse (vorzeichenlos)', 'DPST-12-1', 1], ['13.* 4-Byte vorzeichenbehaftet', 'DPT-13', 0],
          ['13.001 Zählimpulse (vorzeichenbehaftet)', 'DPST-13-1', 1], ['13.010 Wirkarbeit (Wh)', 'DPST-13-10', 1], ['13.013 Wirkarbeit (kWh)', 'DPST-13-13', 1],
          ['14.* 4-Byte Gleitkommawert', 'DPT-14', 0], ['14.000 Beschleunigung (m/s²)', 'DPST-14-0', 1], ['14.007 Winkel (Grad)', 'DPST-14-7', 1]]
          .map(([label, value, level]) => ({ label, value, level }));
        const x = own ? () => {} : undefined;
        return renderSettings([
          { key: 'text', label: 'Name', kind: 'readonly', value: 'Gesamthauptzähler' },
          { key: 'functionText', label: 'Funktionstext', kind: 'readonly', value: 'Zählerstand Tag' },
          { key: 'description', label: 'Beschreibung', kind: 'textarea', value: '' },
          { key: 'priority', label: 'Priorität', kind: 'select', value: own ? 'High' : 'Low', options: [{ value: 'Low', label: 'Niedrig' }, { value: 'High', label: 'Hoch' }], onClear: x },
          { key: 'flags', label: 'Flags', kind: 'checks', onClear: x, items: [['c', 'Kommunikation', true], ['r', 'Lesen', true], ['w', 'Schreiben', own], ['t', 'Übertragen', true],
            ['u', 'Aktualisieren', false], ['i', 'Lesen bei Init', false, own]].map(([key, text, value, disabled]) => ({ key, text, value, disabled })) },
          { key: 'dpt', label: 'Datentyp', kind: 'list', value: own ? 'DPST-13-10' : 'DPST-13-13', items: dpts, onClear: x },
          { key: 'reset', kind: 'button', text: 'Alles auf Standard', disabled: !own, onClick() {} },
        ], () => {});
      };
      const tunnelForm = (value, { disabled = false, taken = false, force: st } = {}) => {
        const form = renderSettings([
          { key: 'name', label: 'Name', kind: 'text', value: 'Tunnel 1' },
          { key: 'address', label: 'Physikalische Adresse', kind: 'address', lineLocked: true, tnLocked: disabled, tnMin: 1, fill: true, park: true, onAuto() {},
            lines: [{ value: '1.1', label: '1.1 Außenlinie' }], value,
            validate: () => !taken, invalidTitle: () => 'Die physikalische Adresse 1.1.17 ist bereits vergeben.' },
          { key: 'description', label: 'Beschreibung', kind: 'textarea', value: '' },
        ], () => {});
        if (taken) form.querySelector('.project-address .ui-input').dispatchEvent(new Event('change'));
        if (st) force(form.querySelector('.project-park-btn'), st);
        return form;
      };
      const ipForm = (cfg, readonly = false) => {
        const fixed = cfg.assign === 'Fixed';
        const addr = (key, label, value, bad) => ({ key, label, kind: 'text', value: value ?? '', readonly, placeholder: 'Unbekannt', validate: () => !bad });
        const form = renderSettings([
          { key: 'assign', kind: 'radios', label: 'IP-Adressvergabe', value: cfg.assign, readonly, items: [{ value: 'Auto', text: 'IP-Adresse automatisch beziehen' }, { value: 'Fixed', text: 'Feste IP-Adresse verwenden' }] },
          ...(fixed ? [addr('ip', 'Zugewiesene IP-Adresse', cfg.ip), addr('mask', 'Subnetzmaske', cfg.mask, cfg.mask === '255.255.255.7'), addr('gateway', 'Standardgateway', cfg.gateway)]
            : [{ key: 'ip', label: 'Zugewiesene IP-Adresse', kind: 'text', value: cfg.ip ?? '', disabled: true, placeholder: 'Unbekannt' }]),
          { key: 'mac', label: 'MAC Adresse', kind: 'text', value: '00:11:22:33:44:55', disabled: true },
          { key: 'multicast', label: 'Multicast Adresse', kind: 'text', value: '224.0.23.12', disabled: true },
        ], () => {});
        for (const inp of form.querySelectorAll('input.project-input:not(:disabled)')) inp.dispatchEvent(new Event('input'));
        return form;
      };
      const actionForm = ({ readonly = false, disabled = false, state } = {}) => {
        const form = renderSettings([{ key: 'domain', label: 'Domänenadresse', kind: 'text', value: '0000 0000 0000', readonly,
          action: { key: 'domain-new', text: 'Neue erzeugen', icon: 'dice-multiple-outline', title: 'Eine neue zufällige Domänenadresse erzeugen', disabled, onClick() {} } }], () => {});
        if (state) force(form.querySelector('.project-action'), state);
        return form;
      };
      const filterDemo = (footHost) => {
        const mains = [{ id: 'm1', address: 1, name: 'Licht', middles: [{ id: 'mm', address: 0, name: 'Schalten', addresses: [
          { id: 'g1', address: 1, name: 'Flur' }, { id: 'g2', address: 2, name: 'Küche', unfiltered: true }, { id: 'g3', address: 3, name: 'Bad' }] }] },
        { id: 'm14', address: 14, name: 'Reserve', middles: [{ id: 'mh', address: 0, name: 'Hoch', addresses: [{ id: 'gh', address: 1, name: 'Hoch' }] }] }];
        const devs = [
          { id: 'k', address: '1.1.0', name: 'Linienkoppler', links: {} },
          { id: 'a', address: '1.1.1', name: 'Taster', links: { 'O-1': ['g1'], 'O-2': ['gh'] } },
          { id: 'b', address: '1.2.1', name: 'Aktor', links: { 'O-1': ['g1', 'gh'] } },
          { id: 'p', name: 'Geparkter Aktor', parkedOn: '1.1', links: { 'O-1': ['g3'] } },
          { id: 'c', address: '2.1.1', name: 'Fern', links: { 'O-1': ['g3'] } },
        ];
        const host = el('div', 'filter-table-host');
        createFilterTableView(host, { result: filterTable({ devices: devs, groupAddresses: { mains } }, devs[0]), devices: devs, footHost });
        return host;
      };
      body.append(row(
        sample('Einstellungen eines Geräts (Name mit Fokus)', frame('sg-pad', 'width:340px', settings)),
        sample('Info: Unterreiter „Katalog“', frame('sg-pad', 'width:340px', info))),
      row(
        sample('Linie 1.1 „Außenlinie“: Adresse „1 . 1“ (Felder 45/32 px, rechtsbündig, Punkt 11 px), Spinner aus Knöpfen 24 × 12 / 24 × 11 (1 px Lücke) – „Erhöhen“ unter der Maus, „Verringern“ bei 1 gesperrt (Rand #e3e3e3, Pfeil blass); Klappliste Medium „TP“', frame('sg-pad', 'width:340px', lineForm)),
        sample('Bereich 1.0: Adresse „1 . 0“ (Linienfeld fest, schreibgeschützt auf #f5f5f5); Klappliste mit Fokus (Rahmen blau)', frame('sg-pad', 'width:340px', areaForm)),
        sample('Backbone 0.0: Adresse gesperrt (beide Felder schreibgeschützt, beide Spinner-Knöpfe gesperrt), Medium „IP“', frame('sg-pad', 'width:340px', backboneForm))),
      row(
        sample('Raum „Küche“ (Gebäude-Ansicht): Name, Nutzung als Klappliste „Küche“ (Auswahl wie ETS6: 27 Nutzungen und „-“), Beschreibung, Nummer; Klappliste mit Fokus', frame('sg-pad', 'width:340px', roomForm)),
        sample('Gebäude „Haus“: ohne Nutzung (nur Raum, Treppenhaus und Flur haben sie)', frame('sg-pad', 'width:340px', buildingForm))),
      row(
        sample('Kommunikationsobjekt (variant „com“, wie ETS6): Werte der Applikation – kein ✕, Textfelder leer mit grauem Platzhalter (Wert der Applikation), „Alles auf Standard“ gesperrt; Datentyp als Baumliste (Gruppe „13.*“, Untertypen eingerückt, Auswahl hellblau), füllt die Höhe', frame('props-body', 'width:335px;height:760px;box-sizing:border-box', comForm(false))),
        sample('Kommunikationsobjekt mit eigenen Werten: ✕ im Feld (Name, Priorität vor dem Pfeil) und hinter „Flags“/„Datentyp“, „Alles auf Standard“ frei; „Lesen bei Init“ in der Applikation gesperrt (#ececec)', frame('props-body', 'width:335px;height:760px;box-sizing:border-box', comForm(true)))),
      row(
        sample('Feld mit Standardwert, leer: Platzhalter grau kursiv, kein ✕', frame('sg-pad', 'width:340px', renderSettings([
          { key: 'name', label: 'Name', kind: 'text', value: '', placeholder: 'Dimmaktor 4fach', editDefault: true }], () => {}))),
        sample('mit Fokus: Standard als normaler, bearbeitbarer Text (nur editDefault; Rahmen blau)', frame('sg-pad', 'width:340px', (() => {
          const f = renderSettings([{ key: 'name', label: 'Name', kind: 'text', value: '', placeholder: 'Dimmaktor 4fach', editDefault: true }], () => {});
          const inp = f.querySelector('.project-input'); inp.value = 'Dimmaktor 4fach'; force(inp, 'focus'); return f;
        })())),
        sample('mit eigenem Wert: schwarz im Feld, ✕ rechts', frame('sg-pad', 'width:340px', renderSettings([
          { key: 'name', label: 'Name', kind: 'text', value: 'Dimmaktor Flur', placeholder: 'Dimmaktor 4fach', editDefault: true, onClear: () => {} }], () => {}))),
        sample('schreibgeschützt (Viewer): Platzhalter bzw. Wert, kein ✕', frame('sg-pad', 'width:340px', renderSettings([
          { key: 'name', label: 'Name', kind: 'text', value: '', placeholder: 'Dimmaktor 4fach', editDefault: true, readonly: true }], () => {})))),
      row(
        sample('Tunnel-Eigenschaften, Nummer vergeben: Zeile in voller Feldbreite – Auswahl „Bereich.Linie“ gesperrt und wachsend, „.“, Teilnehmer als Zahl mit Spinner (58 × 24, Pfeile im Feld, rechtsbündig), Knopf 24 × 24 „Parken“ (mdi-close-circle-outline) unter der Maus', frame('sg-pad', 'width:340px', tunnelForm('1.1.5', { force: 'hover' }))),
        sample('Platz leer (geparkt): Teilnehmer leer mit Platzhalter „–“, Knopf wird „Automatisch vergeben“ (mdi-auto-fix, kleinste freie Nummer ab 1)', frame('sg-pad', 'width:340px', tunnelForm('1.1.'))),
        sample('Nummer belegt: Teilnehmerfeld samt Spinner rot (.is-invalid, aria-invalid), Grund im Tooltip', frame('sg-pad', 'width:340px', tunnelForm('1.1.17', { taken: true })))),
      row(
        sample('Gerät ohne Adresse oder Viewer: Teilnehmer, Pfeile und Knopf gesperrt (graue Fläche, blasse Pfeile)', frame('sg-pad', 'width:340px', tunnelForm('1.1.', { disabled: true })))),
      row(
        sample('Textfeld mit Knopf (action; RF-Linie „Domänenadresse“): Feld füllt die Breite, 6 px Lücke, Knopf „Neue erzeugen“ rechts, oben bündig, gleiche Höhe 24 px', frame('sg-pad', 'width:340px', actionForm())),
        sample('Knopf unter der Maus (Hover) und gesperrt (disabled)', frame('sg-pad', 'width:340px', el('div', '', {}, actionForm({ state: 'hover' }), actionForm({ disabled: true })))),
        sample('schreibgeschützt (Viewer): Knopf entfällt', frame('sg-pad', 'width:340px', actionForm({ readonly: true })))),
      row(
        sample('Reiter „IP“ (Geräte), automatisch: Radiogruppe (.project-radios, role=radiogroup) „automatisch beziehen“ gewählt, bekannte IP, MAC und Multicast gesperrt (:disabled)', frame('sg-pad', 'width:340px', ipForm({ assign: 'Auto', ip: '192.0.2.10' }))),
        sample('Reiter „IP“, fest: Radio „Feste IP-Adresse“, ungültige Subnetzmaske rot (.is-invalid, aria-invalid), Standardgateway leer mit Platzhalter', frame('sg-pad', 'width:340px', ipForm({ assign: 'Fixed', ip: '192.0.2.10', mask: '255.255.255.7' }))),
        sample('Reiter „IP“ nur lesend (Viewer): Radios gesperrt (disabled)', frame('sg-pad', 'width:340px', ipForm({ assign: 'Fixed', ip: '192.0.2.10', mask: '255.255.255.0', gateway: '192.0.2.1' }, true)))),
      row(
        sample('Filtertabelle eines Linienkopplers (Info → Filtertabelle, nur lesend): Kopfzeile, Spaltentabelle (Gruppenadresse, Name, Grund, Geräte, Geparkt), Suchfeld oben, Fußzeile mit Zähler und Hinweisen; Zeile eines geparkten Geräts in Warnfarbe', frame('sg-pad', 'width:760px', filterDemo())),
        sample('Dialog „Filtertabelle von …“ (Kontextmenü „Filtertabelle anzeigen“ am Koppler/Router, Editor und Viewer): Gerüst (XL, Höhe wie die Geräteinfo) – Kopf mit Symbol und Titel, keine Werkzeugleiste, Suchfeld, Tabelle füllt die Höhe (rollt allein), Zähler/Hinweise als Status unten links neben „Schließen“ (primär)', frame('sg-scrim', '', (() => {
          const f = createDialogFrame({ kind: 'info', size: 'xl', title: 'Filtertabelle von 1.1.0 Linienkoppler', icon: 'table-filter', className: 'devinfo filter-dialog' });
          f.statusEl.classList.add('filter-table-info');
          f.body.append(filterDemo(f.statusEl));
          f.setButtons([el('button', 'msg-btn is-primary', { type: 'button', text: 'Schließen' })]);
          f.dialog.setAttribute('open', '');
          Object.assign(f.dialog.style, { position: 'relative', margin: '0', height: 'auto' });
          return f.dialog;
        })()))));
    } },
  { name: 'project-tags', group: 'Projekte (Editor)', title: 'Projekt-Tags', css: 'src/shared/design/components/project-tags.css',
    api: 'project-tags.js: createTagField(host, { tags, offer, onChange, id, recent, readonly }) → { element, update, destroy } · tagBars(tags) → Punktreihe der Kachel · tagChips(tags, onRemove), schemaBadge(ets, ns), etsOfNamespace(ns), schemaText(schema) · project-home.js (Kachel: tags, etsSchema, namespace) · project-props.js: Feld-Art „tags“ · color-picker.js: createColorPicker(host, { presets: \'tags\', … }), TAG_ETS_COLORS, TAG_PRESETS, TAG_LEVELS',
    intro: 'Projekt-Tags (Nutzerentscheid 2026-10-26, docs/editor/anforderungen/projekt-tags.md), in der Anwendung eingebaut: Die Kachel der Startseite zeigt die Tags nur an: eine Reihe runder Punkte (10 px, Abstand 4 px), rechtsbündig unter der Namenszeile, ein Punkt je Tag nach Namen sortiert, Tooltip je Punkt = Name und an der Reihe alle Namen, sehr helle Farben mit innerem Rand, bei Platzmangel entfallen die linken Punkte; die Kachel wächst nicht und trägt nur „ETS5“ oder „ETS6“ vor dem Gerätezähler (Tooltip: genauer Namespace). Gepflegt werden Tags nur rechts in den Eigenschaften (gesperrte Projekte, Archiv und Viewer zeigen sie nur an, ohne ✕ und Eingabefeld; die Vorschlagsliste ist ein Popup an body): Chips mit ✕, Autovervollständigung aus allen Paaren Text + Farbe aller Projekte, neue Tags mit Text (1–20 Zeichen) und Farbe aus dem Farbwähler mit Vorlagen (ETS-Farben, 10 Farbtöne × 5 Helligkeitsstufen, zuletzt benutzt, Hexcode, „Weitere Farben …“ mit Feinauswahl); das Häkchen ist auf hellen Farben dunkel. Zeile „Schema“ mit dem genauen Namespace (nur lesend). Hier sind die Daten feste Beispiele, nichts wird gespeichert.',
    build(body) {
      const NS = (n) => `http://knx.org/xml/project/${n}`;
      const tag = (text, color) => ({ text, color });
      const farbtest = [tag('Blau (Palette)', '#0C4B9D'), tag('Schwarz', '#000000'), tag('Weiß', '#FFFFFF'), tag('Magenta', '#FF00FF'), tag('Dunkelblau 123456', '#123456'),
        tag('Hellgrün 7FFF00', '#7FFF00'), tag('Zwanzig Zeichen 1234', '#808080')];
      const etsTags = [tag('Grau', '#808485'), tag('Gelb', '#EDD205'), tag('Türkis', '#00A3B1'), tag('Grün', '#22A63C'), tag('Orange', '#FFA900'), tag('Rot', '#C75150'),
        tag('Lila', '#A04D99'), tag('Blau', '#0C4B9D')];
      const viele = TAG_PRESETS.flatMap((tone, i) => [tone.colors[0], tone.colors[3]].map((c, k) => tag(`Ton ${i + 1}${k ? ' dunkel' : ' hell'}`, c)));
      const projects = [
        { id: 't1', name: 'Farbprobe', ns: NS(23), devices: 2, tags: farbtest },
        { id: 't2', name: 'Bürogebäude', ns: NS(23), devices: 2, tags: etsTags },
        { id: 't3', name: 'Eigenheim', ns: NS(20), devices: 132, tags: [] },
        { id: 't5', name: 'Zwei Tags', ns: NS(23), devices: 3, tags: [tag('Rot', '#C75150'), tag('Blau', '#0C4B9D')] },
        { id: 't6', name: 'Drei Tags', ns: NS(23), devices: 4, tags: [tag('Grün', '#22A63C'), tag('Weiß', '#FFFFFF'), tag('Schwarz', '#000000')] },
        { id: 't4', name: 'Viele Tags', ns: NS(23), devices: 9, tags: viele },
      ];
      const stamp = { created: '2026-10-26T10:00:00Z', modified: '2026-10-26T12:11:15Z', description: '' };
      const host = el('div', 'sg-flex', { style: 'height:700px;flex:1;min-width:0' });
      createProjectHome(host, { projects: projects.map((x) => ({ id: x.id, name: x.name, devices: x.devices, tags: x.tags, namespace: x.ns, etsSchema: x.ns.endsWith('/20') ? 20 : 23, ...stamp })), selected: 't2', onShare: () => {} });
      body.append(sample('Kacheln: „Farbprobe“ (7 Tags, darunter Weiß, Schwarz und sehr helle Farben mit Rand), „Bürogebäude“ (die 8 ETS-Farben, ausgewählt), „Eigenheim“ (ETS5, keine Tags, keine Zeile), „Zwei Tags“, „Drei Tags“ (Weiß mit Rand), „Viele Tags“ (20 Tags aus den Vorlagen: eine Zeile, die linken entfallen, der Tooltip der Reihe nennt alle); alle Kacheln 254 px hoch; Tooltip über einem Punkt = Name',
        frame('sg-wide sg-flex', 'height:700px', host)));
      const offer = () => projects.flatMap((x) => x.tags);
      const recent = ['#0C4B9D', '#7FFF00', '#FFFFFF'];
      const props = (x, fresh = false) => {
        const form = renderSettings([
          { key: 'name', label: 'Name', kind: 'text', value: x.name },
          { key: 'schema', label: 'Schema', kind: 'readonly', value: schemaText(schemaOfNamespace(x.ns)) },
        ], () => {});
        if (!x.ns.endsWith('/20')) createTagField(form, { tags: fresh ? [] : x.tags.map((y) => ({ ...y })), offer, recent: [...recent], onChange: () => {} });
        return frame('sg-pad', 'width:340px;min-height:300px', form);
      };
      body.append(row(
        sample('Eigenschaften „Farbprobe“ (ETS6, Namespace …/23): Chips nach Namen; ✕ entfernt; im Textfeld tippen („ma“, „blau“) oder Pfeiltasten: Vorschläge aus allen Projekten, Enter/Klick fügt hinzu; neuer Text + Farbe (Farbknopf) + „Hinzufügen“', props(projects[0])),
        sample('Eigenschaften „Bürogebäude“: die 8 ETS-Farben als Chips', props(projects[1])),
        sample('gesperrtes Projekt, Archiv und Viewer: Tags nur als Chips, ohne ✕ und ohne Eingabefeld', (() => { const form = renderSettings([{ key: 'name', label: 'Name', kind: 'readonly', value: projects[1].name }], () => {}); createTagField(form, { tags: projects[1].tags, readonly: true }); return frame('sg-pad', 'width:340px', form); })()),
        sample('Eigenschaften „Eigenheim“ (ETS5, …/20): ohne Tag-Unterstützung gibt es kein Feld „Tags“', props(projects[2]))));
      const shots = [];
      const popupFrame = (value, act = () => {}, h = 380) => {
        const f = frame('sg-fixed', `width:300px;height:${h}px`);
        const cp = createColorPicker(f, { value, presets: 'tags', recent: [...recent], ariaLabel: 'Farbe des Tags' });
        cp.element.style.margin = '8px 0 0 16px';
        shots.push(() => {
          cp.open();
          act(cp);
          const c = document.querySelector('body > .color-popup');
          if (!c) { cp.destroy(); return; }
          const r = cp.element.getBoundingClientRect();
          const fr = f.getBoundingClientRect();
          const copy = c.cloneNode(true);
          cp.close(true);
          copy.removeAttribute('id');
          copy.style.left = `${Math.round(r.left - fr.left - f.clientLeft)}px`;
          copy.style.top = `${Math.round(r.bottom + 2 - fr.top - f.clientTop)}px`;
          f.append(copy);
        });
        return f;
      };
      const more = (cp) => cp.popup.querySelector('.color-popup-more').click();
      body.append(row(
        sample('Farbwähler mit Vorlagen: ETS-Farben, Vorlagen (Farbtöne als Spalten, sehr hell oben → sehr dunkel unten), zuletzt benutzt, Hexcode, „Weitere Farben …“; Häkchen weiß auf der dunklen ETS-Farbe Blau', popupFrame('#0C4B9D')),
        sample('helle Farbe gewählt (Gelb sehr hell): das Häkchen ist dunkel, in der ETS wäre es auf Weiß unsichtbar', popupFrame('#FBF0BC')),
        sample('„Weitere Farben …“ aufgeklappt: Fläche Sättigung × Helligkeit, Farbtonleiste, Vorschau neu/alt und R/G/B des vorhandenen Farbwählers; freie Farbe ohne Häkchen', popupFrame('#123456', more, 620))));
      return () => { for (const x of shots) x(); };
    } },
  { name: 'ga-input', group: 'Projekte (Editor)', title: 'Gruppenadress-Eingabefeld', css: 'src/shared/design/components/ga-input.css', api: 'ga-input.js: createGaInput({ style, value, max, onInput, drop }) → { element, getValue(), setValue(v), focus(), select(), setReadOnly(bool), setInvalid(bool), setWarning(bool), destroy() } · link-dialog.js (Adressfeld mit layout)',
    intro: 'Eingabe einer Gruppenadresse in Teilfeldern mit festem „/“ (GA-3.13–3.15): dreistufig H/M/U, zweistufig H/U, frei eine Zahl. Nur Ziffern; Tab, „/“, „.“ und Leerzeichen springen gleichwertig weiter (ein leeres Teilfeld bekommt eine 0, im letzten nichts), ein volles Teilfeld springt selbst, Rücktaste im leeren Feld zurück, Einfügen („1/2/5“) verteilt. Höhe 40 px, Rahmen --color-border, Fokus --color-accent, ungültig --color-error-border auf --color-error-bg, Warnung --color-warning-border auf --color-warning-bg (Vorrang: ungültig vor Warnung vor Fokus).',
    build(body) {
      const field = (opts, setup) => {
        const g = createGaInput(opts);
        setup?.(g);
        return el('div', 'sg-pad', {}, g.element);
      };
      body.append(el('div', 'sg-col', {},
        row(
          sample('dreistufig H/M/U, leer', field({ style: 'ThreeLevel' })),
          sample('dreistufig, gefüllt', field({ style: 'ThreeLevel', value: '5/0/1' })),
          sample('dreistufig, Fokus (Rahmen Akzent)', (() => { const f = field({ style: 'ThreeLevel', value: '1/2/14' }); force(f.querySelector('.ga-input'), 'focus-within'); return f; })()),
          sample('dreistufig, ungültig (.is-invalid)', field({ style: 'ThreeLevel', value: '0/0/2' }, (g) => g.setInvalid(true))),
          sample('dreistufig, Warnung (.is-warning, gültig, aber nicht im Projekt)', field({ style: 'ThreeLevel', value: '1/2/200' }, (g) => g.setWarning(true))),
          sample('dreistufig, schreibgeschützt (.is-readonly)', field({ style: 'ThreeLevel', value: '0/0/3' }, (g) => g.setReadOnly(true)))),
        row(
          sample('zweistufig H/U (Untergruppe bis 2047)', field({ style: 'TwoLevel', value: '12/345' })),
          sample('zweistufig, leer', field({ style: 'TwoLevel' })),
          sample('frei, eine Zahl (bis 65535)', field({ style: 'Free', value: '4711' })),
          sample('frei, leer', field({ style: 'Free' })))));
    } },
  { name: 'link', group: 'Projekte (Editor)', title: 'Verknüpfen', css: 'src/shared/design/components/link.css', api: 'link-drag.js: createLinkDrag(doc) → { start(e, { type, data, icon, iconCls }), accept(e, text) → bool, active(), destroy() }, linkText(target), ADORNER_OFFSET · link-dialog.js: linkMessage({ kind, title, sub, text }) → Promise<bool>, createLinkDialog(host, { device, coms, gas, target | layout, placeholder, onClose }) → { result, element, update, destroy }, openLinkDialog(props)',
    intro: 'Kommunikationsobjekt ↔ Gruppenadresse verknüpfen wie die ETS6: graue Fahne beim Ziehen (26 px, Symbol, über einem Ziel „Verbinden mit …“), Ziel-Zeile ganz hellblau, Rückfrage und Fehlermeldung (Gerüst, Größe M, die Überschrift ist der Titel im Kopf) und der Dialog „Mit Gruppenadresse verbinden“ (Gerüst, Größe M, weiße Fläche, Felder 24 px, Objektinfo als erste Zeile). Nur Editor (Projekte).',
    build(body) {
      const adorner = (icon, iconCls, text) => {
        const a = el('div', `link-adorner${text ? ' is-target' : ''}`, {}, el('span', `link-adorner-icon mdi mdi-${icon} ${iconCls}`.trim()), el('span', 'link-adorner-text', { text: text ?? '' }));
        a.style.position = 'static';
        return a;
      };
      const tbl = el('article', 'page page--table');
      createColumnTable(tbl, { simple: true, cls: 'data-table', columns: KO_DEMO_COLUMNS.filter((c) => ['nr', 'name', 'dpt'].includes(c.key)), items: [
        { nr: '72', name: 'Temperatur - Ausgabe', dpt: '9.001' },
        { nr: '73', name: 'Temperatur - Messwert senden (Ziel)', dpt: '9.001', cls: 'is-link-target' },
        { nr: '74', name: 'Helligkeit - Messwert senden', dpt: '9.004' },
      ], row: koDemoRow });
      const treeHost = el('div', '', { style: 'width:300px' });
      createTopologyTree(treeHost, { selected: 'a', expanded: new Set(), nodes: [{ key: 'root', label: 'Gruppenadressen', icon: 'view-grid-outline', kids: [
        { key: 'a', label: 'Beleuchtung', icon: 'view-grid-outline' }, { key: 'b', label: 'Heizung', icon: 'view-grid-outline' }] }] });
      const rows = treeHost.querySelectorAll('.topology-row');
      rows[rows.length - 1].classList.add('is-link-target');
      const message = (kind, head, sub, text) => {
        const content = [...(sub ? [el('p', 'link-msg-sub', { text: sub })] : []), el('hr', 'link-msg-rule'), el('p', 'link-msg-text', { text })];
        const buttons = kind === 'error' ? [{ label: 'OK', value: false, primary: true }] : [{ label: 'OK', value: true, primary: true }, { label: 'Abbrechen', value: false }];
        const d = createDialog(document.body, { text: '', content, title: head, kind: kind === 'error' ? 'error' : 'question', buttons });
        const copy = d.element.cloneNode(true);
        d.destroy();
        copy.classList.add('link-msg', `is-${kind}`);
        copy.setAttribute('open', '');
        copy.style.removeProperty('margin-left');
        return copy;
      };
      const gas = [
        { id: 'g1', address: '0/0/1', name: 'Temperatur Wohnzimmer', description: 'Messwert', path: [{ text: 'Messwerte' }, { text: 'Temperatur' }] },
        { id: 'g2', address: '0/0/2', name: 'Temperatur Küche', description: '', path: [{ text: 'Messwerte' }, { text: 'Temperatur' }] },
        { id: 'g3', address: '0/0/3', name: 'Außentemperatur', description: 'verschlüsselt', secure: true, path: [{ text: 'Messwerte' }, { text: 'Temperatur' }] },
      ];
      const props = { device: '1.1.5 Wetterstation', coms: [{ label: '73: Temperatur - Messwert senden' }], gas, placeholder: 'Temperatur (Messwert senden)',
        target: { path: [{ text: 'Messwerte' }, { text: 'Temperatur' }], prefix: '0/0', parent: 'm1', used: new Set([1, 2, 3]), max: 255, free: 4 } };
      const fullProps = { ...props, target: undefined, layout: { style: 'ThreeLevel', max: 255, first: '5/0/1',
        mains: [{ id: 'm1', address: 0, name: 'Messwerte', used: new Set(), middles: [{ id: 'm1a', address: 0, name: 'Temperatur', used: new Set([1, 2, 3]) }] }] } };
      const linkShot = (choose, p = props, typedValue = null) => {
        const d = createLinkDialog(document.body, p);
        if (typedValue !== null) {
          const parts = [...d.element.querySelectorAll('.link-dialog-addr .ga-input-part')];
          if (parts.length) { typedValue.split('/').forEach((v, i) => { if (parts[i]) parts[i].value = v; }); parts[parts.length - 1].dispatchEvent(new Event('input')); }
          else { const a = d.element.querySelector('.link-dialog-addr input'); a.value = typedValue; a.dispatchEvent(new Event('input')); }
        }
        if (choose) d.element.querySelector('tr[data-ga="g2"]').click();
        const copy = d.element.cloneNode(true);
        const live = d.element.querySelectorAll('input');
        copy.querySelectorAll('input').forEach((inp, i) => { inp.value = live[i].value; if (live[i].readOnly) inp.readOnly = true; });
        d.destroy();
        copy.setAttribute('open', '');
        copy.style.position = 'static';
        copy.style.margin = '0';
        return copy;
      };
      body.append(el('div', 'sg-col', {},
        row(
          sample('Fahne ohne Ziel: nur das Symbol', frame('sg-pad', '', adorner('swap-horizontal', 'is-com', ''))),
          sample('Fahne über einem Ziel: „Verbinden mit …“ (Symbol der Gruppenadresse)', frame('sg-pad', '', adorner('view-grid-outline', 'is-ga', 'Verbinden mit 0/0/1 GA')))),
        row(
          sample('Ziel-Zeile in der Tabelle: ganz hellblau, ohne Rahmen', frame('', 'width:520px;overflow:auto', tbl)),
          sample('Ziel-Zeile im Baum', frame('sg-pad', '', treeHost))),
        sample('Rückfrage: abweichende Objektgrößen – „OK“ primär', frame('sg-scrim', '', message('question', 'Mit Gruppenadresse verbinden', '0/0/1 GA',
          'Eine oder mehrere Gruppenadressen haben vom Kommunikationsobjekt abweichende Objektgrößen. Klicken Sie auf OK, um den Datentyp des Kommunikationsobjekts für die Gruppenadressen zu übernehmen. Andernfalls klicken Sie auf Abbrechen.'))),
        sample('Fehlermeldung: Validierung fehlgeschlagen – nur „OK“', frame('sg-scrim', '', message('error', 'Validierung fehlgeschlagen', 'Gruppenadresse „0/0/1 GA“ mit „Temperatur (Messwert senden)“ verbunden.',
          'Die Gruppenadresse „0/0/1 GA“ konnte nicht mit dem Kommunikationsobjekt „73: Temperatur - Messwert senden“ verbunden werden. Objektgröße ist unterschiedlich.'))),
        sample('Dialog „Mit Gruppenadresse verbinden“: neue Gruppenadresse 0/0/4 (Name leer → Platzhalter), „Erstellen & Verbinden“', frame('sg-scrim', '', linkShot(false))),
        sample('Dialog mit gewählter vorhandener Gruppenadresse: Felder nur Anzeige, „Verbinden“', frame('sg-scrim', '', linkShot(true))),
        sample('Dialog mit vollständiger Adresse in Teilfeldern (.is-full, ga-input): 0/0/4 gültig, Pfad der vorhandenen Gruppen', frame('sg-scrim', '', linkShot(false, fullProps, '0/0/4'))),
        sample('Dialog mit vollständiger Adresse: 0/0/2 vergeben → .is-invalid, Meldung, Knopf gesperrt', frame('sg-scrim', '', linkShot(false, fullProps, '0/0/2'))),
        sample('Dialog mit vollständiger Adresse: 5/0/1 mit fehlenden Gruppen (werden angelegt)', frame('sg-scrim', '', linkShot(false, fullProps)))));
    } },
  { name: 'ga-transfer', group: 'Überlagerungen', title: 'Gruppenadressen exportieren und importieren', css: 'src/shared/design/components/ga-transfer.css', api: 'ga-export-dialog.js: createGaExportDialog(host, { tree, selection, projectName, storage }) → { result, element, destroy } · ga-transfer-ui.js: radioGroup({ key, legend, name, options, value }), namesOptions, addressOptions · editor/ui/ga-import-dialog.js: createGaImportDialog(host, { api, project, style }) (nur Editor, mit Bericht; hier nicht gezeigt)',
    intro: 'Dialog „Gruppenadressen exportieren“ auf dem Dialog-Gerüst (Größe M, 560 px): Umfang als Hinweis, Format als Radio-Knöpfe nebeneinander (fieldset.ga-radios mit .ui-radio-group), bei CSV die Klapplisten „Namen“ und „Adresse“ untereinander über die volle Breite, Trennzeichen und Kopfzeilen-Kästchen, dann Zeichensatz und Dateiname; bei „OpenKNX TSV“ ist der Zeichensatz fest (UTF-8) und ausgegraut. Der Import-Dialog (nur Editor) benutzt dieselben Bausteine, danach den Bericht mit Wahl je Zeile.',
    build(body) {
      const tree = { style: 'ThreeLevel', mains: [{ address: 0, middles: [{ address: 1, addresses: [{ address: 1, name: 'Licht Küche', dpt: 'DPST-1-1' }] }] }] };
      const shot = (prefs, opts = {}) => {
        const storage = { getItem: () => JSON.stringify(prefs), setItem() {} };
        const d = createGaExportDialog(document.body, { tree, projectName: 'Haus', storage, ...opts });
        const copy = d.element.cloneNode(true);
        d.destroy();
        copy.setAttribute('open', '');
        return copy;
      };
      body.append(el('div', 'sg-col', {},
        sample('ETS-XML (Vorgabe): Radio „ETS-XML“ gewählt, CSV-Felder ausgeblendet, Zeichensatz wählbar', frame('sg-scrim', 'width:592px', shot({ format: 'xml' }))),
        sample('CSV: Klapplisten „Namen“ und „Adresse“ untereinander, Trennzeichen, Kopfzeilen-Kästchen', frame('sg-scrim', 'width:592px', shot({ format: 'csv', header: true, separator: ';' }))),
        sample('OpenKNX TSV: Zeichensatz fest UTF-8 und gesperrt (ausgegraut), Dateiname openknx_ga.tsv', frame('sg-scrim', 'width:592px', shot({ format: 'tsv' }))),
        sample('Umfang: zwei ausgewählte Elemente', frame('sg-scrim', 'width:592px', shot({ format: 'xml' }, { selection: ['a', 'b'] })))));
    } },

  { name: 'overlay-scrollbar', group: 'Bereiche', title: 'Scrollbalken als Linie über dem Inhalt (BED-41)', css: 'src/shared/design/components/overlay-scrollbar.css', api: 'overlay-scrollbar.js: installOverlayScrollbars() – einmal je Werkzeug beim Start; Ausnahme: Attribut data-no-overlay-scrollbar',
    intro: 'Einheitlicher, schlanker Scrollbalken für jedes scrollbare Feld: eine 4 px breite Linie über dem Inhalt, ohne Bahn und Pfeile, nimmt keinen Platz. Sie erscheint bei Mausbewegung im Feld und beim Rollen, wird unter der Maus 6 px breit und dunkler und ist ziehbar; ein Klick in die Bahn blättert eine Seite. Kein eigener Code je Feld: main.js ruft installOverlayScrollbars() auf, alle Felder dieser Seite zeigen die Linie.',
    build(body) {
      const rows = (n) => Array.from({ length: n }, (_, i) => el('div', '', { style: 'padding:4px 8px' }, `Zeile ${i + 1}`));
      body.append(
        row(
          sample('Senkrecht: Liste mit Überlauf (Maus darüber bewegen oder rollen)', el('div', '', { style: 'width:240px;height:120px;overflow:auto;border:1px solid var(--color-border)' }, ...rows(30))),
          sample('Waagerecht und senkrecht: beide Linien, die Ecke bleibt frei', el('div', '', { style: 'width:240px;height:120px;overflow:auto;border:1px solid var(--color-border)' }, el('div', '', { style: 'width:480px' }, ...rows(30))))));
    } },
];
