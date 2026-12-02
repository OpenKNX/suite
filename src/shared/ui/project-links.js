import { fetchState, snapshot, sourceOf, valuesDirty, settleValues } from '../device/state.js';
import { restoreValues } from '../core/logic.js';
import { deviceLabel } from '../core/device-label.js';
import { COM_DRAG_TYPE, gaDragIds } from './topology-tree.js';
import { createLinkGuard } from './link-guard.js';
import { openLinkDialog, linkMessage, linkAsking } from './link-dialog.js';
import { gaLabel as gaLabelOf } from '../core/link-rules.js';
import { findPageOfRef } from '../core/model.js';
import { comKey, gaStyleOf, dptText, gaNumber } from '../core/group-addresses.js';
import { channelRef } from '../core/function-channels.js';
import { t, tn } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { comRef } from '../core/com-settings.js';
import { hostsCatalog, rootOf } from './project-kit.js';
import { setPanelTab } from './panel-tab.js';

const UNDO_LINK = N_('KO {num} „{name}“ mit {ga} verknüpft');
const UNDO_LINK_NONAME = N_('KO {num} mit {ga} verknüpft');
const UNDO_LINK_MANY_COS = N_('{n} KOs mit {ga} verknüpft');
const UNDO_LINK_MANY_GAS = N_('KO {num} mit {n} Gruppenadressen verknüpft');
const UNDO_SEND = N_('Sendende Gruppenadresse geändert');
const UNDO_MOVE = N_('Verknüpfung von KO {num} nach {ga} verschoben');
const UNDO_MOVE_MANY = N_('Verknüpfungen von {n} KOs nach {ga} verschoben');
const UNDO_UNLINK = N_('KO {num} „{name}“ von {ga} getrennt');
const UNDO_UNLINK_NONAME = N_('KO {num} von {ga} getrennt');
const UNDO_UNLINK_ALL = N_('Verknüpfungen von KO {num} getrennt');
const UNDO_UNLINK_MANY = N_('Verknüpfungen von {n} KOs getrennt');
const UNDO_VALUES_PENDING = N_('Das Gerät hat noch ungespeicherte Änderungen – die Werte des Servers wurden nicht übernommen. Bitte die Ansicht neu laden.');

