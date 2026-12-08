import { serverBoot } from './server-boot.js';
import { knownBoot, bootChanged } from './server-watch.js';
import { isLocked } from './project-transfer.js';
import { N_ } from '../core/i18n.js';
import { t, locale, pt } from './i18n.js';
import { rootOf, tabLabels } from './project-kit.js';
import { releaseOnPageHide } from './edit-session-release.js';
import { createEditSession } from './edit-session.js';
import { ask } from './dialog.js';
import { deviceBusyText } from './device-busy-note.js';
import { deviceLabel } from '../core/device-label.js';
import { listNames } from './name-list.js';
import { prepareProject } from './project-prepare.js';
import { createContextMenu } from './context-menu.js';
import { VIEWS_MAX, viewLabels } from '../core/project-views-format.js';
import { PANELS, PRODUCTS_PANEL } from './project-window.js';
import { viewTooltipContent } from './view-tooltip.js';
import { extViewOf, isDevSel } from './project-kit.js';
import { viewStorage } from '../platform/view-storage.js';
import { setShellTabState } from './shell-tab.js';
import { descriptionInNameOn } from '../platform/description-in-name.js';
import { settingsSource } from '../platform/settings.js';

export const PROJECT_TAB_ICON = 'home-city-outline';
export const viewTabIcon = (kind) => (kind ? (kind === 'products' ? PRODUCTS_PANEL.icon : PANELS.find((x) => x.value === kind)?.icon) : null) ?? PROJECT_TAB_ICON;

export const paneFields = () => ({ sel: { kind: 'root' }, panel: 'products', prevPanel: null, pcatSel: null, expanded: new Set(['line:1.0', 'line:1.1']), center: null, tableSel: null, lineSel: null,
  spaceSel: null, funcSel: null, tradeSel: null, gaSel: null, entrySel: null, assocs: null, assocsReq: 0, pendingTableSel: null,
  treeMulti: null, tunnelMulti: null, gaTreeMulti: null, multiKeepFor: null });

