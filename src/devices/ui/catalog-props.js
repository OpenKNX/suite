import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { N_ } from '../../shared/core/i18n.js';
import { saveBlob } from '../../shared/ui/save-blob.js';
import { createTableSelection } from '../../shared/ui/table-select.js';
import { createColumnTable } from '../../shared/ui/column-table.js';
import { createPropsShell, propsList } from './props-shell.js';
import { dateText, sizeText } from './catalog-format.js';
import { errorText } from './labels.js';
import { variantLabel } from '../catalog/model/variant.mjs';

const OPEN_KEY = 'openknx.devices.catalogProps';
const FW_COLS_KEY = 'openknx.cols.devicesCatalogFw';
const INFO_TABS = [['info', 'information-outline', 'Info']];
const TABS = [['general', 'information-outline', 'Allgemein'], ['devices', 'chip', 'Geräte']];
const KIND_SHORT = { uf2: N_('UF2'), factory: N_('Factory'), bin: N_('BIN'), gz: N_('GZ') };
const KIND_TEXT = { uf2: N_('UF2'), factory: N_('Factory-Image (.factory.bin)'), bin: N_('Firmware (.bin)'), gz: N_('Firmware gepackt (.bin.gz)') };

export function shortFileName(f) {
  const base = String(f.base ?? '');
  const m = /\.(?:factory\.bin|bin\.gz|bin|uf2)$/i.exec(base);
  const label = variantLabel(f);
  if (!m || !label) return base;
  const stem = base.slice(0, m.index);
  if (!stem.toLowerCase().endsWith(label.toLowerCase())) return base;
  const prefix = stem.slice(0, stem.length - label.length).replace(/[-_ ]+$/, '');
  return `${prefix || 'firmware'}${m[0]}`;
}

export function groupVariants(files) {
  const map = new Map();
  for (const f of files) { const k = variantLabel(f); if (!map.has(k)) map.set(k, []); map.get(k).push(f); }
  return [...map].map(([name, list]) => ({ name, files: list })).sort((a, b) => (a.name === '' ? 1 : 0) - (b.name === '' ? 1 : 0));
}

export const fwColumns = () => [
  { key: 'device', title: t('Gerät'), grow: 1, minWidth: 80, shrink: 'middle' },
  { key: 'arch', title: t('MCU'), grow: 0, minWidth: 64, sample: 'ESP32-S3', optional: 1 },
  { key: 'size', title: t('Größe'), grow: 0, minWidth: 64, cls: 'catalog-size', sample: '2.048 KiB', optional: 2 },
];

