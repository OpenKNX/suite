import { etsVersion } from '../core/format.js';
import { deviceLabel } from '../core/device-label.js';
import { ApiError } from '../platform/api-client.js';
import { el } from './dom.js';
import { ask, YES_NO_SAFE, messageBlocks } from './dialog.js';
import { mediumRefusal } from './link-dialog.js';
import { createCatalogAddProgress } from './catalog-add-progress.js';
import { DRAG_TYPE } from './topology-tree.js';
import { productSchemaLock } from './schema-lock.js';
import { t, tn } from './i18n.js';
import { listNames } from './name-list.js';
import { buildCatalogTree, pathKey, pathUnder, hasTreePath } from '../core/catalog-tree.js';
import { displayManufacturerOf, makerSymbol, makerIconId, findSameVersion } from '../core/meta.js';
import { isProdFile } from './catalog-view.js';
import { OK, rootOf } from './project-kit.js';
import { N_ } from '../core/i18n.js';
import { projectOp, beginOp, stepLabel as L, stepSel, created } from './project-step.js';

const STEP_TAKE = N_('Eintrag „{name}“ in den Projektkatalog übernommen');
const STEP_TAKE_MANY = N_('{n} Einträge in den Projektkatalog übernommen');
const STEP_DEVICE_ADDED = N_('Gerät „{name}“ angelegt');
const STEP_DEVICES_ADDED = N_('{n} Geräte angelegt');
const STEP_ENTRY_REPLACED = N_('Projektkatalog-Eintrag „{name}“ ersetzt');
const STEP_ENTRY_REMOVED = N_('Projektkatalog-Eintrag „{name}“ entfernt');
const STEP_ENTRIES_REMOVED = N_('{n} Projektkatalog-Einträge entfernt');
const STEP_CLEANUP = N_('Projektkatalog aufgeräumt');

const devicesNom = (n) => tn(n, '1 Gerät', '{n} Geräte');

