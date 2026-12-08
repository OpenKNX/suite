import { ApiError, isServerGone } from '../platform/api-client.js';
import { isLocked } from './project-transfer.js';
import { buildPages, findPage, hasOwnContent } from '../core/model.js';
import { findPageByName, pagePathFor } from './tree.js';
import { tunnelsOf } from '../core/tunnels.js';
import { isFolderSel } from './project-search-folders.js';
import { findSpace } from '../core/buildings.js';
import { findLine, findSegment } from '../core/topology.js';
import { applyDevicePart, splitProjectHash } from './routes.js';
import { t } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { FIXED_SELS, ROUTE, isDevSel, lineKind } from './project-kit.js';
import { setPanelTab } from './panel-tab.js';

export function createProjectRouting(sh) {
  const { ctx, P, RO, roHome, routeHint, setStatus } = sh;
  const { F, G, SF } = sh;
  const { applyLowerState, decodePart, derivedPanel, forgetNav, fullHash, hashOf, noteRouted, projectShown, redirect, replaceHash, selFromRoute, selKey, showLower, viewFits, viewSuffix } = sh;
  const { dropDeviceTabs, ensureProject, saveOpen } = sh;
  const { applySel, savePanes, selValid, setPanel } = sh;
  const { centerTabsOf, renderWindow, tabArgOf } = sh;
  const { loadGlobal } = sh;
  const { ensureTransfer, unlockFor } = sh;
  const { lowerDevOf, openDevice, openLowerDevice, renderLowerDevice, showHome, showWindow, syncLayout, withState } = sh;
  const { clearDeviceFocus } = sh;

  async function openProjectFiles(files, opts = {}) {
    return ensureTransfer().importFiles(files, opts);
  }
  async function openProjectDeviceAt(projectId, address, opts = {}) {
    const show = (h) => { if (location.hash === h) return routeProjects(h); location.hash = h; return undefined; };
    let d = P.data.get(projectId);
    try {
      if (!d?.project) {
        if (d?.refreshing) await d.refreshing; else await ensureProject(projectId);
        d = P.data.get(projectId);
      }
    } catch { d = null; }
    if (!d?.project) { if (P.open.some((o) => o.id === projectId)) await show(`#/prj/${projectId}`); return 'failed'; }
    const dv = d.project.devices.find((x) => x.address === address);
    if (!dv) { await show(`#/prj/${projectId}`); return 'missing'; }
    P.forceParams?.resolve?.();
    const fp = P.forceParams = { prj: projectId, dev: dv.id, seq: P.routeSeq ?? 0 };
    if (typeof opts.page === 'string') {
      fp.page = opts.page;
      fp.done = new Promise((resolve) => { fp.resolve = resolve; });
    }
    await show(`#/prj/${projectId}/dev/${dv.id}`);
    if (fp.done) {
      let timer;
      await Promise.race([fp.done, new Promise((resolve) => { timer = setTimeout(resolve, 60000); })]);
      clearTimeout(timer);
      if (fp.found === false) return 'nopage';
    }
    return 'opened';
  }
  function pageLinkFor(target) {
    const ex = ctx.exampleProject;
    if (!RO || !ex || !target?.closest) return null;
    const d = projectShown();
    if (!d?.project || d.id !== ex.id) return null;
    const base = `${location.origin}${location.pathname}?example=${encodeURIComponent(ex.name)}`;
    const noAddress = { hint: t(N_('Dieses Gerät hat keine physikalische Adresse – ein Link ist nicht möglich.')) };
    const row = target.closest('.topology-row[data-key^="dev:"]');
    const tr = row ? null : target.closest('tr[data-dev]');
    if (row || tr) {
      if (P.active !== ex.id || ctx.view === 'projects') return null;
      const id = row ? row.dataset.key.slice(4) : tr.dataset.dev;
      const dv = d.project.devices.find((x) => x.id === id);
      if (!dv) return null;
      return dv.address ? `${base}&pa=${encodeURIComponent(dv.address)}` : noAddress;
    }
    const li = target.closest('li.tree-node[data-key]');
    if (!li) return null;
    const lowerHost = ctx.splitTree?.();
    const lower = !!lowerHost && lowerHost.contains(li);
    if (!lower && !li.closest('#tree')) return null;
    const st = lower ? P.lowerState : (ctx.view === 'device' ? P.upperState : null);
    const V = lower ? st?.split : st;
    if (!st?.model || st.prj !== ex.id || (V?.tab ?? 'params') !== 'params') return null;
    const dv = d.project.devices.find((x) => x.id === st.dev);
    if (!dv) return null;
    if (!dv.address) return noAddress;
    const pages = buildPages(st.model, st.values);
    if (!findPage(pages, li.dataset.key)) return null;
    const path = pagePathFor(pages, li.dataset.key);
    if (!path) return { hint: t(N_('Für diese Seite lässt sich kein eindeutiger Link bilden.')) };
    return `${base}&pa=${encodeURIComponent(dv.address)}&page=${encodeURIComponent(path)}`;
  }
  function endForce() { const fp = P.forceParams; P.forceParams = null; fp?.resolve?.(); }
  function applyLowerRestore(d, info) {
    const lr = d.lowerRestore;
    d.lowerRestore = null;
    if (!lr || !d.lowerOpen) return;
    const lo = d.lower;
    let diff = false;
    if (!lo.center && typeof lr.center === 'string' && centerTabsOf(lo).some((c) => c.key === lr.center)) { lo.center = lr.center; diff = true; }
    for (const [k, v] of Object.entries(lr.marks ?? {})) { if (lo[k] !== v) diff = true; lo[k] = v; }
    if (!lr.keepScroll?.mid) lo.centerMid = true;
    if (!lr.keepScroll?.tree && lo.sel.kind !== 'root') lo.centerSel = true;
    if (lr.assocSel && lr.assocGa) { lo.assocWant = { ga: lr.assocGa, key: lr.assocSel }; diff = true; }
    if (diff) info.changed = true;
  }
  function selectPageByName(st, name) {
    if (!st.model) return false;
    const pages = buildPages(st.model, st.values);
    const hit = findPageByName(pages, name);
    if (!hit) return false;
    if (!st.expandedInit && pages[0]) {
      st.expanded ??= new Set();
      if (!st.expanded.size) st.expanded.add(pages[0].id);
      st.expandedInit = true;
    }
    st.expanded ??= new Set();
    for (const id of hit.path.slice(0, -1)) st.expanded.add(id);
    let page = findPage(pages, hit.id);
    if (page && !hasOwnContent(st.model, st.values, page) && page.children.length) {
      st.expanded.add(page.id);
      page = page.children.find((c) => hasOwnContent(st.model, st.values, c)) ?? page.children[0];
    } else if (page?.children?.length) {
      st.expanded.add(page.id);
    }
    st.tab = 'params'; delete st.hiddenTab;
    st.selected.params = page?.id ?? hit.id;
    st.multi = null;
    return true;
  }

  async function routeProjects(hash) {
    const start = P.routeSeq = (P.routeSeq ?? 0) + 1;
    const prj = sh.routeId?.(hash) || null;
    if (prj) (P.routeSeqOf ??= new Map()).set(prj, start);
    const full = sh.views?.take?.(hash) ?? null;
    try { return await routeProjectsRun(hash, full); } finally {
      if (P.forceParams && start > P.forceParams.seq) endForce();
      releaseRouteWaiters(hash);
      if (prj && P.routeSeqOf?.get(prj) === start) { P.routeSeqOf.delete(prj); sh.releasePrepare?.(prj); }
      if (full) sh.views?.routed?.(full);
    }
  }
  async function ensureKept(d, id) {
    d.loaded = true;
    try { return await ensureProject(id); } finally { d.loaded = false; }
  }
  function whenRouted(hash) {
    return new Promise((resolve) => {
      const w = { hash, resolve: () => { clearTimeout(w.timer); resolve(); } };
      w.timer = setTimeout(() => { P.routeWaiters = (P.routeWaiters ?? []).filter((x) => x !== w); resolve(); }, 5000);
      (P.routeWaiters ??= []).push(w);
    });
  }
  function releaseRouteWaiters(hash) {
    const rest = [];
    for (const w of P.routeWaiters ?? []) if (w.hash === hash || w.hash !== location.hash) w.resolve(); else rest.push(w);
    P.routeWaiters = rest;
  }
  async function routeProjectsRun(hash, full = null) {
    const restored = P.restoredLocked === hash;
    P.restoredLocked = null;
    if (P.restoredDiscarded === hash) { P.restoredDiscarded = null; return redirect('#/prj'); }
    P.restoredDiscarded = null;
    const split = splitProjectHash(hash);
    const m = ROUTE.exec(split.main);
    if (!m) return redirect('#/prj');
    const [, id, sub, line, space, ga, dev, page, tunnel, devTab, devKey, func, fga, trade, tab] = m;
    const navStep = ctx.navStep ?? {};
    const stepKind = !!navStep.own;
    if (!id && RO) return redirect(P.open[0] ? `#/prj/${P.open[0].id}` : '#/');
    if (!id) { await showHome(); return; }
    if (dev && devTab === 'app') {
      let d0 = P.data.get(id);
      if (!d0?.project) { try { d0 = await ensureProject(id); } catch { d0 = null; } }
      if (location.hash !== hash) return;
      if (d0?.project?.devices?.some((x) => x.id === dev)) {
        if (ctx.P) { ctx.P.prjTab = 'info'; ctx.P.open = true; ctx.P.section = 'props'; ctx.P.opsShown = false; }
        P.infoTab = 'application';
        ctx.renderProps?.();
      }
      return redirect(`#/prj/${id}/dev/${dev}`, hash);
    }
    const pageKey = page ? decodePart(page) : null;
    const keyPart = devKey ? decodePart(devKey) : null;
    const forced = !!dev && !devTab && !page && tunnel === undefined && P.forceParams?.prj === id && P.forceParams.dev === dev;
    const part = pageKey !== null ? { tab: 'params', key: pageKey } : devTab && (!devKey || keyPart !== null) ? { tab: devTab, key: keyPart } : forced ? { tab: 'params', key: null, link: true, ...(P.forceParams.page !== undefined && { pageName: P.forceParams.page, force: P.forceParams }) } : null;
    const staleView = !!sh.views?.isStale?.(P.data.get(id));
    if (!restored && !full && !staleView && await showOnOpen(id, split, m, hash, part, stepKind)) { if (forced) endForce(); return; }
    let d;
    const kept = full ? P.data.get(id) : null;
    const loadSeq = P.loadSeq = (P.loadSeq ?? 0) + 1;
    try { d = await (kept?.project && !kept.loaded ? ensureKept(kept, id) : ensureProject(id)); } catch (e0) {
      let e = e0;
      if (e0?.status === 409 && e0.data?.code === 'projectExporting') {
        P.open = P.open.filter((o) => o.id !== id);
        P.data.delete(id);
        saveOpen();
        forgetNav(id);
        P.homeSel = id;
        setStatus(e0.message, 'hint');
        if (location.hash === hash) return redirect('#/prj');
        return;
      }
      if (e0?.status === 409 && e0.data?.code === 'upgradeBusy') {
        P.open = P.open.filter((o) => o.id !== id);
        P.data.delete(id);
        saveOpen();
        forgetNav(id);
        P.homeSel = id;
        const row = P.projects?.find((x) => x.id === id);
        if (row) row.upgrading = true;
        setStatus(t('Das Schema des Projekts wird gerade angehoben – bitte warten.'), 'hint');
        if (location.hash === hash) return redirect('#/prj');
        return;
      }
      if (e0?.editCancelled || e0?.prepareClosed) {
        P.open = P.open.filter((o) => o.id !== id);
        P.data.delete(id);
        saveOpen();
        forgetNav(id);
        P.homeSel = id;
        if (location.hash === hash) return redirect('#/prj');
        return;
      }
      if (!RO && isLocked(e) && location.hash === hash) {
        if (!restored && await unlockFor(id, e.data)) {
          try { d = await ensureProject(id); e = null; } catch (e1) { e = e1; }
        } else {
          P.open = P.open.filter((o) => o.id !== id);
          P.data.delete(id);
          saveOpen();
          forgetNav(id);
          if (restored) {
            P.homeSel = id;
            setStatus(t('Das Projekt ist verschlüsselt und gesperrt – zum Öffnen ist das Projektpasswort nötig.'));
          }
          if (location.hash === hash) return redirect('#/prj');
          return;
        }
      }
      if (e) {
        if (location.hash !== hash) return;
        if (!RO && isServerGone(e)) {
          if (!(await ctx.serverOffline?.suspect?.())) setStatus(t('Projekt nicht lesbar: {error}', { error: t('Server nicht erreichbar.') }), true);
          return;
        }
        const gone = e instanceof ApiError && e.status === 404;
        setStatus(gone && RO ? t('Das Projekt ist nicht mehr geöffnet – bitte die .knxproj-Datei erneut öffnen („Projekt öffnen“).')
          : gone ? t('Projekt nicht gefunden.') : t('Projekt nicht lesbar: {error}', { error: e.message }), gone ? routeHint() : true);
        P.open = P.open.filter((o) => o.id !== id);
        P.data.delete(id);
        saveOpen();
        forgetNav(id);
        return redirect(RO ? roHome() : '#/prj');
      }
    }
    if (location.hash !== hash || P.loadSeq !== loadSeq) return;
    const ru = d.restoreUpper;
    d.restoreUpper = null;
    const rv = d.restoreView;
    d.restoreView = null;
    if (!RO && d.project.archived) {
      await dropDeviceTabs(id);
      P.open = P.open.filter((o) => o.id !== id);
      P.data.delete(id);
      saveOpen();
      forgetNav(id);
      P.homeSel = id;
      setStatus(t('Das Projekt liegt im Archiv und lässt sich nur ansehen – zum Öffnen erst aus dem Archiv holen.'), routeHint());
      return redirect('#/prj');
    }
    const stale = !!sh.views?.isStale?.(d);
    if ((rv || stale) && !full && (!stepKind || stale)) {
      const bare = !stepKind && split.main === `#/prj/${id}` && !split.view && split.lower === null;
      const back = sh.views?.reopen?.(d, { hash, bare });
      if (back) { replaceHash(back); return await routeProjects(back); }
    }
    if (ru && !stepKind && split.main === `#/prj/${id}` && !split.view && split.lower === null) {
      const back = restorableHash(d, id, ru.hash);
      if (back) {
        d.restoreMarks = ru; d.centerSel = true; d.centerMid = true; d.loaded = true;
        try { return await redirect(back, hash); } finally {
          d.restoreMarks = null; d.pendingUpperCo = null; d.loaded = false;
          for (const x of [d, d.lower]) for (const k of ['centerSel', 'centerMid']) if (Object.hasOwn(x, k)) x[k] = false;
        }
      }
    }
    if (dev && !d.project.devices.some((x) => x.id === dev)) { setStatus(t('Gerät nicht im Projekt.'), routeHint()); return redirect(hashOf(id, { kind: 'root' }), hash); }
    if (dev && tunnel !== undefined && !(+tunnel < tunnelsOf(d.project.devices.find((x) => x.id === dev)).length)) { setStatus(t('Diesen Tunnel gibt es am Gerät nicht.'), routeHint()); return redirect(hashOf(id, { kind: 'dev', dev }), hash); }
    if (line?.includes('/seg/')) {
      const [ln, no] = line.split('/seg/');
      if (!findSegment(findLine(d.project.topology, ln), +no)) { setStatus(t('Dieses Segment gibt es im Projekt nicht.'), routeHint()); return redirect(hashOf(id, { kind: 'root' }), hash); }
    } else if (line && !findLine(d.project.topology, line)) { setStatus(lineKind(line) === 'backbone' ? t('Backbone {line} gibt es im Projekt nicht.', { line }) : lineKind(line) === 'area' ? t('Bereich {line} gibt es im Projekt nicht.', { line }) : t('Linie {line} gibt es im Projekt nicht.', { line }), routeHint()); return redirect(hashOf(id, { kind: 'root' }), hash); }
    if (space && !findSpace(d.project.buildings, space)) { setStatus(t('Diesen Ort gibt es im Projekt nicht.'), routeHint()); return redirect(hashOf(id, { kind: 'root' }), hash); }
    if (ga && !G.find(d, ga)) { setStatus(t('Diese Gruppenadresse gibt es im Projekt nicht.'), routeHint()); return redirect(hashOf(id, { kind: 'root' }), hash); }
    if (RO && (FIXED_SELS.includes(sub) || /^[tbg]folder\//.test(sub ?? ''))) {
      const view = { none: 'topology', dlreq: 'topology', gunassigned: 'groups', tfolder: 'topology', gfolder: 'groups' }[FIXED_SELS.includes(sub) ? sub : sub.split('/')[0]];
      return redirect(`${hashOf(id, { kind: 'root' })}${view ? `/view/${view}` : ''}`, hash);
    }
    const fsel = selFromRoute(sub, line, space, ga, dev, page, func, fga, trade, tunnel);
    if (isFolderSel(fsel) && !SF.valid(fsel)) return redirect(`${hashOf(id, { kind: 'root' })}${{ tfolder: '/view/topology', gfolder: '/view/groups' }[fsel.kind] ?? ''}`, hash);
    if (sub === 'cabinets') return redirect(`${hashOf(id, { kind: 'root' })}/view/buildings`, hash);
    if (F.owns(fsel) && !F.valid(d, fsel)) { setStatus(fsel.kind === 'trade' ? t('Dieses Gewerk gibt es im Projekt nicht.') : t('Diese Funktion gibt es im Projekt nicht.'), routeHint()); return redirect(hashOf(id, { kind: 'root' }), hash); }
    const pendingTab = d.pendingTableSel;
    d.routePending = null;
    applySel(d, fsel);
    if (split.view === 'todos') { if (!derivedPanel(fsel) && d.panel !== 'buildings') setPanel(d, 'buildings'); } else if (split.view && viewFits(fsel, split.view)) { if (d.panel !== split.view) setPanel(d, split.view); } else if (!split.view && stepKind && !derivedPanel(fsel) && d.panel !== 'buildings') setPanel(d, 'buildings');
    d.center = tab && centerTabsOf(d).some((c) => c.key === tab) ? tab : pendingTab ? 'devices' : null;
    if (d.restoreMarks) {
      const u = d.restoreMarks;
      d.restoreMarks = null;
      if (u.hash === split.main) {
        if (!d.center && typeof u.center === 'string' && centerTabsOf(d).some((c) => c.key === u.center)) d.center = u.center;
        for (const k of ['tableSel', 'lineSel', 'spaceSel', 'funcSel', 'tradeSel', 'gaSel', 'entrySel']) if (typeof u[k] === 'string') d[k] = u[k];
        if (u.assocWant) d.assocWant = u.assocWant;
        if (u.co && typeof u.co.dev === 'string' && typeof u.co.id === 'string') d.pendingUpperCo = u.co;
      }
    }
    const lowerInfo = applyLowerState(d, split.lower, { step: stepKind });
    applyLowerRestore(d, lowerInfo);
    const lowerSame = !!full && P.lowerState?.prj === id && P.lowerState.dev === lowerDevOf(d) && !!P.lowerState.model && !!P.lowerArea?.alive;
    if (full) lowerInfo.changed = true;
    d.lastHash = hash;
    P.active = id;
    ctx.diagnostics?.syncProjects?.();
    if (d.panel === 'catalog' || (d.lowerOpen && d.lower.panel === 'catalog')) loadGlobal(d);
    P.lowerLoad = null;
    if (dev) {
      await openDevice(d, dev, part, hash);
      if (d.sel.tunnel !== undefined && P.upperState?.dev === dev) { clearDeviceFocus(P.upperState, false); ctx.renderProps(); }
    } else showWindow(d);
    if (lowerInfo.changed) { savePanes(d); renderWindow(d, d.lower.panel === 'products' ? null : 'lower'); syncLayout(); ctx.renderProps(); }
    if (lowerInfo.partChanged || lowerSame) renderLowerDevice(d);
    if (lowerInfo.dev && d.pendingLowerPart && !P.lowerLoad) P.lowerLoad = openLowerDevice(d, lowerInfo.dev);
    if (P.lowerLoad) await P.lowerLoad;
    noteRouted(id);
    if (location.hash === hash) {
      const want = fullHash(d);
      if (want !== hash) replaceHash(want);
      d.lastHash = location.hash;
    }
    noteRouted(id);
    if (Object.hasOwn(d.lower, 'centerSel')) d.lower.centerSel = false;
    if (Object.hasOwn(d.lower, 'centerMid')) d.lower.centerMid = false;
  }

  function restorableHash(d, id, h) {
    if (typeof h !== 'string' || h === `#/prj/${id}`) return null;
    const m = ROUTE.exec(h);
    if (!m || m[1] !== id) return null;
    const [, , sub, line, space, ga, dev, page, tunnel, , , func, fga, trade] = m;
    try { return selValid(d, selFromRoute(sub, line, space, ga, dev, page, func, fga, trade, tunnel)) ? h : null; } catch { return null; }
  }

  async function showOnOpen(id, split, m, hash, part, stepKind) {
    const d = P.data.get(id);
    if (!d?.project || P.active !== id || location.hash !== hash || P.routedHash === hash || (!RO && d.project.archived)) return false;
    const [, , sub, line, space, ga, dev, page, tunnel, , , func, fga, trade] = m;
    const mainKey = split.main + (split.view ? `/view/${split.view}` : '');
    if (P.routedMainId === id && P.routedMain === mainKey && (ctx.view === 'project' || ctx.view === 'device')) {
      d.lastHash = hash;
      P.lowerLoad = null;
      const lowInfo = applyLowerState(d, split.lower, { step: stepKind });
      applyLowerRestore(d, lowInfo);
      await showLower(d, lowInfo);
      if (P.lowerLoad) await P.lowerLoad;
      noteRouted(id);
      const wantLow = fullHash(d);
      if (wantLow !== hash && location.hash === hash) { replaceHash(wantLow); d.lastHash = wantLow; noteRouted(id); }
      return true;
    }
    if (tunnel !== undefined) return false;
    if ((split.view ? `/view/${split.view}` : '') !== viewSuffix(d.panel, d.sel)) return false;
    const st = P.upperState;
    if (dev) {
      if (ctx.view !== 'device' || !st?.model || st.loading || st.saveBlocked || st.prj !== id || st.dev !== dev || !ctx.tabs.some((x) => x.state === st)) return false;
      if (!isDevSel(d.sel) || d.sel.dev !== dev || d.sel.tunnel !== undefined) return false;
      applySel(d, page ? { kind: 'page', dev, page: decodePart(page) ?? page } : { kind: 'dev', dev });
      if (part?.link) setPanelTab(d, 'params');
      const byName = part?.pageName !== undefined && selectPageByName(st, part.pageName);
      if (part?.pageName !== undefined && part.force) part.force.found = byName;
      if (part && (applyDevicePart(st, part, st.model.segments) || byName)) {
        st.active = 'main';
        document.querySelectorAll('.device-tabs button[data-tab]').forEach((x) => x.classList.toggle('active', x.dataset.tab === st.tab));
        withState(st, () => ctx.render(false, 'main', 'main'));
        if (ctx.S === st) ctx.renderProps();
      }
    } else {
      if (ctx.view !== 'project' || isDevSel(d.sel)) return false;
      const key = split.main + (split.view ? `/view/${split.view}` : '');
      if (key !== hashOf(id, d.sel, tabArgOf(d)) + viewSuffix(d.panel, d.sel)) return false;
      const fsel = selFromRoute(sub, line, space, ga, dev, page, func, fga, trade, tunnel);
      if (selKey(fsel) !== selKey(d.sel)) return false;
    }
    d.lastHash = hash;
    P.lowerLoad = null;
    const lowInfo = applyLowerState(d, split.lower, { step: stepKind });
    applyLowerRestore(d, lowInfo);
    await showLower(d, lowInfo);
    if (P.lowerLoad) await P.lowerLoad;
    noteRouted(id);
    const want = fullHash(d);
    if (want !== hash && location.hash === hash) { replaceHash(want); d.lastHash = want; noteRouted(id); }
    return true;
  }

  return { openProjectFiles, openProjectDeviceAt, pageLinkFor, selectPageByName, routeProjects, whenRouted };
}