export function createProjectLinks(sh) {
  const { ctx, api, linkDrag, P, RO, setStatus, statusMark, tabKey } = sh;
  const { appSecureOf, deviceRow, entryOf, F, G, koEntriesOf, koRef } = sh;
  const { forgetDevicePart } = sh;
  const { dropDeviceTabs, isActive, refresh } = sh;
  const { devShown, koOf, nav, savePanes } = sh;
  const { renderPane, renderWindow } = sh;
  const { reloadProject } = sh;
  const { deviceAreas, deviceState, lowerDevOf, renderLowerDevice, withState } = sh;
  const { dropAssocRows, loadAssocs, loadDpts, resetGaLengths } = sh;
  const comDptItems = (...a) => sh.comDptItems(...a);
  const koLine = (...a) => sh.koLine(...a);
  const reopenAfterApplication = (...a) => sh.reopenAfterApplication(...a);
  const saveComSettings = (...a) => sh.saveComSettings(...a);
  const syncDeviceTabs = (...a) => sh.syncDeviceTabs(...a);

  function projectChannelFunctions(channelId) {
    const st = ctx.S;
    const d = st?.prj ? P.data.get(st.prj) : null;
    if (!d?.project || !st.model) return [];
    return F.channelFunctionNames(d, st.dev, channelRef(st.model, channelId));
  }

  function projectLinks(area = null) {
    const st = ctx.S;
    const d = st?.prj ? P.data.get(st.prj) : null;
    const dv = d?.project?.devices.find((x) => x.id === st.dev);
    if (!dv) return null;
    return {
      prj: d.id, dev: dv.id, links: dv.links ?? {}, gaStyle: gaStyleOf(d.project.groupAddresses), readonly: RO || sh.editReadOnly(d.id) || !!sh.deviceBusy(d.id, dv.id),
      secure: { parked: dv.address == null, device: !!deviceRow(d, dv).secureCommissioning }, gaSecure: (id) => G.secureOf(d, id),
      coms: dv.coms ?? {},
      gaText: (id) => { const f = G.find(d, id); return f?.level === 'ga' ? f.text : null; },
      gaName: (id) => G.find(d, id)?.node.name ?? '',
      drag: linkDrag,
      dragRef: (o) => koRef(dv, comRef(dv.appId, o.id)),
      dptText: (dpt, opts) => { if (!d.dpts) loadDpts(d, area ? (area === 'split' ? P.lowerState : P.upperState) : null); return dptText(d.dpts, dpt, opts); },
      dptItems: (o) => {
        if (!d.dpts) loadDpts(d);
        const base = st.model.coms[o.id];
        return comDptItems(d, base, base.dpt ?? '', o.own?.dpt ? o.dpt : undefined);
      },
      setDpt: (o, dpt) => {
        const base = st.model.coms[o.id];
        const ref = comRef(dv.appId, o.id);
        return ref ? saveComSettings(d, dv, ref, { dpt: dpt === '' || dpt === (base.dpt ?? '') ? null : dpt }) : false;
      },
      link: (o) => linkCom(d, dv.id, { ...o, remember: true, onDone: () => showLinkedCom(d, dv.id, (o.coms?.[0] ?? o).com, area) }),
      unlink: (o) => unlinkCom(d, dv.id, o),
      unlinkAll: (coms) => unlinkAll(d, dv.id, coms),
      dropCom: (dt, target) => copyFromDrag(d, dt, dv.id, target, () => showLinkedCom(d, dv.id, target.com, area)),
      koClip: () => koClipReason(d),
      copyKo: (c) => copyKo(d, dv.id, c),
      pasteKo: (c) => pasteKo(d, dv.id, c, () => showLinkedCom(d, dv.id, c.com, area)),
      sendGa: (c, ga) => linkCom(d, dv.id, { com: c.com, number: c.number, ga, send: true }),
      unlinkGa: (c, ga) => unlinkCom(d, dv.id, { com: c.com, number: c.number, ga, name: c.name }),
      copyGa: (c, ga) => copyKoGa(d, dv.id, c, ga),
      openGa: (ga, opt = {}) => {
        const own = paneOf(d, dv.id, area);
        sh.noteLeave(own);
        if (!opt.split) { clearSearchOf(own); nav(own, { kind: 'ga', ga }); return; }
        if (own !== d) { clearSearchOf(d); nav(d, { kind: 'ga', ga }); return; }
        if (d.lowerOpen) { clearSearchOf(d.lower); nav(d.lower, { kind: 'ga', ga }); return; }
        const lo = d.lower;
        clearSearchOf(lo);
        const prev = lo.panel;
        sh.applySel(lo, { kind: 'ga', ga });
        if (prev !== 'groups' && !hostsCatalog(prev)) lo.prevPanel = prev;
        d.focus = 'lower';
        sh.setLower(d, 'groups');
      },
      openLinkDialog: (coms) => linkDialog(d, dv, coms),
    };
  }

  const undoWrap = (d, devId, info, fn) => (ctx.deviceUndo ? ctx.deviceUndo.wrap(d.id, devId, info, fn) : fn({ gas() {}, created() {} }));
  const undoLabel = (key, params) => ({ key, ...(params && { params }) });
  const comNr = (c) => c.number ?? c.com;
  function assocJump(x, ga, devId, com) {
    if (!ga) return null;
    const s = x?.sel;
    const fga = x?.panel === 'buildings' && s?.kind === 'fga' && s.ga === ga;
    return { view: fga ? 'buildings' : 'groups', select: fga ? { kind: 'fga', func: s.func, ga } : { kind: 'ga', ga }, pane: x?.isLower ? 'lower' : 'upper',
      focus: { kind: 'row', attr: 'assoc', id: `${devId}:${com}` } };
  }
  const comName = (c) => c.name || c.label || '';
  function linkLabel(coms, ids, ga, send) {
    if (send) return undoLabel(UNDO_SEND);
    if (coms.length > 1) return undoLabel(UNDO_LINK_MANY_COS, { n: coms.length, ga });
    if (ids.length > 1) return undoLabel(UNDO_LINK_MANY_GAS, { num: comNr(coms[0]), n: ids.length });
    return comName(coms[0]) ? undoLabel(UNDO_LINK, { num: comNr(coms[0]), name: comName(coms[0]), ga }) : undoLabel(UNDO_LINK_NONAME, { num: comNr(coms[0]), ga });
  }
  function jumpServer(st, jump) {
    const d = P.data.get(st?.prj);
    if (!d?.project || !st.model || !d.project.devices.some((x) => x.id === st.dev)) return false;
    const area = ctx.activeArea?.() === 'split' && (ctx.deviceAreas ?? deviceAreas)(st).split ? 'split' : 'main';
    const V = area === 'split' ? st.split : st;
    if (!V) return false;
    if (jump.kind === 'com') {
      const o = Object.values(st.model.coms ?? {}).find((c) => (jump.ref ? c.id === `${st.appId}_${jump.ref}` : comKey(st.appId, c.oid) === jump.com));
      V.tab = 'coms';
      if (o) { V.highlightCo = o.id; V.comSel = [o.id]; V.areaFocus = { kind: 'com', id: o.id }; } else { V.highlightCo = null; V.comSel = []; V.areaFocus = null; }
    } else if (jump.kind === 'params') {
      const first = (jump.ref && findPageOfRef(st.model, st.values, jump.ref)?.id) || (st.pages ?? ctx.buildPages?.(st.model.dynamic) ?? [])[0]?.id;
      V.tab = 'params'; delete V.hiddenTab;
      if (first) V.selected.params = first;
      V.highlightCo = null; V.comSel = []; V.areaFocus = null;
    } else if (jump.kind === 'tunnel') {
      V.highlightCo = null; V.comSel = []; V.areaFocus = null; st.focus = null;
      nav(d, { kind: 'dev', dev: st.dev, tunnel: jump.tunnel });
    } else {
      V.highlightCo = null; V.comSel = []; V.areaFocus = null;
    }
    st.panelFocus = false;
    ctx.setActiveArea?.(area);
    if (jump.kind === 'com' || jump.kind === 'params') ctx.notePanelTab?.(st, area);
    if (jump.kind === 'com' || jump.kind === 'params') ctx.syncDeviceHash?.(st, area);
    redrawDevice(d);
    ctx.syncFocus?.();
    if (ctx.P && (jump.kind === 'device' || jump.kind === 'tunnel') && jump.tab) ctx.P.prjTab = jump.tab === 'details' ? 'info' : jump.tab;
    ctx.renderProps();
    return true;
  }
  async function afterServerUndo(prj, dev, res, keys) {
    const d = P.data.get(prj);
    if (!d?.project) return;
    if (res?.unknown) { await reloadProject(prj); return !!P.data.get(prj)?.project; }
    if (keys?.app) {
      const showing = ctx.view === 'device' && ctx.S?.prj === d.id && ctx.S.dev === dev;
      await dropDeviceTabs(d.id, dev, { forget: false });
      try { await refresh(d); } catch { }
      forgetDevicePart(d.id, dev);
      resetGaLengths(d);
      loadAssocs(d);
      if (d.lowerOpen) loadAssocs(d.lower);
      await reopenAfterApplication(d, dev, showing, '', false);
      return true;
    }
    await afterLinks(d);
    if (keys?.place || keys?.tunnels) syncDeviceTabs(d);
    if (keys?.values) await adoptServerValues(prj, dev);
    const dv = d.project?.devices.find((x) => x.id === dev);
    const tb = ctx.tabs.find((x) => x.key === tabKey(prj, dev));
    if (dv && tb && ctx.view === 'device' && ctx.S === tb.state) document.title = `${ctx.config.name} – ${deviceLabel(dv)}`;
  }

  function adoptLoaded(st, loaded) {
    if (!st?.prj || !loaded || typeof loaded !== 'object') return;
    const d = P.data.get(st.prj);
    const dv = d?.project?.devices.find((x) => x.id === st.dev);
    if (!dv?.loaded) return;
    const gone = Object.keys(dv.loaded).filter((k) => !(k in loaded));
    if (!gone.length) return;
    dv.loaded = Object.fromEntries(Object.entries(dv.loaded).filter(([k]) => !gone.includes(k)));
    if (!isActive(d.id)) return;
    renderWindow(d);
    ctx.renderProps();
  }

  const loadedPending = new Map();
  function syncLoadedSoon(prj, ids) {
    const p = loadedPending.get(prj) ?? { ids: new Set(), timer: null };
    for (const id of ids) p.ids.add(id);
    loadedPending.set(prj, p);
    p.timer ??= setTimeout(() => { loadedPending.delete(prj); syncLoaded(prj, p.ids); }, 50);
  }
  async function syncLoaded(prj, ids) {
    const d = P.data.get(prj);
    const proj = d?.project;
    if (!proj || !api.projects?.devices?.list) return;
    let list;
    try { list = await api.projects.devices.list(prj); } catch { return; }
    if (!Array.isArray(list) || P.data.get(prj) !== d || d.project !== proj || (d.refreshPending ?? 0) > 0) return;
    let changed = false;
    for (const sv of list) {
      if (!ids.has(sv?.id)) continue;
      const dv = proj.devices.find((x) => x.id === sv.id);
      if (!dv?.loaded) continue;
      const gone = Object.keys(dv.loaded).filter((k) => !(k in (sv.loaded ?? {})));
      if (!gone.length) continue;
      dv.loaded = Object.fromEntries(Object.entries(dv.loaded).filter(([k]) => !gone.includes(k)));
      changed = true;
    }
    if (!changed || !isActive(d.id)) return;
    renderWindow(d);
    ctx.renderProps();
  }
  api.onHistory?.((prj, info) => { if (prj && Array.isArray(info?.loadedReset) && info.loadedReset.length) syncLoadedSoon(prj, info.loadedReset); });

  async function adoptServerValues(prj, dev) {
    const st = ctx.tabs.find((x) => x.key === tabKey(prj, dev))?.state;
    if (!st?.model) return;
    const pendingValues = () => st.saveRun || (st.saveTimer && valuesDirty(st));
    if (pendingValues()) { setStatus(t(UNDO_VALUES_PENDING), 'hint'); return; }
    const stored = await fetchState(sourceOf(api, st), st.pid, st.appId);
    if (!stored) return;
    if (pendingValues()) { setStatus(t(UNDO_VALUES_PENDING), 'hint'); return; }
    st.values = settleValues(st, stored.values ?? {}, (m) => restoreValues(m, stored.values ?? {}, { base: st.defaults }));
    st.lastSaved = JSON.stringify(snapshot(st));
    st.savedAt = stored.savedAt;
    st.changedAt = stored.changedAt;
    if (ctx.repaintDevice) ctx.repaintDevice(st); else ctx.render?.(true);
    ctx.renderProps();
  }

  async function afterLinks(x) {
    const d = rootOf(x);
    resetGaLengths(d);
    try { await refresh(d); } catch (e) { setStatus(e.message, e); }
    loadAssocs(d);
    if (d.lowerOpen) loadAssocs(d.lower);
    if (!isActive(d.id)) return;
    renderWindow(d);
    redrawDevice(d);
    ctx.renderProps();
  }
  function adoptLinkResult(d, devId, res, gas, keyed = {}) {
    const dv = d.project?.devices.find((x) => x.id === devId);
    if (!dv || !res?.links || typeof res.links !== 'object') return false;
    const add = res.keyedAdd ?? keyed.keyedAdd;
    const drop = res.keyedDrop ?? keyed.keyedDrop;
    if (!Array.isArray(add) || !Array.isArray(drop)) {
      if (appSecureOf(d, dv) || deviceRow(d, dv).secureCommissioning) return false;
      for (const id of gas) {
        const sec = G.secureOf(d, id);
        if (!sec || sec.keyed || sec.security === 'on') return false;
      }
    } else {
      for (const id of add) { const n = G.find(d, id)?.node; if (n) n.keyed = true; }
      for (const id of drop) { const n = G.find(d, id)?.node; if (n) delete n.keyed; }
    }
    dv.links = res.links;
    for (const [id, dpt] of Object.entries(res.dpts ?? {})) {
      const node = G.find(d, id)?.node;
      if (!node) continue;
      if (dpt) node.dpt = dpt; else delete node.dpt;
    }
    if (typeof res.modified === 'string') dv.modified = res.modified;
    const pm = res.projectModified ?? keyed.projectModified;
    if (typeof pm === 'string') d.project.modified = pm;
    if (res.loaded && typeof res.loaded === 'object') dv.loaded = res.loaded;
    else if (dv.loaded?.groups) { const { groups: _g, ...rest } = dv.loaded; dv.loaded = rest; }
    return true;
  }
  async function afterLinkChange(x, devId, res, gas, { reload = false, keyed } = {}) {
    const d = rootOf(x);
    for (let i = 0; i < 5 && (d.refreshPending ?? 0) > 0; i++) { try { await d.refreshing; } catch { } }
    if (!adoptLinkResult(d, devId, res, gas, keyed)) return afterLinks(d);
    resetGaLengths(d);
    if (reload) { loadAssocs(d); if (d.lowerOpen) loadAssocs(d.lower); }
    if (!isActive(d.id)) return undefined;
    renderWindow(d);
    redrawDevice(d);
    ctx.renderProps();
    return undefined;
  }
  const linksOfState = (st) => {
    const dv = st?.prj ? P.data.get(st.prj)?.project?.devices.find((x) => x.id === st.dev) : null;
    return dv?.links ?? null;
  };
  const linkGuard = createLinkGuard(ctx, {
    linksOf: linksOfState,
    koText: (k) => koLine(k),
    gaText: (st, id) => { const f = G.find(P.data.get(st.prj), id); return f ? `${f.level === 'ga' ? f.text : ''} ${f.node?.name ?? ''}`.trim() : id; },
    deviceName: (st) => { const dv = P.data.get(st.prj)?.project?.devices.find((x) => x.id === st.dev); return dv ? deviceLabel(dv) : ''; },
    wrap: (st, info, fn) => undoWrap(P.data.get(st.prj), st.dev, info, fn),
    after: (st) => afterLinks(P.data.get(st.prj)),
  });

  function redrawDevice(d) {
    syncDeviceTabs(d);
    if (!isActive(d.id)) return;
    const up = ctx.view === 'device' && P.upperState?.prj === d.id && P.upperState.model ? P.upperState : null;
    if (up) withState(up, () => ctx.render(true));
    if (P.lowerState && P.lowerState !== up && lowerDevOf(d) === P.lowerState.dev) renderLowerDevice(d);
  }

  function redrawDeviceOf(d, st) {
    if (!isActive(d.id) || !st?.model) return;
    if (st === P.upperState && ctx.view === 'device') withState(st, () => ctx.render(true));
    else if (st === P.lowerState && lowerDevOf(d) === st.dev) renderLowerDevice(d);
  }

  async function linkRequest(d, found, coms, call) {
    const r = await linkAsking(call);
    if (r.ok) return true;
    if (r.cancelled) { setStatus(t('Die Verknüpfung wird nicht durchgeführt.')); return false; }
    const e = r.error;
    if (e.status === 409 && e.data?.code === 'objectSize') {
      const what = coms.map((c) => (c.name ? (c.fn ? `${c.name} (${c.fn})` : c.name) : c.label ?? String(c.number ?? c.com))).join(', ');
      await linkMessage({ kind: 'error', title: t('Validierung fehlgeschlagen'), sub: t('Gruppenadresse „{ga}“ mit „{coms}“ verbunden.', { ga: found.map((g) => gaLabelOf(g.text, g.node.name)).join(', '), coms: what }), text: e.message });
      setStatus(t('Nicht verknüpft: {error}', { error: e.message }));
      return false;
    }
    setStatus(t('Nicht verknüpft: {error}', { error: e.message }), e);
    return false;
  }

  async function linkCom(d, devId, o) {
    if (sh.refuseBusy(d, devId)) return false;
    const coms = o.coms ?? [{ com: o.com, number: o.number, label: o.label, name: o.name, fn: o.fn }];
    const ids = o.gas ?? [o.ga];
    const send = !!o.send;
    const found = ids.map((id) => G.find(d, id));
    if (!coms.length || found.some((f) => f?.level !== 'ga')) { setStatus(t('Nur Gruppenadressen können mit Kommunikationsobjekten verknüpft werden.'), 'hint'); return false; }
    const links = d.project.devices.find((x) => x.id === devId)?.links ?? {};
    const nr = coms[0].number ?? coms[0].com;
    const f = found[0];
    const fresh = coms.some((c) => ids.some((id) => !(links[c.com] ?? []).includes(id)));
    if (!fresh && (!send || (links[coms[0].com] ?? [])[0] === ids[0])) {
      setStatus(send ? t('{ga} ist bereits die sendende Gruppenadresse von Kommunikationsobjekt {nr}.', { ga: f.text, nr })
        : coms.length === 1 && ids.length === 1 ? t('Kommunikationsobjekt {nr} ist bereits mit {ga} verknüpft.', { ga: f.text, nr }) : t('Bereits verknüpft.'));
      return false;
    }
    const body = { ...(coms.length > 1 ? { coms: coms.map((c) => c.com) } : { com: coms[0].com }), ...(ids.length > 1 ? { gas: ids } : { ga: ids[0] }), ...(send && { send: true }) };
    let res = null;
    const call = async (adoptDpt, mixedDpt) => { res = await api.projects.devices.link(d.id, devId, { ...body, ...(adoptDpt && { adoptDpt: true }), ...(mixedDpt && { mixedDpt: true }) }); };
    const done = o.inStep ? await linkRequest(d, found, coms, call)
      : await undoWrap(d, devId, { label: linkLabel(coms, ids, f.text, send), parts: ['links', 'gaDpts'], gas: ids, jump: (o.assoc && assocJump(d, ids[0], devId, coms[0].com)) || comJump(d, devId, ids[0], coms[0].com) }, () => linkRequest(d, found, coms, call));
    if (!done) return false;
    if (o.remember && !send) {
      const num = (x) => (x.main ? gaNumber(x.main, x.middle, x.node) : Number(x.node.address));
      const top = found.reduce((a, b) => (num(b) > num(a) ? b : a));
      rootOf(d).lastLinkGa = top.node.id;
    }
    await afterLinkChange(d, devId, res, ids, { reload: true });
    o.onDone?.();
    if (send) setStatus(t('{ga} ist jetzt die sendende Gruppenadresse von Kommunikationsobjekt {nr}.', { ga: f.text, nr }));
    else if (coms.length > 1) setStatus(t('{n} Kommunikationsobjekte mit {ga} verknüpft.', { n: coms.length, ga: f.text }));
    else if (ids.length > 1) setStatus(t('Kommunikationsobjekt {nr} mit {n} Gruppenadressen verknüpft.', { nr, n: ids.length }));
    else setStatus(t('Kommunikationsobjekt {nr} mit {ga} verknüpft.', { ga: f.text, nr }));
    return true;
  }

  function comJump(d, devId, ga, com) {
    const root = rootOf(d);
    const shown = [root, root.lowerOpen ? root.lower : null].some((p) => p && devShown(p, { dev: devId }));
    return (!sh.hasDeviceTree(root) && !shown && assocJump(root, ga, devId, com)) || { kind: 'com', com };
  }
  function doneAfterDrop(d, devId, com, ga) {
    return () => {
      const root = rootOf(d);
      const shown = [root, root.lowerOpen ? root.lower : null].some((p) => p && devShown(p, { dev: devId }));
      if (!sh.hasDeviceTree(d) && !shown) { nav(d, { kind: 'ga', ga }); return; }
      showLinkedCom(d, devId, com);
    };
  }

  async function moveLinkCom(d, devId, c, from, to, onDone = doneAfterDrop(d, devId, c.com, to)) {
    if (sh.refuseBusy(d, devId)) return false;
    const f = G.find(d, to);
    if (f?.level !== 'ga') { setStatus(t('Nur Gruppenadressen können mit Kommunikationsobjekten verknüpft werden.'), 'hint'); return false; }
    const nr = c.number ?? c.com;
    const links = d.project.devices.find((x) => x.id === devId)?.links ?? {};
    if (to === from) return false;
    if ((links[c.com] ?? []).includes(to)) { setStatus(t('Kommunikationsobjekt {nr} ist bereits mit {ga} verknüpft.', { ga: f.text, nr })); return false; }
    let res = null;
    const moved = await undoWrap(d, devId, { label: undoLabel(UNDO_MOVE, { num: nr, ga: f.text }), parts: ['links', 'gaDpts'], gas: [from, to], jump: assocJump(d, from, devId, c.com) ?? { kind: 'com', com: c.com } },
      () => linkRequest(d, [f], [c], async (adoptDpt, mixedDpt) => { res = await api.projects.devices.moveLink(d.id, devId, c.com, from, { to, adoptDpt, mixedDpt }); }));
    if (!moved) return false;
    await afterLinkChange(d, devId, res, [from, to], { reload: true });
    onDone?.();
    setStatus(t('Verknüpfung von Kommunikationsobjekt {nr} mit {from} nach {ga} verschoben.', { nr, from: G.find(d, from)?.text ?? from, ga: f.text }));
    return true;
  }

  async function moveLinksCom(d, entries, from, to) {
    const f = G.find(d, to);
    if (f?.level !== 'ga') { setStatus(t('Nur Gruppenadressen können mit Kommunikationsobjekten verknüpft werden.'), 'hint'); return false; }
    if (to === from) return false;
    if (entries.some((e) => sh.refuseBusy(d, e.dev))) return false;
    const linksOf = (dev) => d.project.devices.find((x) => x.id === dev)?.links ?? {};
    const rest = entries.filter((e) => !(linksOf(e.dev)[e.com] ?? []).includes(to));
    if (!rest.length) { setStatus(t('Bereits verknüpft.')); return false; }
    const ops = rest.map((e) => ({ op: 'move', device: e.dev, com: e.com, from, to }));
    const coms = rest.map((e) => ({ com: e.com, number: e.number, label: e.label, name: e.label }));
    const devId = rest[0].dev;
    let res = null;
    const moved = await undoWrap(d, devId, { label: undoLabel(UNDO_MOVE_MANY, { n: rest.length, ga: f.text }), parts: ['links', 'gaDpts'], gas: [from, to], jump: assocJump(d, from, devId, rest[0].com) ?? { kind: 'com', com: rest[0].com } },
      () => linkRequest(d, [f], coms, async (adoptDpt, mixedDpt) => { res = await api.projects.devices.batchLinks(d.id, ops, { adoptDpt, mixedDpt }); }));
    if (!moved) return false;
    const results = res?.results ?? [];
    const keyed = { keyedAdd: res?.keyedAdd, keyedDrop: res?.keyedDrop, projectModified: res?.projectModified };
    for (const dev of new Set(rest.map((e) => e.dev))) {
      const mine = results.filter((r) => r.device === dev);
      const last = mine.at(-1);
      await afterLinkChange(d, dev, last && { ...last, dpts: Object.assign({}, ...mine.map((r) => r.dpts ?? {})) }, [from, to], { reload: dev === devId, keyed });
    }
    doneAfterDrop(d, devId, rest[0].com, to)();
    if (rest.length < entries.length) setStatus(t('Nach {ga} verschoben: {n} von {total} Verknüpfungen, die übrigen bestanden dort schon.', { ga: f.text, n: rest.length, total: entries.length }));
    else setStatus(tn(rest.length, 'Verknüpfung von Kommunikationsobjekt {nr} mit {from} nach {ga} verschoben.', '{n} Verknüpfungen nach {ga} verschoben.', { nr: rest[0].number ?? rest[0].com, from: G.find(d, from)?.text ?? from, ga: f.text }));
    return true;
  }

  async function linkLinksCom(d, entries, to) {
    const f = G.find(d, to);
    if (f?.level !== 'ga') { setStatus(t('Nur Gruppenadressen können mit Kommunikationsobjekten verknüpft werden.'), 'hint'); return false; }
    if (entries.some((e) => sh.refuseBusy(d, e.dev))) return false;
    const linksOf = (dev) => d.project.devices.find((x) => x.id === dev)?.links ?? {};
    const rest = entries.filter((e) => !(linksOf(e.dev)[e.com] ?? []).includes(to));
    if (!rest.length) { setStatus(entries.length === 1 ? t('Kommunikationsobjekt {nr} ist bereits mit {ga} verknüpft.', { nr: entries[0].number ?? entries[0].com, ga: f.text }) : t('Bereits verknüpft.')); return false; }
    if (entries.length === 1) {
      const [e] = rest;
      return linkCom(d, e.dev, { com: e.com, number: e.number, label: e.label, name: e.label, ga: to, onDone: doneAfterDrop(d, e.dev, e.com, to) });
    }
    const ops = rest.map((e) => ({ op: 'link', device: e.dev, com: e.com, ga: to }));
    const coms = rest.map((e) => ({ com: e.com, number: e.number, label: e.label, name: e.label }));
    const devId = rest[0].dev;
    let res = null;
    const done = await undoWrap(d, devId, { label: undoLabel(UNDO_LINK_MANY_COS, { n: rest.length, ga: f.text }), parts: ['links', 'gaDpts'], gas: [to], jump: comJump(d, rest[0].dev, to, rest[0].com) },
      () => linkRequest(d, [f], coms, async (adoptDpt, mixedDpt) => { res = await api.projects.devices.batchLinks(d.id, ops, { adoptDpt, mixedDpt }); }));
    if (!done) return false;
    const results = res?.results ?? [];
    const keyed = { keyedAdd: res?.keyedAdd, keyedDrop: res?.keyedDrop, projectModified: res?.projectModified };
    for (const dev of new Set(rest.map((e) => e.dev))) {
      const mine = results.filter((r) => r.device === dev);
      const last = mine.at(-1);
      await afterLinkChange(d, dev, last && { ...last, dpts: Object.assign({}, ...mine.map((r) => r.dpts ?? {})) }, [to], { reload: dev === devId, keyed });
    }
    doneAfterDrop(d, devId, rest[0].com, to)();
    if (rest.length < entries.length) setStatus(t('Mit {ga} verknüpft: {n} von {total} Verknüpfungen, die übrigen bestanden dort schon.', { ga: f.text, n: rest.length, total: entries.length }));
    else setStatus(t('{n} Kommunikationsobjekte mit {ga} verknüpft.', { n: rest.length, ga: f.text }));
    return true;
  }

  async function unlinkCom(d, devId, { com, number, ga, name, label: cl, assoc }) {
    if (sh.refuseBusy(d, devId)) return false;
    const text = G.find(d, ga)?.text ?? ga;
    const nr = number ?? com;
    const co = { com, number, name, label: cl };
    const label = comName(co) ? undoLabel(UNDO_UNLINK, { num: nr, name: comName(co), ga: text }) : undoLabel(UNDO_UNLINK_NONAME, { num: nr, ga: text });
    const assocs = dropAssocRows(d, (a, g) => a.device === devId && a.com === com && g === ga);
    let res = null;
    let ok = false;
    try {
      ok = await undoWrap(d, devId, { label, parts: ['links'], jump: (assoc && assocJump(d, ga, devId, com)) || { kind: 'com', com } }, async () => {
        try { res = await api.projects.devices.unlink(d.id, devId, com, ga); return true; } catch (e) {
          setStatus(t('Verknüpfung nicht gelöst: {error}', { error: e.message }), e);
          return false;
        }
      });
    } catch (e) { assocs?.(false); throw e; }
    if (!ok) { assocs?.(false); return false; }
    assocs?.(true);
    await afterLinkChange(d, devId, res, [ga]);
    setStatus(t('Verknüpfung von Kommunikationsobjekt {nr} mit {ga} gelöst.', { nr, ga: text }));
    return true;
  }

  async function unlinkMany(d, devId, coms) {
    const out = { res: null, gas: new Set(), done: 0, keyed: {} };
    if (coms.length > 1 && api.projects.devices.batchLinks) {
      try {
        const r = await api.projects.devices.batchLinks(d.id, coms.map((c) => ({ op: 'unlink', device: devId, com: c.com })));
        const results = r?.results ?? [];
        out.keyed = { keyedAdd: r?.keyedAdd, keyedDrop: r?.keyedDrop, projectModified: r?.projectModified };
        for (const x of results) for (const g of x.removed ?? []) out.gas.add(g);
        out.res = results.findLast?.((x) => x.device === devId) ?? results.at(-1) ?? null;
        out.done = coms.length;
        return out;
      } catch (e) {
        if (!(e?.status === 404 && e.data?.index === undefined)) throw Object.assign(e, { partial: { res: null, gas: new Set(), done: 0 } });
      }
    }
    for (const c of coms) {
      try {
        out.res = await api.projects.devices.unlink(d.id, devId, c.com);
        for (const g of out.res?.removed ?? []) out.gas.add(g);
        out.done++;
      } catch (e) { throw Object.assign(e, { partial: out }); }
    }
    return out;
  }

  async function unlinkAll(d, devId, coms) {
    if (!coms.length) return false;
    if (sh.refuseBusy(d, devId)) return false;
    const keys = new Set(coms.map((c) => c.com));
    const assocs = dropAssocRows(d, (a) => a.device === devId && keys.has(a.com));
    const label = coms.length === 1 ? undoLabel(UNDO_UNLINK_ALL, { num: comNr(coms[0]) }) : undoLabel(UNDO_UNLINK_MANY, { n: coms.length });
    const release = ctx.projectUndo?.hold?.(d.id);
    let out = null;
    let failed = null;
    try {
      failed = await undoWrap(d, devId, { label, parts: ['links'], jump: { kind: 'com', com: coms[0].com } }, async () => {
        try { out = await unlinkMany(d, devId, coms); return null; } catch (e) {
          setStatus(t('Verknüpfung nicht gelöst: {error}', { error: e.message }), e);
          return e.partial ?? { done: 0 };
        }
      });
    } catch (e) { assocs?.(false); throw e; } finally { release?.(); }
    if (failed) {
      assocs?.(false);
      if (failed.done) await afterLinks(d);
      return false;
    }
    assocs?.(true);
    await afterLinkChange(d, devId, out.res, [...out.gas], { keyed: out.keyed });
    setStatus(coms.length === 1 ? t('Verknüpfungen von Kommunikationsobjekt {nr} getrennt.', { nr: coms[0].number ?? coms[0].com })
      : t('Verknüpfungen von {n} Kommunikationsobjekten getrennt.', { n: coms.length }));
    return true;
  }

  function plannedGaText(d, create) {
    if (G.isFree(d)) return String(create.address);
    let base = create.parent ? G.find(d, create.parent)?.text ?? '' : '';
    for (const g of create.groups ?? []) {
      const prev = g.parent ? G.find(d, g.parent)?.text : base;
      base = prev ? `${prev}/${g.address}` : String(g.address);
    }
    return base ? `${base}/${create.address}` : String(create.address);
  }

  async function linkDialog(d, dv, coms) {
    if (sh.refuseBusy(d, dv.id)) return false;
    if (!d.dpts) { try { d.dpts = await api.projects.dpts(d.id); } catch { } }
    const bits = new Map((d.dpts ?? []).map((x) => [x.id, x.bits]));
    const size = coms.map((c) => c.bits).find((b) => Number.isFinite(b)) ?? null;
    const gas = G.choices(d, (g) => { const b = g.dpt ? bits.get(g.dpt) ?? null : null; return !(size !== null && b !== null && b !== size); });
    const isFreeView = G.isFree(d);
    const fromSel = [d, d.lower].map((x) => (x?.panel === 'groups' && x.sel?.kind === 'ga' ? G.holderOf(d, x.sel.ga) : null)).find(Boolean);
    const holder = isFreeView ? null : fromSel ?? G.holderOf(d, (dv.links?.[coms[0]?.com] ?? [])[0]) ?? G.firstHolder(d);
    const accept = (g) => { const b = g.dpt ? bits.get(g.dpt) ?? null : null; return !(size !== null && b !== null && b !== size); };
    const next = G.nextLinkStart(d, rootOf(d).lastLinkGa, accept, new Set(dv.links?.[coms[0]?.com] ?? []));
    const layout = G.linkLayout(d, next?.holder ?? holder);
    if (next?.first) layout.first = next.first;
    const r = await openLinkDialog({ device: deviceLabel(dv), coms, gas, layout, twoLevel: G.twoLevel(d), gaStyle: gaStyleOf(d.project.groupAddresses), placeholder: coms.length === 1 ? coms[0].fn || coms[0].name || '' : '' });
    if (!r) return false;
    if (!r.create && !r.name) return linkCom(d, dv.id, { coms, gas: [r.ga], remember: true });
    if (!r.create) {
      const label = () => linkLabel(coms, [r.ga], G.find(d, r.ga)?.text ?? '', false);
      return undoWrap(d, dv.id, { label, parts: ['links', 'gaDpts'], gas: [r.ga], jump: { kind: 'com', com: coms[0].com } }, async (h) => {
        try { await api.projects.groupAddresses.update(d.id, r.ga, { name: r.name }); } catch (e) {
          try { await refresh(d); } catch { }
          setStatus(t('Nicht verknüpft: {error}', { error: e.message }), e);
          return false;
        }
        try { await refresh(d); } catch { }
        const ok = await linkCom(d, dv.id, { coms, gas: [r.ga], inStep: true, remember: true });
        if (!ok) h.cancel();
        return ok;
      });
    }
    let ga = null;
    const label = () => linkLabel(coms, [ga], (ga ? G.find(d, ga)?.text : null) ?? plannedGaText(d, r.create), false);
    return undoWrap(d, dv.id, { label, parts: ['links', 'gaDpts', 'nodes'], jump: { kind: 'com', com: coms[0].com } }, async (h) => {
      try { ga = await G.addChain(d, r.create, (id) => h.created([id])); } catch (e) {
        try { await refresh(d); } catch { }
        setStatus(t('Nicht verknüpft: {error}', { error: e.message }), e);
        return false;
      }
      try { await refresh(d); } catch { }
      const ok = await linkCom(d, dv.id, { coms, gas: [ga], inStep: true, remember: true });
      if (!ok) h.cancel();
      return ok;
    });
  }

  function deleteComNode(x, n, parent) {
    const d = rootOf(x);
    if (n.key.startsWith('co:') && n.dragCom) {
      if (!n.dragCom.coms[0]?.gas) return true;
      unlinkAll(d, n.dragCom.dev, n.dragCom.coms.filter((c) => c.gas)).catch((e) => setStatus(e.message, e));
      return true;
    }
    if (n.key.startsWith('coga:')) {
      const [, devId, , ga] = n.key.split(':');
      const c = parent?.dragCom?.coms[0];
      if (koOf(x) === n.key && parent) x.treeKo = parent.key;
      if (c) unlinkCom(d, devId, { com: c.com, number: c.number, ga, name: c.name, label: c.label }).catch((e) => setStatus(e.message, e));
      return true;
    }
    return false;
  }

  function dropGaOnCom(x, n, dt) {
    const d = rootOf(x);
    const gas = gaDragIds(dt);
    const c = n.dragCom;
    if (!gas.length || !c?.dev) return null;
    return linkCom(d, c.dev, { coms: c.coms, gas, remember: true, onDone: () => selectCom(x, n) });
  }
  const paneOf = (d, devId, area, fallback = d) => (area === 'split' && d.lowerOpen ? d.lower : area === 'main' ? d
    : [d, d.lowerOpen ? d.lower : null].find((p) => p && devShown(p, { dev: devId })) ?? fallback);
  function showLinkedCom(x, devId, com, area = null) {
    const d = rootOf(x);
    const dv = d.project.devices.find((v) => v.id === devId);
    if (!dv) return;
    const at = paneOf(d, devId, area, x);
    showDeviceCom(at, devId, koEntriesOf(d, dv)?.find((e) => e.com === com)?.id ?? null, devShown(at, { dev: devId }));
  }
  function selectCom(x, n) {
    const [, devId, coId] = n.key.split(':');
    x.treeKo = n.key;
    renderPane(x);
    showDeviceCom(x, devId, coId);
  }
  function prepDeviceCom(x, devId, coId, com = null) {
    const d = rootOf(x);
    let st = ctx.tabs.find((v) => v.key === tabKey(d.id, devId))?.state;
    if (!st) {
      const dv = d.project.devices.find((v) => v.id === devId);
      const entry = dv && entryOf(d, dv);
      if (!entry) return null;
      st = deviceState(d, dv, entry);
    }
    const area = x.isLower ? (st.split ??= {}) : st;
    area.tab = 'coms';
    if (coId || com) ctx.deviceSearchText?.clear(x.isLower ? 'split' : 'main', 'coms');
    setPanelTab(x, 'coms');
    if (coId && !(area.comSel ?? []).includes(coId)) { area.highlightCo = coId; area.comSel = [coId]; }
    if (coId) area.revealCo = coId;
    if (com && !st.model) area.jumpCom = com; else delete area.jumpCom;
    return st;
  }
  const clearSearchOf = (x) => { if (x) P.win?.clearSearch(x.isLower ? 'lower' : 'upper'); };
  function openAssocDevice(x, r, opt = {}) {
    const d = rootOf(x);
    const dv = d.project.devices.find((v) => v.id === r.dev);
    if (!dv) return;
    sh.noteLeave(x);
    const coId = koEntriesOf(d, dv)?.find((e) => e.com === r.com)?.id ?? null;
    const target = !opt.split ? x : x !== d ? d : d.lowerOpen ? d.lower : null;
    clearSearchOf(target ?? d.lower);
    if (target) {
      if (target.isLower && !sh.hasDeviceTree(target)) sh.setPanel(target, sh.deviceViewOf(target));
      showDeviceCom(target, r.dev, coId, devShown(target, { dev: r.dev }), r.com);
      return;
    }
    const lo = d.lower;
    const st = prepDeviceCom(lo, r.dev, coId, r.com);
    if (!st) return;
    st.openMark = statusMark();
    if (!sh.hasDeviceTree(lo)) sh.setPanel(lo, sh.deviceViewOf(lo));
    sh.applySel(lo, { kind: 'dev', dev: r.dev });
    d.focus = 'lower';
    sh.setLower(d, lo.panel);
  }
  function showDeviceCom(x, devId, coId, shown = false, com = null) {
    const d = rootOf(x);
    const st = prepDeviceCom(x, devId, coId, com);
    if (!st) return;
    if (shown) { ctx.pullDeviceHash?.(st, x.isLower ? 'split' : 'main'); } else { st.openMark = statusMark(); nav(x, { kind: 'dev', dev: devId }); }
    redrawDevice(d);
    const f = x.isLower ? 'lower' : 'upper';
    if (d.focus !== f) { d.focus = f; savePanes(d); P.win?.update({ focus: f }); }
  }

  const koClips = new Map();
  const gasOfKo = (d, devId, com) => (d.project.devices.find((v) => v.id === devId)?.links?.[com] ?? []).filter((id) => G.find(d, id)?.level === 'ga');
  const koClipReason = (x) => (koClips.has(rootOf(x).id) ? '' : t('Es wurde kein Kommunikationsobjekt und keine Gruppenadresse kopiert.'));
  function appendGas(d, devId, target, ids, onDone) {
    const have = d.project.devices.find((v) => v.id === devId)?.links?.[target.com] ?? [];
    const fresh = ids.filter((id) => !have.includes(id));
    return linkCom(d, devId, { coms: [target], gas: fresh.length ? fresh : ids, onDone });
  }
  function copyFromDrag(x, dt, devId, target, onDone) {
    const d = rootOf(x);
    let c = null;
    try { c = JSON.parse(dt.getData(COM_DRAG_TYPE) || 'null'); } catch { c = null; }
    if (!c?.dev || !c.com || c.fromGa || !target?.com) return null;
    if (c.prj && c.prj !== d.id) { setStatus(t('Gruppenadressen lassen sich nur innerhalb eines Projekts kopieren.'), 'hint'); return null; }
    if (c.dev === devId && c.com === target.com) { setStatus(t('Ein Kommunikationsobjekt lässt sich nicht auf sich selbst kopieren.'), 'hint'); return null; }
    const gas = gasOfKo(d, c.dev, c.com);
    if (!gas.length) { setStatus(t('Kommunikationsobjekt {nr} hat keine Gruppenadressen.', { nr: c.number ?? c.com }), 'hint'); return null; }
    return appendGas(d, devId, target, gas, onDone);
  }
  function dropComOnCom(x, n, dt) {
    const c = n.dragCom;
    if (!c?.dev) return null;
    return copyFromDrag(x, dt, c.dev, c.coms[0], () => selectCom(x, n));
  }
  function copyKo(x, devId, c) {
    const d = rootOf(x);
    const gas = gasOfKo(d, devId, c.com);
    const nr = c.number ?? c.com;
    if (!gas.length) { setStatus(t('Kommunikationsobjekt {nr} hat keine Gruppenadressen.', { nr }), 'hint'); return false; }
    koClips.set(d.id, { kind: 'ko', dev: devId, com: c.com, number: nr, gas });
    setStatus(tn(gas.length, 'Kommunikationsobjekt {nr} mit 1 Gruppenadresse kopiert.', 'Kommunikationsobjekt {nr} mit {n} Gruppenadressen kopiert.', { nr }));
    return true;
  }
  function copyKoGa(x, devId, c, ga) {
    const d = rootOf(x);
    const f = G.find(d, ga);
    if (f?.level !== 'ga') { setStatus(t('Nichts ausgewählt.'), 'hint'); return false; }
    koClips.set(d.id, { kind: 'ga', dev: devId, com: c.com, number: c.number ?? c.com, gas: [ga] });
    setStatus(t('Gruppenadresse {ga} kopiert.', { ga: f.text }));
    return true;
  }
  function pasteKo(x, devId, c, onDone) {
    if (sh.frozen(x)) return null;
    if (sh.refuseBusy(x, devId)) return null;
    const d = rootOf(x);
    const clip = koClips.get(d.id);
    if (!clip) { setStatus(t('Es wurde kein Kommunikationsobjekt und keine Gruppenadresse kopiert.'), 'hint'); return null; }
    if (clip.kind === 'ko' && clip.dev === devId && clip.com === c.com) { setStatus(t('Ein Kommunikationsobjekt lässt sich nicht auf sich selbst kopieren.'), 'hint'); return null; }
    const ids = clip.gas.filter((id) => G.find(d, id)?.level === 'ga');
    if (!ids.length) { setStatus(t('Die kopierten Gruppenadressen gibt es nicht mehr.'), 'hint'); return null; }
    return appendGas(d, devId, c, ids, onDone);
  }
  function koNodeOf(x, key) {
    const [kind, devId, coId, ga] = key.split(':');
    if (kind !== 'co' && kind !== 'coga') return null;
    const d = rootOf(x);
    const dv = d.project.devices.find((v) => v.id === devId);
    const e = dv && koEntriesOf(d, dv)?.find((v) => v.id === coId);
    if (!e) return null;
    return { dev: devId, key: `co:${devId}:${coId}`, ga: kind === 'coga' ? ga : null,
      info: { com: e.com, number: e.number, name: e.name, fn: e.fn } };
  }
  const sendKoGa = (x, n) => (n.comGa ? linkCom(rootOf(x), n.comGa.dev, { com: n.comGa.com, number: n.comGa.number, ga: n.comGa.ga, send: true }) : null);
  function unlinkKoGa(x, n) {
    const g = n.comGa;
    if (!g) return null;
    if (koOf(x) === n.key) x.treeKo = `co:${g.dev}:${n.key.split(':')[2]}`;
    return unlinkCom(rootOf(x), g.dev, { com: g.com, number: g.number, ga: g.ga, name: g.name });
  }

  function dropComOnGa(d, ga, dt) {
    let c = null;
    try { c = JSON.parse(dt.getData(COM_DRAG_TYPE) || 'null'); } catch { c = null; }
    const gas = (Array.isArray(ga) ? ga : [ga]).filter(Boolean);
    if (!gas.length || !c?.dev || !c.com || (c.prj && c.prj !== d.id)) return null;
    const onDone = doneAfterDrop(d, c.dev, c.com, gas[0]);
    return linkCom(d, c.dev, { coms: Array.isArray(c.coms) && c.coms.length ? c.coms : [{ com: c.com, number: c.number }], gas, remember: true, onDone });
  }

  return { projectChannelFunctions, projectLinks, undoWrap, undoLabel, jumpServer, afterServerUndo, adoptLoaded, adoptServerValues, afterLinks, linkGuard, redrawDevice, redrawDeviceOf, linkCom, unlinkCom, unlinkAll, linkDialog, deleteComNode, dropGaOnCom, selectCom, openAssocDevice, dropComOnGa, moveLinkCom, moveLinksCom, linkLinksCom, dropComOnCom, copyKo, copyKoGa, pasteKo, koClipReason, koNodeOf, sendKoGa, unlinkKoGa };
}