export function createProjectCatalog(sh) {
  const { ctx, api, P, RO, setStatus } = sh;
  const { B, F } = sh;
  const { hashOf, selKey, writeHash } = sh;
  const { refresh } = sh;
  const { nav, savePanes } = sh;
  const { REFUSE_TEXT, renderPanes, renderWindow, setTabHash, syncTakeButton } = sh;
  const appLabel = (...a) => sh.appLabel(...a);
  const askCertificates = (...a) => sh.askCertificates(...a);

  const appKey = (m, a) => `${m}|${a.number}|${a.version}`;
  function entryRows(d) {
    return d.catalog.map((e) => {
      const app = e.apps?.[0];
      const used = e.usedBy?.length ?? 0;
      const mine = new Set((e.apps ?? []).map((a) => appKey(e.manufacturerId, a)));
      const g = P.global.find((x) => x.id !== e.id && (x.apps ?? []).some((a) => mine.has(appKey(x.manufacturerId, a))));
      const inGlobal = P.global.some((x) => x.id === e.id) || findSameVersion(P.global, e, e.id).length > 0;
      const busy = tn(used, 'Wird von 1 Gerät verwendet – erst möglich, wenn kein Gerät den Eintrag nutzt.', 'Wird von {n} Geräten verwendet – erst möglich, wenn kein Gerät den Eintrag nutzt.');
      return {
        id: e.id, name: e.items?.[0]?.name ?? app?.name ?? e.file, version: app ? etsVersion(app.version) : '', file: e.file, usedBy: used,
        manufacturer: displayManufacturerOf(e) ?? '',
        paths: e.items?.length ? e.items.map((it) => [displayManufacturerOf(e, e.apps?.find((a) => a.id === it.appId)) || '?', ...(it.sectionPath ?? [])]) : [[displayManufacturerOf(e) || '?']],
        order: e.items?.[0]?.product?.orderNumber ?? '', medium: (e.items?.[0]?.medium ?? []).join(','), appName: app ? appLabel(app) : '', secure: !!app?.secure,
        appId: e.items?.[0] ? e.items[0].appId ?? undefined : app?.id, product: e.items?.[0]?.name ?? app?.name, item: e.items?.[0]?.id,
        used: used ? devicesNom(used) : t('ungenutzt'), inGlobal, global: inGlobal ? t('Ja') : t('Nein'),
        replace: !g ? { reason: t('Kein abweichender Stand dieser Applikationsversion im globalen Katalog.') } : used ? { reason: t('Ersetzen: {reason}', { reason: busy }) } : { pid: g.id },
        removeReason: used ? t('Entfernen: {reason}', { reason: busy }) : '',
        lock: productSchemaLock(d.project, e, { viewer: RO, item: e.items?.[0] }),
        busy: used ? busy : '',
      };
    });
  }

  const pcatKey = (path) => pathKey(path, 'pcat', ':');
  const pcatTree = (x) => buildCatalogTree(entryRows(x).flatMap((r) => r.paths), pcatKey);
  const pcatNodeIcon = (path, ids) => {
    const sym = path.length === 1 ? makerSymbol(path[0]) : null;
    if (sym?.image) return { icon: 'domain', iconCls: 'is-pcat', iconNode: el('span', `topology-icon maker-icon maker-icon-${sym.image}`) };
    const mid = path.length === 1 && !sym ? ids?.get(path[0]) : null;
    if (mid && ctx.makerIcons?.has(mid)) return { icon: 'domain', iconCls: 'is-pcat', iconNode: ctx.makerIcons.node(mid, 'topology-icon') };
    return { icon: sym?.icon ?? (path.length === 1 ? 'domain' : 'folder-outline'), iconCls: 'is-pcat' };
  };
  function pcatNodes(x) {
    const tree = pcatTree(x);
    const ids = new Map(x.catalog.flatMap((e) => (e.apps?.length ? e.apps : [null]).map((a) => [displayManufacturerOf(e, a), makerIconId(e.manufacturerId)])));
    const conv = (n) => ({ key: n.key, label: n.title, ...pcatNodeIcon(n.path, ids), count: n.count, ...(n.kids.length && { kids: n.kids.map(conv) }) });
    return [{ key: 'pcat', label: t('Projektkatalog'), icon: 'package-variant-closed', iconCls: 'is-pcat', count: tree.count, kids: tree.kids.map(conv) }];
  }
  const pcatCur = (x) => (x.pcatSel && hasTreePath(pcatTree(x), x.pcatSel) ? x.pcatSel : null);
  const pcatRows = (x) => { const cur = pcatCur(x); return entryRows(x).filter((r) => !cur || r.paths.some((p) => pathUnder(p, cur))); };
  const pcatCrumbs = (titles) => titles.map((label, i) => ({ label, ...(i === 0 ? { icon: makerSymbol(label)?.icon ?? 'domain' } : { icon: 'folder-outline' }) }));

  async function loadGlobal(d) {
    try { P.global = await api.catalog.list(); } catch { P.global = []; }
    if (P.data.get(P.active) === rootOf(d)) renderPanes(rootOf(d), (p) => p.panel === 'catalog');
  }

  async function ensureEntry(d, { pid, file, label }, { forDevice = true, report = {}, op = null } = {}) {
    if (pid) { const ex = d.catalog.find((e) => e.id === pid); if (ex) { report.existing = true; return ex; } }
    const run = (fn) => (op ? op.run(fn) : projectOp(api, { label: L(STEP_TAKE, { name: label ?? '' }), jump: { view: 'catalog', ...(pid && { focus: { id: pid } }) } }, fn));
    const byId = async (id) => { await refresh(d); return d.catalog.find((e) => e.id === id); };
    try {
      const r = await run(() => api.projects.catalog.add(d.id, { pid, file }));
      report.existing = !!r.existing;
      return await byId(r.entry.id);
    } catch (e) {
      const c = e instanceof ApiError && e.status === 409 ? e.data?.conflict : null;
      if (!c?.entries?.length) throw e;
      const old = c.entries[0];
      const oldText = t('{apps} – „{file}“', { apps: old.apps.map((a) => `${appLabel(a)} ${etsVersion(a.version)}`).join(', '), file: old.file });
      const differs = `${t('„{label}“ weicht vom Eintrag im Projektkatalog ab (gleiche Applikationsversion, andere Datei):', { label })}\n\n    ${oldText}\n\n`;
      if (c.inUse.length) {
        await ask(differs
          + `${tn(c.inUse.length, 'Der Projektkatalog-Eintrag wird von 1 Gerät verwendet und kann erst ersetzt werden, wenn kein Gerät ihn nutzt.', 'Der Projektkatalog-Eintrag wird von {n} Geräten verwendet und kann erst ersetzt werden, wenn kein Gerät ihn nutzt.')} `
          + (forDevice ? t('Das neue Gerät verwendet den vorhandenen Projektkatalog-Eintrag.') : t('Der vorhandene Eintrag bleibt.')), { title: t('Projektkatalog'), icon: 'information-outline', buttons: OK() });
        return byId(old.id);
      }
      if (await ask(differs
        + (forDevice ? t('Projektkatalog-Eintrag durch den neuen Stand ersetzen? Bei „Nein“ verwendet das Gerät den vorhandenen Eintrag.')
          : t('Projektkatalog-Eintrag durch den neuen Stand ersetzen? Bei „Nein“ bleibt der vorhandene Eintrag.')), { title: t('Projektkatalog-Eintrag ersetzen'), kind: 'danger', icon: 'alert-outline' })) {
        const r = await run(() => api.projects.catalog.add(d.id, { pid, file, replace: true }));
        return byId(r.entry.id);
      }
      return byId(old.id);
    }
  }

  function dropOn(d, line, dt, space = null, trade = null, segment = null) {
    if (sh.frozen(d)) return null;
    const { items, files } = droppedProducts(dt);
    if (!items.length && !files.length) { if (dt.files?.length) setStatus(t('Nur .knxprod-Dateien können hinzugefügt werden.'), 'hint'); return null; }
    return addDevices(d, { items, files, line, space, trade, segment });
  }

  function droppedProducts(dt) {
    let items = [];
    try { items = JSON.parse(dt.getData(DRAG_TYPE) || '[]'); } catch { items = []; }
    return { items, files: [...(dt.files ?? [])].filter(isProdFile) };
  }

  async function dropOnCatalog(d, dt) {
    if (sh.frozen(d)) return [];
    const { items, files } = droppedProducts(dt);
    if (!items.length && !files.length) { if (dt.files?.length) setStatus(t('Nur .knxprod-Dateien können übernommen werden.'), 'hint'); return []; }
    return addToProjectCatalog(d, items, files);
  }

  async function refuseDrop(d, dt) {
    const { items, files } = droppedProducts(dt);
    const todo = items.filter((it) => !d.catalog.some((e) => e.id === it.pid));
    const errors = todo.length || files.length ? (await takeOver(d, todo, files)).errors : [];
    setStatus([REFUSE_TEXT, errors.length ? t('Fehler: {list}', { list: errors.join('; ') }) : ''].filter(Boolean).join(' · '), errors.length ? true : 'hint');
    if (todo.length || files.length) { renderWindow(d); ctx.renderProps(); syncTakeButton(); }
  }

  async function takeOver(d, items, files = []) {
    const todo = [...new Map(items.map((it) => [it.pid, { pid: it.pid, label: it.name }])).values(), ...files.map((f) => ({ file: f, label: f.name }))];
    const added = [];
    const present = [];
    const errors = [];
    let last = null;
    const op = beginOp(api, {
      label: todo.length === 1 ? L(STEP_TAKE, { name: todo[0].label ?? '' }) : L(STEP_TAKE_MANY, { n: todo.length }),
      jump: { view: 'catalog', ...(todo.length === 1 && todo[0].pid && { focus: { id: todo[0].pid } }) },
    });
    const prog = createCatalogAddProgress(document.body, { title: t('In den Projektkatalog übernehmen'), labels: todo.map((x) => x.label ?? '') });
    for (const [i, it] of todo.entries()) {
      if (prog.cancelled) { prog.skip(i); continue; }
      setStatus(t('Übernehme {i} von {n} in den Projektkatalog …', { i: i + 1, n: todo.length }));
      prog.start(i, d.catalog.some((e) => e.id === it.pid) ? '' : t('Wird in den Projektkatalog übernommen …'));
      try {
        const report = {};
        const entry = await ensureEntry(d, it, { forDevice: false, report, op });
        if (entry) last = entry.id;
        if (report.existing) { present.push(it.label); prog.ok(i, t('Bereits im Projektkatalog')); }
        else if (entry) { added.push(entry); prog.ok(i, t('Übernommen')); } else prog.ok(i, '');
      } catch (e) { errors.push(`${it.label}: ${e.message}`); prog.error(i, e.message); }
    }
    try { await prog.finish(); } finally { prog.destroy(); }
    try { await refresh(d); } catch { }
    return { added, present, errors, last };
  }

  async function addToProjectCatalog(d, items, files = []) {
    if (sh.frozen(d)) return [];
    const { added, present, errors, last } = await takeOver(d, items, files);
    if (last) d.entrySel = last;
    if (added.length) await ctx.refreshCatalog?.();
    const msg = [
      added.length ? tn(added.length, '1 Eintrag in den Projektkatalog übernommen', '{n} Einträge in den Projektkatalog übernommen') : '',
      present.length ? t('bereits im Projektkatalog: {list}', { list: present.join(', ') }) : '',
      errors.length ? t('Fehler: {list}', { list: errors.join('; ') }) : '',
    ].filter(Boolean).join(' · ');
    setStatus(msg || t('Nichts übernommen.'), errors.length > 0 && !added.length);
    renderWindow(d);
    syncTakeButton();
    ctx.renderProps();
    return added;
  }

  async function addDevices(d, { items = [], files = [], line = null, space = null, trade = null, segment = null, unassigned = null, stay = false }) {
    if (sh.frozen(d)) return [];
    const todo = [...items.map((it) => ({ pid: it.pid, appId: it.appId, item: it.item, order: it.order, label: it.name })), ...files.map((f) => ({ file: f, label: f.name }))];
    const added = [];
    const errors = [];
    const refused = [];
    const run = (fn) => (op ? op.run(fn) : fn());
    const inRooms = unassigned ? unassigned === 'room' : d.panel === 'buildings';
    const dropSel = line ? (segment ? stepSel.segment(line, segment) : stepSel.line(line)) : space ? stepSel.space(space) : trade ? stepSel.trade(trade) : inRooms ? { kind: 'noroom' } : { kind: 'none' };
    const op = beginOp(api, {
      label: todo.length === 1 ? L(STEP_DEVICE_ADDED, { name: todo[0].label ?? '' }) : L(STEP_DEVICES_ADDED, { n: todo.length }),
      jump: created('dev', { view: line || (!space && !trade && !inRooms) ? 'topology' : 'buildings', parent: dropSel }),
    });
    const prog = createCatalogAddProgress(document.body, { title: t('Geräte hinzufügen'), labels: todo.map((x) => x.label ?? '') });
    for (const [i, it] of todo.entries()) {
      if (prog.cancelled) { prog.skip(i); continue; }
      setStatus(t('Füge Gerät {i} von {n} hinzu …', { i: i + 1, n: todo.length }));
      prog.start(i, d.catalog.some((e) => e.id === it.pid) ? t('Wird angelegt …') : t('Wird in den Projektkatalog übernommen …'));
      try {
        const entry = await ensureEntry(d, it, { op });
        if (!entry) throw new Error(t('Projektkatalog-Eintrag fehlt.'));
        prog.start(i, t('Wird angelegt …'));
        const pick = (it.item && entry.items?.find((x) => x.id === it.item))
          || (it.order && entry.items?.find((x) => x.product?.orderNumber === it.order && (!it.appId || (x.appId ?? undefined) === it.appId || !entry.apps.some((a) => a.id === it.appId)))) || null;
        const appId = pick ? pick.appId ?? null : entry.apps.some((a) => a.id === it.appId) ? it.appId : entry.apps[0]?.id ?? null;
        const item = pick ?? (appId && entry.items?.find((x) => x.appId === appId)) ?? null;
        const dv = await run(() => api.projects.devices.add(d.id, { pid: entry.id, ...(appId && { appId }), ...(item && { item: item.id }), ...(line && { line }), ...(segment && { segment }), ...(space && { space }) }));
        d.project.devices.push(dv);
        added.push(dv);
        prog.ok(i, dv.address ? t('Angelegt: {address}', { address: dv.address }) : t('Angelegt'));
        if (trade) {
          try { await run(() => api.projects.trades.setDevice(d.id, trade, dv.id)); } catch (e) { errors.push(`${it.label}: ${e.message}`); }
        }
      } catch (e) { if (e?.data?.code === 'mediumMismatch') { refused.push(e); prog.warn(i, e.message); } else { errors.push(`${it.label}: ${e.message}`); prog.error(i, e.message); } }
    }
    try { await prog.finish(); } finally { prog.destroy(); }
    try { await refresh(d); } catch { }
    for (const e of refused) await mediumRefusal(e);
    if (added.length && !stay) { d.tableSel = added[added.length - 1].id; rootOf(d).focus = d.isLower ? 'lower' : 'upper'; savePanes(d); }
    const addrs = added.map((x) => x.address).filter(Boolean);
    const msg = [!added.length ? '' : added.length === 1 ? t('Gerät „{name}“ hinzugefügt', { name: deviceLabel(added[0]) })
      : addrs.length ? t('{n} Geräte hinzugefügt ({list})', { n: added.length, list: addrs.join(', ') }) : t('{n} Geräte hinzugefügt', { n: added.length }),
      errors.length ? t('Fehler: {list}', { list: errors.join('; ') }) : ''].filter(Boolean).join(' · ');
    setStatus(msg || t('Nichts hinzugefügt.'), errors.length > 0 && !added.length);
    const sel = line ? (segment ? { kind: 'segment', line, segment } : { kind: 'line', line }) : space ? { kind: 'space', space } : trade ? { kind: 'trade', trade } : inRooms ? { kind: 'noroom' } : { kind: 'none' };
    if (line) { d.expanded.add(`line:${line}`); if (segment) d.expanded.add(`segment:${line}:${segment}`); }
    else if (space) { B.reveal(d, space); d.expanded.add(`space:${space}`); } else if (trade) { F.reveal(d, sel); d.expanded.add(`trade:${trade}`); } else d.expanded.add(inRooms ? 'noroom' : 'none');
    if (stay) { renderWindow(d); ctx.renderProps(); await askCertificates(d, added); return added; }
    if (added.length) d.center = 'devices';
    const same = selKey(d.sel) === selKey(sel) && (d.isLower || ctx.view === 'project');
    if (same) { savePanes(d); renderWindow(d); if (!d.isLower) setTabHash(d); else writeHash(rootOf(d)); } else if (d.isLower || location.hash !== hashOf(d.id, sel)) { d.pendingTableSel = d.tableSel; nav(d, sel); }
    ctx.renderProps();
    await askCertificates(d, added);
    return added;
  }

  async function replaceEntry(d, pid) {
    const row = entryRows(d).find((r) => r.id === pid);
    if (!row?.replace?.pid) { if (row?.replace?.reason) setStatus(row.replace.reason, 'hint'); return; }
    try {
      await projectOp(api, { label: L(STEP_ENTRY_REPLACED, { name: row.name }), object: { kind: 'catalogEntry', id: row.replace.pid, text: row.name } }, () => api.projects.catalog.add(d.id, { pid: row.replace.pid, replace: true }));
      d.entrySel = row.replace.pid;
      setStatus(t('Projektkatalog-Eintrag „{name}“ ersetzt.', { name: row.name }));
    } catch (e) { setStatus(e.message, e); }
    try { await refresh(d); } catch (e) { setStatus(e.message, e); }
    renderWindow(d);
    ctx.renderProps();
  }

  function productLines(e) {
    const ver = (appId) => { const a = e.apps?.find((x) => x.id === appId) ?? e.apps?.[0]; return a ? ` ${etsVersion(a.version)}` : ''; };
    const lines = e.items?.length ? e.items.map((it) => `${it.name}${ver(it.appId)}`) : (e.apps ?? []).map((a) => `${appLabel(a)} ${etsVersion(a.version)}`);
    return [...new Set(lines)];
  }
  async function removeEntry(d, pid) {
    const row = entryRows(d).find((r) => r.id === pid);
    if (!row || row.removeReason) { if (row?.removeReason) setStatus(row.removeReason, 'hint'); return; }
    const e = d.catalog.find((x) => x.id === pid);
    const lines = e ? productLines(e) : [];
    const q = lines.length > 1
      ? { content: messageBlocks([{ head: t('„{file}“', { file: e.file }), items: lines }]) }
      : null;
    const what = q ? t('Eintrag endgültig aus dem Projektkatalog entfernen?') : t('„{name}“ endgültig aus dem Projektkatalog entfernen?', { name: `${row.name} ${row.version}` });
    if (!(await ask(what, { ...q, title: t('Projektkatalog-Eintrag entfernen'), kind: 'danger', icon: 'alert-outline', buttons: YES_NO_SAFE() }))) return;
    try {
      await projectOp(api, { label: L(STEP_ENTRY_REMOVED, { name: row.name }), object: { kind: 'catalogEntry', id: pid, text: row.name } }, () => api.projects.catalog.remove(d.id, pid));
      setStatus(t('„{name}“ aus dem Projektkatalog entfernt.', { name: row.name }));
    } catch (e) { setStatus(e.message, e); }
    d.entrySel = null;
    try { await refresh(d); } catch (e) { setStatus(e.message, e); }
    renderWindow(d);
    ctx.renderProps();
  }

  async function removeEntries(d, pids) {
    if (P.removeBusy) return;
    const rows = [...new Set(pids)].map((id) => entryRows(d).find((r) => r.id === id)).filter(Boolean);
    const free = rows.filter((r) => !r.removeReason);
    if (free.length < 2) { await removeEntry(d, (free[0] ?? rows[0])?.id); return; }
    const kept = rows.length - free.length;
    const keptText = kept ? tn(kept, '1 markierter Eintrag wird verwendet und bleibt erhalten.', '{n} markierte Einträge werden verwendet und bleiben erhalten.') : '';
    const head = `${t('{n} Einträge endgültig aus dem Projektkatalog entfernen?', { n: free.length })}\n\n${listNames(free.map((r) => `${r.name} ${r.version}`))}`;
    if (!(await ask(keptText ? `${head}\n\n${keptText}` : head, { title: t('Projektkatalog-Einträge entfernen'), kind: 'danger', icon: 'alert-outline', buttons: YES_NO_SAFE() }))) return;
    P.removeBusy = true;
    try {
      let failed = 0;
      let firstError = '';
      const batch = globalThis.crypto.randomUUID();
      await projectOp(api, { label: L(STEP_ENTRIES_REMOVED, { n: free.length }), object: { kind: 'catalogEntry', id: free[0].id, text: free[0].name } }, async () => {
        for (const r of free) {
          try { await api.projects.catalog.remove(d.id, r.id, { batch }); } catch (e) { failed++; firstError ||= e.message; }
        }
      });
      if (failed) setStatus(tn(failed, '{n} von {total} Einträgen konnte nicht entfernt werden ({error}).', '{n} von {total} Einträgen konnten nicht entfernt werden ({error}).', { total: free.length, error: firstError }), 'hint');
      else setStatus(t('{n} Einträge aus dem Projektkatalog entfernt.', { n: free.length }));
      d.entrySel = null;
      try { await refresh(d); } catch (e) { setStatus(e.message, e); }
      renderWindow(d);
      ctx.renderProps();
    } finally { P.removeBusy = false; }
  }

  async function cleanup(d) {
    if (!(await ask(`${t('Projektkatalog aufräumen?')}\n\n${t('Alle Einträge, die von keinem Gerät verwendet werden, werden aus dem Projektkatalog entfernt.')}`, { title: t('Projektkatalog aufräumen'), kind: 'warning', icon: 'alert-outline', buttons: YES_NO_SAFE() }))) return;
    let res;
    const before = d.catalog;
    try { res = await projectOp(api, { label: L(STEP_CLEANUP), jump: { view: 'catalog' } }, () => api.projects.catalog.cleanup(d.id)); } catch (e) { setStatus(e.message, e); return; }
    let refreshError = null;
    try { await refresh(d); } catch (e) { refreshError = e; }
    renderWindow(d);
    const removed = res.removed.map((e) => before.find((x) => x.id === e.id) ?? e);
    const n = removed.length;
    if (!n) { setStatus(t('Nichts zu entfernen – alle Einträge werden von Geräten verwendet.')); if (refreshError) setStatus(refreshError.message, refreshError); return; }
    const one = n === 1 && productLines(removed[0]).length <= 1;
    setStatus(one ? t('1 Eintrag entfernt: {product} („{file}“)', { product: productLines(removed[0])[0] ?? '', file: removed[0].file }).replace(':  (', ': (')
      : tn(n, '1 Eintrag entfernt.', '{n} Einträge entfernt.'));
    if (refreshError) setStatus(refreshError.message, refreshError);
    if (one) return;
    const byFile = new Map();
    for (const e of removed) byFile.set(e.file, [...new Set([...(byFile.get(e.file) ?? []), ...productLines(e)])]);
    const blocks = [...byFile].map(([file, items]) => ({ head: t('„{file}“', { file }), items, max: 15 }));
    await ask(tn(n, '1 Eintrag entfernt:', '{n} Einträge entfernt:'), { title: t('Projektkatalog aufräumen'), icon: 'information-outline', buttons: OK(), content: messageBlocks(blocks) });
  }

  return { entryRows, pcatNodes, pcatCur, pcatRows, pcatCrumbs, loadGlobal, ensureEntry, dropOn, droppedProducts, dropOnCatalog, refuseDrop, addToProjectCatalog, addDevices, replaceEntry, removeEntry, removeEntries, cleanup };
}