export function createProjectOpen(sh) {
  const { ctx, api, P, RO, roHome, setStatus } = sh;
  const { SF } = sh;
  const { forgetNav, routeId } = sh;
  const noteCoverTags = (...a) => sh.noteCoverTags(...a);
  const restorePanes = (...a) => sh.restorePanes(...a);
  const routeProjects = (...a) => sh.routeProjects(...a);
  const showHome = (...a) => sh.showHome(...a);

  const openIds = () => P.open.map((o) => o.id);

  const agoText = (ms) => {
    if (!Number.isFinite(ms)) return '?';
    const s = Math.round(Math.max(ms, 0) / 1000);
    const f = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
    if (s < 90) return f.format(-s, 'second');
    if (s < 5400) return f.format(-Math.round(s / 60), 'minute');
    if (s < 129600) return f.format(-Math.round(s / 3600), 'hour');
    return f.format(-Math.round(s / 86400), 'day');
  };
  const sinceText = ({ since, lastSeen, idleMs }) => {
    if (![since, lastSeen, idleMs].every(Number.isFinite)) return '?';
    return new Date(Date.now() - Math.max(0, lastSeen + idleMs - since)).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
  };
  async function chooseEditLock({ prj, since, lastSeen, idleMs, orphaned }) {
    const name = P.projects?.find((x) => x.id === prj)?.name ?? P.open.find((o) => o.id === prj)?.name ?? prj;
    const what = orphaned
      ? t('Das Projekt „{name}“ ist in einem anderen Fenster geöffnet, das sich zuletzt {ago} gemeldet hat (vermutlich geschlossen).', { name, ago: agoText(idleMs) })
      : t('Das Projekt „{name}“ wird seit {since} in einem anderen Fenster bearbeitet.', { name, since: sinceText({ since, lastSeen, idleMs }) });
    const v = await ask(`${what}

${t('„Nur lesen“ zeigt das Projekt ohne Änderungen. „Übernehmen“ bearbeitet es hier; das andere Fenster wechselt dann auf „nur lesen“.')}`, {
      title: t('Projekt ist bereits geöffnet'), icon: 'lock-outline', kind: 'warning',
      buttons: [{ label: t('Nur lesen'), value: 'readonly', primary: true }, { label: pt('Bearbeitungssperre', 'Übernehmen'), value: 'takeover' }, { label: t('Abbrechen'), value: null, cancel: true }],
    });
    return v === 'readonly' || v === 'takeover' ? v : 'cancel';
  }
  const editSession = RO || !api.projects?.editSession ? null : createEditSession({ api, choose: chooseEditLock, onClosed: (prj) => { onProjectClosed({ prj }); } });
  const editReadOnly = (prj) => !!editSession?.readOnly(prj);
  if (editSession) {
    releaseOnPageHide({ target: globalThis, ids: () => editSession.holderIds(), release: (id, opts) => editSession.release(id, opts) });
    api.onEditLocked?.((prj) => editSession.lost(prj));
    editSession.onChange((prj, mode, reason) => {
      if (mode === 'holder') {
        for (const tb of ctx.tabs) if (tb.prj === prj) tb.state.readonly = false;
        syncLockBar();
        ctx.projectUndo?.load(prj);
        return;
      }
      for (const tb of ctx.tabs) if (tb.prj === prj) tb.state.readonly = true;
      forgetHistory(prj);
      const d = P.data.get(prj);
      if (d) { sh.redrawDevice?.(d); sh.renderWindow?.(d); }
      syncLockBar();
      ctx.renderTabs();
      ctx.renderProps();
      if (reason === 'takenOver') setStatus(t('Ein anderes Fenster bearbeitet dieses Projekt jetzt. Dieses Fenster zeigt es nur noch zum Lesen.'), 'hint');
    });
  }

  const frozen = (x) => !RO && editReadOnly(typeof x === 'string' ? x : rootOf(x)?.id ?? null);

  const deviceBusy = (x, devId) => {
    if (RO || !devId || !ctx.programOps?.busy) return null;
    const prj = typeof x === 'string' ? x : rootOf(x)?.id ?? null;
    return prj ? ctx.programOps.busy(prj, devId) : null;
  };
  const deviceFrozen = (x, devId) => frozen(x) || !!deviceBusy(x, devId);
  function refuseBusy(x, devId) {
    const k = deviceBusy(x, devId);
    if (!k) return false;
    setStatus(deviceBusyText(k), 'hint');
    return true;
  }
  function refuseBusyDevices(x, devs) {
    const hit = devs.filter((dv) => deviceBusy(x, dv.id));
    if (!hit.length) return false;
    setStatus(t('Nicht möglich: Für {devices} läuft oder wartet ein Programmierauftrag – danach lässt sich die Aktion ausführen.', { devices: listNames(hit.map(deviceLabel)) }), 'hint');
    return true;
  }
  function refuseBusyGroup(x, ids) {
    if (RO || !ctx.programOps?.busy) return false;
    const d = rootOf(x);
    if (!d?.project) return false;
    const want = new Set(ids);
    const all = new Set();
    const walk = (n, inside) => {
      if (Array.isArray(n)) { for (const v of n) walk(v, inside); return; }
      if (!n || typeof n !== 'object') return;
      const here = inside || want.has(n.id);
      if (here && typeof n.id === 'string') all.add(n.id);
      for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v, here);
    };
    walk(d.project.groupAddresses, false);
    for (const id of ids) all.add(id);
    const hit = d.project.devices.filter((dv) => Object.values(dv.links ?? {}).some((l) => l.some((g) => all.has(g))));
    if (!hit.some((dv) => deviceBusy(d.id, dv.id))) return false;
    setStatus(t('Nicht möglich: Für Geräte mit Verknüpfungen zu dieser Gruppenadresse läuft oder wartet ein Programmierauftrag: {devices}.', { devices: listNames(hit.filter((dv) => deviceBusy(d.id, dv.id)).map(deviceLabel)) }), 'hint');
    return true;
  }
  let busyNow = new Map();
  function syncDeviceBusy() {
    const ops = ctx.programOps;
    if (!ops?.busy) return;
    const now = new Map();
    for (const r of ops.state().rows) {
      if (r.status === 'error' || r.kind === 'online' || !r.deviceId) continue;
      const k = `${r.project}|${r.deviceId}`;
      if (now.get(k) !== 'running') now.set(k, r.status === 'queued' ? 'queued' : 'running');
    }
    const prjs = new Set();
    for (const k of new Set([...busyNow.keys(), ...now.keys()])) if (busyNow.get(k) !== now.get(k)) prjs.add(k.split('|')[0]);
    busyNow = now;
    if (!prjs.size) return;
    sh.refreshProgram?.();
    for (const tb of ctx.tabs) if (prjs.has(tb.prj)) tb.state.busy = ops.busy(tb.prj, tb.dev);
    let shown = false;
    for (const prj of prjs) {
      const d = P.data.get(prj);
      if (d && isActive(prj)) { sh.redrawDevice?.(d); shown = true; }
    }
    if (shown) ctx.renderProps();
  }

  function syncLockBar() {
    P.bar?.update({ readOnly: !!editSession && !!P.active && editSession.readOnly(P.active) });
  }
  async function takeOverEdit(prj) {
    if (!editSession || !editSession.readOnly(prj)) return false;
    const v = await ask(t('Die Bearbeitung dieses Projekts hier übernehmen? Das andere Fenster wechselt auf „nur lesen“ und seine Rückgängig-Liste verfällt.'), {
      title: t('Bearbeitung übernehmen'), icon: 'lock-open-outline', kind: 'warning',
      buttons: [{ label: t('Bearbeitung übernehmen'), value: 'yes', primary: true }, { label: t('Abbrechen'), value: null, cancel: true }],
    });
    if (v !== 'yes') return false;
    let ok = false;
    try { ok = await editSession.takeOver(prj); } catch (e) { setStatus(e?.message ?? String(e), e); return false; }
    if (!ok) { setStatus(t('Die Bearbeitung konnte nicht übernommen werden.'), 'hint'); return false; }
    await dropDeviceTabs(prj);
    await sh.reloadProject?.(prj);
    syncLockBar();
    ctx.renderTabs();
    ctx.renderProps();
    return true;
  }

  function saveOpen() {
    P.home?.update({ open: openIds() });
    ctx.diagnostics?.syncProjects?.();
    if (RO) return;
    P.unrestored = (P.unrestored ?? []).filter((id) => !P.open.some((o) => o.id === id));
    const out = P.open.map((o) => o.id);
    for (const id of P.unrestored) {
      const before = (P.restoredOrder ?? []).slice(0, (P.restoredOrder ?? []).indexOf(id));
      let at = 0;
      for (const b of before) { const i = out.indexOf(b); if (i >= 0) at = Math.max(at, i + 1); }
      out.splice(at, 0, id);
    }
    try { viewStorage().setItem('openknx.prj.tabs', JSON.stringify({ boot: ctx.boot ?? ctx.storedBoot ?? null, ids: out })); } catch { }
  }

  let bootAt = 0;
  let tabsRestored = false;
  async function noteBoot(force = false) {
    if (RO || !tabsRestored || typeof api.about !== 'function' || (!force && Date.now() - bootAt < SYNC_MIN_MS)) return;
    bootAt = Date.now();
    let boot;
    try { boot = (await api.about())?.boot; } catch { return; }
    if (typeof boot !== 'string' || boot === ctx.boot) return;
    const was = knownBoot(ctx);
    if (!bootChanged(was, boot)) { ctx.boot = boot; saveOpen(); ctx.renderTabs(); return; }
    ctx.reloadPage?.();
  }

  async function restoreProjectTabs() {
    try { return await restoreProjectTabsRun(); } finally { tabsRestored = true; }
  }

  async function restoreProjectTabsRun() {
    if (RO) {
      try { for (const p of await api.projects.list()) if (!P.open.some((o) => o.id === p.id)) P.open.push({ id: p.id, name: p.name }); } catch { }
      return;
    }
    let raw = null;
    try { raw = JSON.parse(viewStorage().getItem('openknx.prj.tabs') || 'null'); } catch { raw = null; }
    let ids = Array.isArray(raw) ? raw : Array.isArray(raw?.ids) ? raw.ids : [];
    if (typeof raw?.boot === 'string') ctx.storedBoot ??= raw.boot;
    const sb = await serverBoot(ctx);
    let discarded = new Set();
    if (typeof sb.boot === 'string') {
      if (raw?.boot !== sb.boot && !sb.dev) {
        discarded = new Set(ids.filter((x) => typeof x === 'string'));
        ids = [];
      }
    } else if (!sb.reachable) {
      P.unrestored = ids.filter((x) => typeof x === 'string');
      P.restoredOrder = [...P.unrestored];
      P.restoredLocked = null;
      saveOpen();
      return;
    }
    const locked = new Set();
    P.unrestored = [];
    P.restoredOrder = Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [];
    let listed = null;
    try {
      const l = await api.projects.list();
      if (Array.isArray(l)) { listed = new Map(l.map((x) => [x.id, x])); if (!P.projects?.length) P.projects = l; }
    } catch { }
    for (const id of Array.isArray(ids) ? ids : []) {
      if (typeof id !== 'string' || P.open.some((o) => o.id === id)) continue;
      const row = listed?.get(id);
      if (row) {
        if (row.locked) locked.add(id); else if (row.upgrading) P.unrestored.push(id); else if (!row.archived) P.open.push({ id, name: row.name });
        continue;
      }
      try { const p = await api.projects.get(id); if (!p.archived) P.open.push({ id, name: p.name }); } catch (e) {
        if (isLocked(e)) locked.add(id);
        else if (e?.data?.code === 'upgradeBusy') P.unrestored.push(id);
        else if (e?.status !== 404) P.unrestored.push(id);
      }
    }
    const id = routeId(location.hash);
    P.restoredLocked = id && locked.has(id) && !sb.dev ? location.hash : null;
    P.restoredDiscarded = id && discarded.has(id) ? location.hash : null;
    P.listLoaded = true;
    saveOpen();
    if (api.projects.view?.get && sh.views?.preload) {
      await Promise.all(P.open.map((o) => Promise.resolve().then(() => api.projects.view.get(o.id)).then((v) => { sh.views.preload(o.id, v?.views); }, () => {})));
    }
  }

  const isActive = (id) => P.active === id && (ctx.view === 'project' || (ctx.view === 'device' && ctx.S?.prj === id));

  P.tabOrder ??= [];
  const tabKeyOf = (prj, view) => `${prj}|${view ?? ''}`;
  const viewsOfPrj = (id) => { const d = P.data.get(id); const l = d?.project ? sh.views?.list?.(d) : sh.views?.known?.(id); return l?.length ? l : [{ id: null, n: 1 }]; };
  function syncTabOrder() {
    const want = new Map(P.open.map((o) => [o.id, viewsOfPrj(o.id).map((v) => v.id)]));
    const valid = new Set(P.tabOrder.filter((x) => want.get(x.prj)?.includes(x.view)).map((x) => tabKeyOf(x.prj, x.view)));
    const out = [];
    const placed = new Set();
    const put = (prj, view) => { const k = tabKeyOf(prj, view); if (!placed.has(k)) { placed.add(k); out.push({ prj, view }); } };
    for (const x of P.tabOrder) {
      const ids = want.get(x.prj);
      if (!ids) continue;
      if (ids.includes(x.view)) { put(x.prj, x.view); continue; }
      for (const v of ids) if (!valid.has(tabKeyOf(x.prj, v))) put(x.prj, v);
    }
    for (const o of P.open) {
      for (const v of want.get(o.id)) {
        const k = tabKeyOf(o.id, v);
        if (placed.has(k)) continue;
        let at = -1;
        out.forEach((x, i) => { if (x.prj === o.id) at = i; });
        placed.add(k);
        if (at < 0) out.push({ prj: o.id, view: v }); else out.splice(at + 1, 0, { prj: o.id, view: v });
      }
    }
    P.tabOrder = out;
    return out;
  }

  function projectTabs(tab) {
    sh.syncTabButton?.();
    const labels = RO ? tabLabels(P.open) : null;
    const names = new Map(P.open.map((o) => [o.id, labels?.get(o.id) ?? o.name]));
    const texts = new Map();
    for (const o of P.open) {
      const list = viewsOfPrj(o.id);
      const l = viewLabels(list, names.get(o.id), (name, n) => t('{name} [{n}]', { name, n }));
      texts.set(o.id, new Map(list.map((v, i) => [v.id, l[i]])));
    }
    syncPrepareViews();
    const front = prepFront();
    return syncTabOrder().map(({ prj, view }) => {
      const d = P.data.get(prj);
      const active = (front ? prj === front : isActive(prj)) && (!view || (d?.project ? sh.views?.current(d) === view : (sh.views?.chosen?.(prj) ?? view) === view));
      const label = texts.get(prj)?.get(view) ?? names.get(prj);
      const name = names.get(prj);
      const suffix = label !== name && label.startsWith(name) ? label.slice(name.length) : '';
      return tab({ key: `prj:${tabKeyOf(prj, view)}`, icon: tabIconOf(prj, view), title: label, active, onClick: () => activateView(prj, view), onClose: (x) => openCloseMenu(prj, view, x),
        closeWith: (action) => (action === 'project' ? closeProject(prj) : closeView(prj, view)), removable: canRemoveView(prj, view),
        drag: { group: 'prj', id: tabKeyOf(prj, view) }, onMenu: (e) => openTabMenu(e, prj, view), suffix, tooltip: () => tooltipOf(prj, view, label, tabIconOf(prj, view)) });
    });
  }

  function tabIconOf(prj, view) {
    const d = P.data.get(prj) ?? { id: prj };
    const kind = view ? sh.views?.upperPanelOf?.(d, view) : null;
    return extViewOf(ctx, kind)?.icon ?? viewTabIcon(kind);
  }
  const TAB_TEXTS = { params: N_('Parameter'), coms: N_('Kommunikationsobjekte'), channels: N_('Kanäle'), memory: N_('Speicher') };
  function paneTip(d, p) {
    const kind = PANELS.find((x) => x.value === p?.panel) ?? extViewOf(ctx, p?.panel);
    if (!kind) return null;
    const out = { kind: t(kind.text), selection: null, tab: null, page: null };
    const free = p.panel === 'catalog' || p.panel === 'advanced' || !!extViewOf(ctx, p.panel);
    if (!d?.project) {
      const sel = p.sel && typeof p.sel === 'object' ? p.sel : null;
      if (sel && sel.kind !== 'root' && !free && p.panel !== 'products') out.selection = Object.entries(sel).find(([k, v]) => k !== 'kind' && (typeof v === 'string' || typeof v === 'number'))?.[1] ?? null;
      if (out.selection !== null) out.selection = String(out.selection);
      return out;
    }
    if (p.panel === 'products' || (!free && (!p.sel || p.sel.kind === 'root')) || (p.sel && !sh.selValid(d, p.sel))) return out;
    try {
      const x = p.x ?? Object.assign(Object.create(d), { panel: p.panel, sel: p.sel, pcatSel: p.pcatSel });
      const cr = sh.pathCrumbs?.(x) ?? [];
      if (!free && isDevSel(p.sel)) {
        const dv = d.project.devices.find((v) => v.id === p.sel.dev);
        out.selection = dv ? deviceLabel(dv) : p.sel.dev;
        out.tab = TAB_TEXTS[p.devTab] ? t(TAB_TEXTS[p.devTab]) : null;
        if (p.sel.kind === 'page' && cr.length) out.page = cr[cr.length - 1].label;
      } else if (!free || cr.length > 1) out.selection = cr[cr.length - 1]?.label ?? null;
    } catch { }
    return out;
  }
  function tooltipOf(prj, view, title, icon) {
    const d = P.data.get(prj) ?? { id: prj };
    const info = view ? sh.views?.describe?.(d, view) : null;
    if (!info) return { title, icon: `mdi-${icon}` };
    return viewTooltipContent({ title, icon: `mdi-${icon}`, upper: paneTip(d, info.upper), lower: info.lower ? paneTip(d, info.lower) : null, dir: info.dir }, t);
  }

  function syncTabIcons(prj) {
    const host = document.getElementById('shell-tabs');
    if (!host || !P.open.some((o) => o.id === prj)) return;
    for (const b of host.querySelectorAll('.shell-tab[data-drag-group="prj"]')) {
      const [id, view] = b.dataset.dragId.split('|');
      if (id !== prj) continue;
      setShellTabState(b, { icon: tabIconOf(prj, view || null) });
    }
  }

  function activateView(prj, view) {
    const d = P.data.get(prj);
    if (view && !d?.project) sh.views?.want?.(prj, view);
    if (view && d?.project && sh.views && (sh.views.current(d) !== view || sh.views.isStale(d))) sh.views.select(d, view);
    if (routeId(location.hash) !== prj) location.hash = d?.lastHash ?? `#/prj/${prj}`;
  }
  const canRemoveView = (prj, view) => !!view && (sh.views?.known?.(prj) ?? []).length >= 2;
  function closeView(prj, view) {
    const d = P.data.get(prj);
    if (!canRemoveView(prj, view)) return false;
    if (!d?.project) {
      const views = sh.views.dropUnloaded(prj, view);
      if (views && !RO) putViews(prj, views);
      ctx.renderTabs();
      return true;
    }
    sh.views.remove(d, view);
    ctx.renderTabs();
    return true;
  }
  const putViews = (prj, views) => Promise.resolve(api.projects.view?.put?.(prj, { views })).catch(() => { });
  function duplicateView(prj, view) {
    const d = P.data.get(prj);
    if (!view || !d?.project || !sh.views?.duplicate(d, view)) return;
    if (routeId(location.hash) !== prj) location.hash = d.lastHash ?? `#/prj/${prj}`;
    ctx.renderTabs();
  }
  let tabMenu = null;
  const lastViewTip = () => t('Die einzige Ansicht eines Projekts kann nicht entfernt werden');
  function openCloseMenu(prj, view, anchor0) {
    tabMenu ??= createContextMenu();
    const r = anchor0?.getBoundingClientRect?.();
    activateView(prj, view);
    const id = tabKeyOf(prj, view);
    const anchor = anchor0?.isConnected ? anchor0 : ([...document.querySelectorAll('.shell-tab[data-drag-group="prj"]')].find((b) => b.dataset.dragId === id)?.querySelector('.shell-tab-close') ?? null);
    const can = canRemoveView(prj, view);
    const items = [
      { action: 'close', icon: 'tab-remove', label: t('Ansicht entfernen'), disabled: !can, title: can ? '' : lastViewTip() },
      { action: 'close-project', icon: 'close-box-multiple-outline', label: t('Projekt schließen') },
    ];
    tabMenu.open(items, Math.round(r?.left ?? 0), Math.round(r?.bottom ?? 0), (action) => {
      if (action === 'close') closeView(prj, view);
      else if (action === 'close-project') closeProject(prj);
    }, { target: (anchor ?? anchor0)?.closest?.('.shell-tab') ?? null });
  }
  function openTabMenu(e, prj, view) {
    tabMenu ??= createContextMenu();
    const d = P.data.get(prj);
    const loaded = !!view && !!d?.project && !!sh.views;
    const full = loaded && !sh.views.canAdd(d);
    const can = canRemoveView(prj, view);
    const items = [
      { action: 'duplicate', icon: 'content-duplicate', label: t('Ansicht duplizieren'), disabled: !loaded || full, title: full ? t('Höchstens {n} Ansichten je Projekt', { n: VIEWS_MAX }) : '' },
      { action: 'close', icon: 'tab-remove', label: t('Ansicht entfernen'), disabled: !can, title: can ? '' : lastViewTip() },
      { action: 'close-project', icon: 'close-box-multiple-outline', label: t('Projekt schließen') },
    ];
    tabMenu.open(items, e.clientX, e.clientY, (action) => {
      if (action === 'duplicate') duplicateView(prj, view);
      else if (action === 'close') closeView(prj, view);
      else if (action === 'close-project') closeProject(prj);
    }, { target: e.currentTarget ?? null });
  }

  function moveProjectTab(fromId, toId, before) {
    if (fromId === toId) return;
    const order = syncTabOrder();
    const i = order.findIndex((x) => tabKeyOf(x.prj, x.view) === fromId);
    if (i < 0) return;
    const [item] = order.splice(i, 1);
    const j = order.findIndex((x) => tabKeyOf(x.prj, x.view) === toId);
    order.splice(j < 0 ? order.length : j + (before ? 0 : 1), 0, item);
    P.tabOrder = order;
    const first = [...new Set(order.map((x) => x.prj))];
    P.open.sort((a, b) => first.indexOf(a.id) - first.indexOf(b.id));
    const d = P.data.get(item.prj);
    if (d?.project && item.view) sh.views?.reorder?.(d, order.filter((x) => x.prj === item.prj).map((x) => x.view));
    saveOpen();
    ctx.renderTabs();
  }

  const flushProject = async (prj) => (await ctx.flushSaves?.((st) => st.prj === prj)) !== false;
  const flushFailedText = () => t('Abgebrochen: Offene Änderungen an Geräten konnten nicht gespeichert werden – es wurde nichts erstellt.');

  const forgetHistory = (prj, dev = null) => {
    if (dev) ctx.deviceUndo?.forgetDevice(`prj:${prj}/dev:${dev}`);
    else ctx.deviceUndo?.forgetProject(prj);
  };
  const RUN_ACTIVE = N_('Eine Online-Funktion läuft gerade');
  async function settleSaves(prj, dev = null, only = null) {
    for (const tb of ctx.tabs.filter((x) => x.prj === prj && (!dev || x.dev === dev) && (!only || x === only))) {
      for (let i = 0; i < 5; i++) {
        const before = tb.state.saveTimer;
        if (!before && !tb.state.saveRun) break;
        if ((await ctx.saveState(tb.state)) === false) break;
        if (!tb.state.saveTimer || tb.state.saveTimer === before) break;
      }
    }
  }
  async function dropDeviceTabs(prj, dev = null, { forget = true, save = true } = {}) {
    if (ctx.onlineRunning?.(prj, dev)) throw new Error(t(RUN_ACTIVE));
    if (forget) forgetHistory(prj, dev);
    const hit = ctx.tabs.filter((x) => x.prj === prj && (!dev || x.dev === dev));
    for (const tb of hit) {
      if (save) await settleSaves(prj, dev, tb);
      clearTimeout(tb.state.saveTimer);
      tb.state.saveTimer = null;
      tb.state.saveBlocked = true;
      ctx.tabs.splice(ctx.tabs.indexOf(tb), 1);
    }
  }

  const closing = new Set();
  function forgetOpen(id) {
    endPrepare(id);
    for (const pane of [P.win?.upper, P.win?.lower]) pane?.dropExt?.(id);
    ctx.diagnostics?.projectClosed?.(id);
    P.open = P.open.filter((o) => o.id !== id);
    P.data.delete(id);
    saveOpen();
    forgetNav(id);
  }
  async function closeProject(id) {
    if (ctx.onlineRunning?.(id)) { setStatus(t(RUN_ACTIVE), 'hint'); return false; }
    const wasActive = isActive(id) || routeId(location.hash) === id;
    sh.views?.closing?.(P.data.get(id));
    closing.add(id);
    try {
      if (RO) {
        await dropDeviceTabs(id);
        try { await api.projects.remove(id); } catch { }
        sh.views?.forget?.(id);
      } else {
        await settleSaves(id);
        try { await sh.flushView?.(id); } catch { }
        setStatus(t('Projekt „{name}“ wird geschlossen …', { name: P.open.find((o) => o.id === id)?.name ?? id }));
        try { await api.projects.close(id); } catch (e) {
          if (e?.status === 409 && e?.data?.code === 'onlineBusy') { setStatus(t(RUN_ACTIVE), 'hint'); return false; }
          if (e?.status !== 404) { setStatus(e.message, e); return false; }
        }
        editSession?.forget(id);
        await dropDeviceTabs(id, null, { save: false });
        sh.views?.closed?.(id);
      }
      forgetOpen(id);
    } finally { setTimeout(() => closing.delete(id), 0); }
    if (wasActive) location.hash = RO ? roHome() : '#/prj'; else ctx.renderTabs();
  }
  async function onProjectClosed(data, { upgrade = false } = {}) {
    const id = data?.prj;
    if (RO || typeof id !== 'string' || closing.has(id)) return null;
    const open = P.open.find((o) => o.id === id);
    const row = P.projects?.find((x) => x.id === id);
    if (row && !upgrade && (row.encrypted || P.enc.get(id))) row.locked = true;
    if (!open) {
      if (row && ctx.view === 'projects') await showHome();
      return null;
    }
    const name = open.name;
    const wasShown = isActive(id) || routeId(location.hash) === id;
    sh.views?.closing?.(P.data.get(id));
    closing.add(id);
    try {
      try { await dropDeviceTabs(id); } catch {
        for (const tb of ctx.tabs.filter((x) => x.prj === id)) { clearTimeout(tb.state.saveTimer); tb.state.saveTimer = null; tb.state.saveBlocked = true; ctx.tabs.splice(ctx.tabs.indexOf(tb), 1); }
      }
      editSession?.forget(id);
      forgetOpen(id);
      sh.views?.closed?.(id);
    } finally { setTimeout(() => closing.delete(id), 0); }
    if (wasShown) location.hash = '#/prj'; else ctx.renderTabs();
    setStatus(upgrade ? t('Das Schema des Projekts „{name}“ wird angehoben – das Projekt wurde geschlossen.', { name }) : t('Das Projekt „{name}“ wurde in einem anderen Fenster geschlossen.', { name }), 'hint');
    if (!wasShown && ctx.view === 'projects') await showHome();
    return undefined;
  }

  async function onProjectUpgrade(data) {
    const id = data?.prj;
    if (RO || typeof id !== 'string') return null;
    const row = P.projects?.find((x) => x.id === id);
    if (data.state === 'start') {
      if (row) row.upgrading = true;
      if (P.open.some((o) => o.id === id)) return onProjectClosed({ prj: id }, { upgrade: true });
    } else if (data.state === 'end') {
      if (row) row.upgrading = false;
    } else return null;
    if (ctx.view === 'projects') { if (data.state === 'end') await showHome(); else P.home?.update({ projects: P.projects, selected: P.homeSel, open: openIds() }); }
    return undefined;
  }

  const lockRuns = new Map();
  function onProjectLocked(id) {
    if (RO || closing.has(id)) return null;
    if (lockRuns.has(id)) return lockRuns.get(id);
    if (!P.open.some((o) => o.id === id) || !P.data.has(id)) return null;
    const run = (async () => {
      ctx.deviceUndo?.forgetProject(id);
      ctx.diagnostics?.projectClosed?.(id);
      P.data.delete(id);
      forgetNav(id);
      P.enc.set(id, true);
      const row = P.projects.find((x) => x.id === id);
      if (row) row.locked = true;
      const hash = location.hash;
      if (routeId(hash) === id) {
        await routeProjects(hash);
        if (!P.open.some((o) => o.id === id)) {
          await dropDeviceTabs(id);
          setStatus(t('Das Projekt ist verschlüsselt und gesperrt – zum Öffnen ist das Projektpasswort nötig.'));
        }
      }
      if (row && P.open.some((o) => o.id === id) && P.data.has(id)) row.locked = false;
      if (ctx.view === 'projects') await showHome(); else { ctx.renderTabs(); ctx.renderProps(); }
    })().finally(() => { if (lockRuns.get(id) === run) lockRuns.delete(id); });
    lockRuns.set(id, run);
    return run;
  }
  function onProjectIdleLock(data) {
    const id = data?.prj;
    if (RO || typeof id !== 'string' || !P.open.some((o) => o.id === id)) return null;
    setStatus(t('Das Projekt wurde nach {minutes} Minuten ohne Bedienung gesperrt.', { minutes: data.minutes }), 'hint');
    return onProjectLocked(id);
  }
  const SYNC_MIN_MS = 3000;
  let syncAt = 0;
  let syncRun = null;
  function syncLocks(force = false) {
    if (RO || syncRun) return syncRun;
    const ids = P.open.map((o) => o.id).filter((id) => P.enc.get(id) !== false && P.data.has(id));
    if (!ids.length || (!force && Date.now() - syncAt < SYNC_MIN_MS)) return null;
    syncAt = Date.now();
    syncRun = (async () => {
      let list;
      try { list = await api.projects.list(); } catch { return; }
      P.projects = list;
      noteCoverTags(list);
      for (const id of ids) if (list.find((x) => x.id === id)?.locked) await onProjectLocked(id);
    })().finally(() => { syncRun = null; });
    return syncRun;
  }
  let descShown = descriptionInNameOn();
  function applyDescriptionChange() {
    const now = descriptionInNameOn();
    if (now === descShown) return;
    descShown = now;
    for (const d of P.data.values()) if (d.project) sh.syncDeviceTabs(d);
    ctx.renderTabs?.();
    const d = P.active ? P.data.get(P.active) : null;
    if (d?.project) sh.renderWindow(d);
  }
  ctx.onDescriptionInNameChanged = applyDescriptionChange;
  async function syncDescriptionInName() {
    const src = settingsSource();
    if (src.kind !== 'server' || !api.settings?.get) return;
    const sent = src.saves?.();
    let next;
    try { next = await api.settings.get(); } catch { return; }
    if (src.saves?.() !== sent) return;
    const mine = { ...src.get() };
    if (next?.descriptionInName === true) mine.descriptionInName = true; else delete mine.descriptionInName;
    src.replace(mine);
    applyDescriptionChange();
  }
  const returned = () => { syncLocks(); noteBoot(); syncDescriptionInName(); };
  if (!RO) {
    api.onLocked?.((id) => { onProjectLocked(id); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') returned(); });
    globalThis.addEventListener?.('focus', returned);
    let wasOffline = false;
    api.busy?.subscribe?.((n, label, k) => { const was = wasOffline; wasOffline = !!k.offline; if (was && !k.offline) { syncLocks(true); noteBoot(true); } });
  }

  const preps = new Map();
  const holds = new Map();
  const prepFront = () => { const id = routeId(location.hash); return id && (preps.get(id)?.view || holds.has(id)) ? id : null; };
  function releaseHold(id, render = true) {
    const view = holds.get(id);
    if (!view) return;
    holds.delete(id);
    view.destroy();
    if (render) syncPrepareViews();
  }
  function releasePrepare(id = null) {
    const ids = id ? [id] : [...holds.keys()];
    for (const x of ids) releaseHold(x, false);
    syncPrepareViews();
  }
  let panelFor = null;
  function syncPrepareViews() {
    const front = routeId(location.hash);
    for (const [id, p] of preps) p.view?.setShown(id === front);
    for (const [id, v] of holds) v.setShown(id === front);
    const now = prepFront();
    if (now !== panelFor) { panelFor = now; ctx.renderProps?.(); }
  }
  function keyGuard(e) {
    if (!prepFront()) return;
    const tg = e.target;
    if (tg === document.body || tg === document.documentElement || !tg?.closest || tg.closest('.shell-main, #props, #props-rail')) e.stopImmediatePropagation();
  }
  function runPrepare(id) {
    const had = preps.get(id);
    if (had) return had;
    const p = { run: null, view: null, ctl: new AbortController() };
    preps.set(id, p);
    if (!P.projects?.some((x) => x.id === id) && typeof api.projects?.list === 'function') {
      Promise.resolve().then(() => api.projects.list()).then((l) => { if (Array.isArray(l)) { P.projects = l; if (prepFront() === id) ctx.renderProps?.(); } }, () => {});
    }
    p.run = prepareProject({
      api, prj: id, host: document.querySelector('.shell-main'), onError: (m) => setStatus(m, true), signal: p.ctl.signal, keepView: true,
      visible: () => routeId(location.hash) === id,
      onView: (view) => {
        p.view = view;
        if (!P.open.some((o) => o.id === id)) { P.open.push({ id, name: P.projects?.find((x) => x.id === id)?.name ?? id }); saveOpen(); }
        syncPrepareViews();
        ctx.renderTabs();
      },
    }).finally(() => {
      if (preps.get(id) === p) preps.delete(id);
      if (p.view && !p.ctl.signal.aborted) { if (holds.get(id) !== p.view) holds.get(id)?.destroy(); holds.set(id, p.view); } else p.view?.destroy();
      syncPrepareViews();
    });
    return p;
  }
  function endPrepare(id) {
    releaseHold(id, false);
    const p = preps.get(id);
    if (!p) { syncPrepareViews(); return; }
    preps.delete(id);
    p.ctl.abort();
    syncPrepareViews();
  }
  function onProjectPrepare(data) {
    const id = data?.prj;
    if (RO || typeof id !== 'string' || typeof api.projects?.prepare !== 'function' || preps.has(id) || !P.open.some((o) => o.id === id)) return null;
    if (data.from && data.from === api.identity?.pageId) return null;
    const d0 = P.data.get(id)?.project ? P.data.get(id) : null;
    const p = runPrepare(id);
    return p.run.then(async (result) => {
      const d = P.data.get(id);
      if (p.ctl.signal.aborted || !d0 || d !== d0) return;
      if (!result?.colors || result.colors.fixed > 0) {
        try { await dropDeviceTabs(id, null, { forget: false }); } catch { }
        try { await sh.reloadProject?.(id); } catch { }
        return;
      }
      try { await refresh(d); } catch { return; }
      if (isActive(id) && ctx.view === 'project') sh.renderWindow?.(d);
      ctx.renderTabs();
    }).finally(() => { if (!p.joined) releaseHold(id); });
  }
  if (!RO) {
    globalThis.addEventListener?.('hashchange', () => { syncPrepareViews(); if (preps.size) ctx.renderTabs(); });
    globalThis.addEventListener?.('keydown', keyGuard, true);
  }

  function refresh(x) {
    const d = rootOf(x);
    const req = (d.refreshReq = (d.refreshReq ?? 0) + 1);
    const run = Promise.all([api.projects.get(d.id), api.projects.catalog.list(d.id)]).then(([project, catalog]) => {
      if (req !== d.refreshReq) return d.refreshing;
      d.project = project;
      d.catalog = catalog;
      const o = P.open.find((x) => x.id === d.id);
      if (o && o.name !== project.name) { o.name = project.name; saveOpen(); }
      return undefined;
    }, (e) => {
      if (req !== d.refreshReq) return d.refreshing;
      throw e;
    });
    d.refreshing = run;
    d.refreshPending = (d.refreshPending ?? 0) + 1;
    const done = () => { d.refreshPending = Math.max(0, (d.refreshPending ?? 1) - 1); };
    run.then(done, done);
    return run;
  }

  async function ensureProject(id) {
    if (editSession && !editSession.known(id) && !P.projects?.find((x) => x.id === id)?.archived && (await editSession.open(id)) === 'cancel') throw Object.assign(new Error('edit-session cancelled'), { editCancelled: true });
    await SF.ensure();
    let d = P.data.get(id);
    if (!d) {
      d = { id, project: null, catalog: [], sel: { kind: 'root' }, panel: 'buildings',
        expanded: new Set(['line:1.0', 'line:1.1']), tableSel: null, entrySel: null, spaceSel: null, funcSel: null, tradeSel: null, lastHash: null, fresh: true,
        lowerOpen: false, lowerDir: 'h', focus: 'upper', lowerHeight: 0, lowerWidth: 0, treeUpperW: 0, treeLowerW: 0 };
      d.lower = Object.assign(Object.create(d), paneFields(), { isLower: true }, RO && { panel: 'buildings' });
      P.data.set(id, d);
    }
    const again = !!d.loaded && !!d.project;
    const viewReq = d.fresh && !RO && api.projects.view ? Promise.resolve(api.projects.view.get(id)).catch(() => null) : undefined;
    if (!again && !RO && d.fresh && !holds.has(id) && typeof api.projects?.prepare === 'function') {
      const p = runPrepare(id);
      p.joined = true;
      await p.run;
      if (p.ctl.signal.aborted) { releaseHold(id); throw Object.assign(new Error('project closed while preparing'), { prepareClosed: true }); }
    }
    try {
      if (!again) await refresh(d);
      if (d.fresh) {
        d.fresh = false;
        for (const b of d.project.buildings?.spaces ?? []) { d.expanded.add(`space:${b.id}`); d.lower.expanded.add(`space:${b.id}`); }
        restorePanes(d, await viewReq);
        sh.views?.opened?.(d);
      }
      if (!P.open.some((o) => o.id === id)) { P.open.push({ id, name: d.project.name }); saveOpen(); ctx.renderTabs?.(); }
      if (!again && ctx.projectUndo && !d.project.archived && (!editSession || editSession.isHolder(id))) ctx.projectUndo.load(id);
      return d;
    } catch (e) { releaseHold(id); throw e; }
  }

  return { onProjectIdleLock, onProjectClosed, onProjectUpgrade, onProjectPrepare, prepFront, preparing: () => preps.size > 0, releasePrepare, editSession, editReadOnly, frozen, refuseBusyDevices, refuseBusyGroup, deviceBusy, deviceFrozen, refuseBusy, syncDeviceBusy, syncLockBar, takeOverEdit, openIds, saveOpen, restoreProjectTabs, isActive, projectTabs, syncTabIcons, moveProjectTab, flushProject, flushFailedText, forgetHistory, dropDeviceTabs, closeProject, refresh, ensureProject };
}