export function createCatalogProps({ store, menu, onError = () => {} }) {
  let ctx = null;
  let alive = true;
  const fw = new Map();
  const shell = createPropsShell({ openKey: OPEN_KEY, tabs: TABS, cls: 'catalog-props', onTab: () => { draw(); if (current()) probe(current()); } });
  const { element, rail, body } = shell;
  const ac = new AbortController();
  let fwTable = null;
  let shownFiles = new Map();

  const keyOf = (a) => (a ? (a.import ? `import:${a.import}` : a.url ?? null) : null);
  const entryOf = (a) => { const k = keyOf(a); if (!k) return null; if (!fw.has(k)) fw.set(k, { cached: a.import ? true : null, state: 'idle', files: [], sha256: null, error: '', progress: null, probing: false }); return fw.get(k); };
  const current = () => ctx?.asset ?? null;
  const yesNo = (v) => (v === null || v === undefined ? null : v ? t('Ja') : t('Nein'));
  const link = (text, href) => (href ? { text, href } : null);
  const section = (id, title, ...kids) => el('section', 'details-section', { 'data-section': id }, el('h3', '', { text: title }), ...kids);

  function general() {
    if (ctx.kind === 'group') return [section('group', t('Gruppe'), propsList([[t('Name'), ctx.title], [t('Anzahl'), String(ctx.count)]]))];
    if (ctx.kind === 'import') {
      const i = ctx.imp;
      return [section('import', t('Import'), propsList([
        [t('Name'), i.name], [t('Version'), i.version ?? null], [t('Applikation'), i.appName ?? null], [t('App-IDs'), (i.appIds ?? []).join(', ') || null],
        [t('Größe'), sizeText(i.size)], [t('SHA-256'), i.sha256 ?? null], [t('Importiert am'), Number.isFinite(i.importedAt) ? dateText(new Date(i.importedAt).toISOString()) : null],
        [t('Firmware enthalten'), yesNo(i.hasFirmware === true)],
      ]))];
    }
    const { app, release, asset } = ctx;
    const out = [section('app', t('Anwendung'), propsList([
      [t('Name'), app.repository], [t('Beschreibung'), app.description || null], [t('App-IDs'), app.appIds.map((a) => `${a.appId} (${a.label})`).join(', ') || null],
      [t('Hilfe-Thread'), link(app.helpThread, app.helpThread)], [t('Repository'), link(app.repoUrl, app.repoUrl)],
    ]))];
    if (release) {
      out.push(section('release', t('Release'), propsList([
        [t('Version'), release.version ?? release.tag], [t('Tag'), release.tag], [t('Datum'), release.publishedAt ? dateText(release.publishedAt) : null],
        [t('Vorabversion'), yesNo(release.prerelease === true)], [t('Release-Seite'), link(t('Release-Seite öffnen'), release.url)],
      ])));
    }
    if (asset) {
      out.push(section('file', t('Datei'), propsList([
        [t('Name'), asset.name], [t('Größe'), sizeText(asset.size)], [t('SHA-256'), asset.sha256 ?? t('nicht bestätigt')], [t('Schon geladen'), yesNo(entryOf(asset)?.cached)],
      ])));
    }
    return out;
  }

  const progressNode = (e) => {
    const total = e.progress?.total || 0;
    const pct = total ? Math.min(100, Math.round(((e.progress?.done ?? 0) / total) * 100)) : 0;
    return el('div', 'import-progress catalog-props-progress', { 'data-role': 'asset-progress', role: 'status' },
      el('div', 'import-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, el('div', 'import-bar-fill', { style: `width: ${pct}%` })),
      el('span', 'import-count', { text: total ? `${pct} %` : '' }));
  };
  function openMenu(item, x, y, target) {
    const entries = item.v.files.map((f, i) => ({ action: `file:${i}`, icon: 'download', label: t('{typ} herunterladen', { typ: t(KIND_SHORT[f.kind] ?? f.kind) }) }));
    menu.open([...entries, { separator: true }], x, y, (action) => { const f = item.v.files[Number(action.slice(5))]; if (f && action.startsWith('file:')) download(f, item.a); }, { target });
  }
  const MAIN_ORDER = ['uf2', 'factory', 'bin', 'gz'];
  const NL = String.fromCharCode(10);
  const mainFile = (v) => [...v.files].sort((x, y) => MAIN_ORDER.indexOf(x.kind) - MAIN_ORDER.indexOf(y.kind))[0];
  const archOfDevice = (v) => { const list = [mainFile(v), ...v.files].map((f) => f.arch).filter(Boolean); return list.length ? [...new Set(list)].join(', ') : '–'; };
  const FW_VALUE = { device: (it) => it.v.name || '–', arch: (it) => archOfDevice(it.v), size: (it) => it.main.size ?? 0 };
  function fileTable(variants, a) {
    const host = el('div', 'catalog-fw-host');
    const items = variants.map((v) => ({ v, main: mainFile(v) }));
    const row = (it) => {
      const id = it.main.name;
      shownFiles.set(id, { f: it.main, v: it.v, a });
      const tr = el('tr', 'catalog-fw-file', { 'data-file': id, tabindex: '-1', title: it.v.files.map((f) => f.name).join(NL) });
      const kindTitle = it.v.files.map((f) => `${t(KIND_SHORT[f.kind] ?? f.kind)}: ${t(KIND_TEXT[f.kind] ?? f.kind)}`).join(NL);
      return { tr, cells: { device: el('span', '', { text: it.v.name || '–', title: it.v.files.map((f) => f.base).join(NL) }), arch: el('span', '', { text: archOfDevice(it.v), title: kindTitle }), size: sizeText(it.main.size) } };
    };
    const decorate = () => { const first = ct.table.querySelector('tbody tr[data-file]'); if (first && !ct.table.querySelector('tbody tr[data-file][tabindex="0"]')) first.tabIndex = 0; };
    const redraw = () => { shownFiles = new Map(); ct.update({ items, columns: fwColumns() }); decorate(); };
    shownFiles = new Map();
    const ct = createColumnTable(host, { storeKey: FW_COLS_KEY, cls: 'data-table catalog-fw-table', columns: fwColumns(), items, value: (it, k) => FW_VALUE[k](it), sessionSort: true, fit: true, onChange: redraw, row });
    decorate();
    fwTable = ct;
    return host;
  }
  function devices() {
    const a = current();
    if (!a || !keyOf(a)) return [el('p', 'empty-hint', { text: ctx.kind === 'app' && ctx.release ? t('Dieses Release hat kein Zip') : t('Wähle eine Zeile der Tabelle, um die Hardware-Varianten ihres Zips zu sehen.') })];
    const e = entryOf(a);
    if (e.state === 'loading') return [el('p', 'empty-hint', { text: t('Das Paket wird geladen …') }), progressNode(e)];
    if (e.state === 'ready') {
      if (!e.files.length) return [el('p', 'empty-hint', { 'data-role': 'no-firmware', text: t('Dieses Paket enthält keine Firmware.') })];
      return [fileTable(groupVariants(e.files), a)];
    }
    if (e.state !== 'error' && (e.cached === null || (e.cached === true && !a.import) || a.import)) return [el('p', 'empty-hint', { text: t('Das Paket wird gelesen …') })];
    const again = el('button', 'btn props-action', { type: 'button', 'data-action': 'asset-load' }, el('span', `mdi mdi-${a.import ? 'refresh' : 'tray-arrow-down'}`, { 'aria-hidden': 'true' }), el('span', '', { text: a.import ? t('Erneut lesen') : t('Lokal herunterladen') }));
    again.addEventListener('click', () => load(a), { signal: ac.signal });
    return [
      ...(e.state === 'error' ? [el('div', 'details-warning', { 'data-role': 'asset-error' }, el('span', 'mdi mdi-alert-outline', { 'aria-hidden': 'true' }), el('span', 'details-warning-text', { text: e.error }))] : []),
      ...(a.import ? [] : [el('p', 'empty-hint', { text: t('Das Paket ist noch nicht geladen. Es wird erst nach „Lokal herunterladen“ aus dem Netz geholt.') })]),
      el('div', 'props-actions', {}, again),
    ];
  }

  const same = (a) => alive && keyOf(current()) === keyOf(a);
  async function probe(a) {
    const e = entryOf(a);
    if (!e) return;
    if (!a.import && e.cached !== true && !e.probing) {
      e.probing = true;
      try { e.cached = (await store.catalogAssetState(a.url))?.cached === true; } catch { e.cached = false; }
      e.probing = false;
      if (same(a)) draw();
    }
    if (e.cached === true && e.state === 'idle' && shell.tab() === 'devices' && same(a)) await fetchList(a, { network: false });
  }
  async function fetchList(a, { network }) {
    const e = entryOf(a);
    if (e.state === 'loading') return;
    e.state = 'loading'; e.error = ''; e.progress = { done: 0, total: a.size ?? 0 };
    if (same(a)) draw();
    try {
      const r = await store.catalogAsset(a.import ? { import: a.import } : { url: a.url, sha256: a.sha256, ...(network ? {} : { cachedOnly: true }) });
      e.files = r.files ?? []; e.sha256 = r.sha256 ?? a.sha256 ?? null; e.cached = true; e.state = 'ready';
    } catch (err) {
      if (!network && !a.import && err?.code === 'assetNotLoaded') { e.state = 'idle'; e.cached = false; }
      else { e.state = 'error'; e.error = errorText(err); if (!a.import) e.cached = false; }
    }
    if (same(a)) draw();
  }
  const load = (a) => fetchList(a, { network: true });

  const busy = new Set();
  async function download(f, a) {
    const k = `${keyOf(a)}|${f.name}`;
    if (!a || busy.has(k)) return;
    busy.add(k);
    try {
      const e = entryOf(a);
      const buf = await store.catalogAssetFile(a.import ? { import: a.import, file: f.name } : { url: a.url, sha256: e?.sha256 ?? a.sha256, file: f.name });
      if (alive) saveBlob(new Blob([buf], { type: 'application/octet-stream' }), f.base);
    } catch (err) { if (alive) onError(err, f.base); } finally { busy.delete(k); }
  }
  const off = store.on?.((ev) => {
    if (!alive || ev.kind !== 'assetload') return;
    const url = ev.event?.url;
    const e = url ? fw.get(url) : null;
    if (!e) return;
    if (ev.event.phase === 'done') {
      e.cached = true;
      const a = current();
      if (a && a.url === url) { if (e.state === 'loading') return; draw(); probe(a); }
      return;
    }
    if (ev.event.phase === 'removed') {
      if (e.state === 'loading') return;
      e.cached = false; e.state = 'idle'; e.files = []; e.sha256 = null; e.error = '';
      const a = current();
      if (a && a.url === url) draw();
      return;
    }
    const a = current();
    if (!a || a.url !== url || e.state !== 'loading') return;
    e.progress = ev.event;
    body.querySelector('[data-role="asset-progress"]')?.replaceWith(progressNode(e));
  }) ?? (() => {});

  const itemOf = (id) => shownFiles.get(id) ?? null;
  const sel = createTableSelection(body, {
    attr: 'data-file', multi: false,
    onOpen: (id) => { const it = itemOf(id); if (it) download(it.f, it.a); },
    keyHandlers: { onOpen: (tr) => { const it = itemOf(tr.dataset.file); if (it) download(it.f, it.a); } },
    onContextMenu: (id, e) => { const it = itemOf(id); if (!it) return; e.preventDefault(); openMenu(it, e.clientX, e.clientY, e.target); },
  });
  body.addEventListener('keydown', (ev) => {
    const tr = ev.target.closest?.('tr.catalog-fw-file');
    if (!tr || !(ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey))) return;
    const it = itemOf(tr.dataset.file);
    if (!it) return;
    ev.preventDefault();
    const b = tr.getBoundingClientRect();
    sel.contextSelect(tr.dataset.file);
    openMenu(it, Math.round(b.left + 24), Math.round(b.bottom), tr);
  }, { signal: ac.signal });

  function draw() {
    fwTable?.destroy(); fwTable = null;
    shownFiles = new Map();
    sel.clear();
    if (mode === 'info') { body.replaceChildren(); return; }
    if (!ctx) { body.replaceChildren(el('div', 'props-empty', { text: t('Wähle links eine Anwendung oder eine Gruppe, um ihre Eigenschaften zu sehen.') })); return; }
    const title = ctx.kind === 'group' ? ctx.title : ctx.kind === 'import' ? ctx.imp.name : ctx.app.repository;
    const sub = ctx.kind === 'app' && ctx.release ? (ctx.release.version ?? ctx.release.tag) : '';
    if (shell.tab() !== 'general') { body.replaceChildren(...devices()); return; }
    body.replaceChildren(el('div', 'details-head', {}, el('h2', '', { text: title }), ...(sub ? [el('div', 'muted', { text: sub })] : [])), ...general());
  }
  let mode = 'releases';
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    shell.setTabs(next === 'info' ? INFO_TABS : TABS, { persist: next !== 'info' });
    draw();
    if (current()) probe(current());
  }
  function show(next) {
    ctx = next;
    draw();
    if (current()) probe(current());
  }
  show(null);
  return { element, rail, show, setMode, loadAsset: (a) => load(a), destroy() { alive = false; off(); ac.abort(); fwTable?.destroy(); sel.destroy(); shell.destroy(); } };
}
