import { etsVersion, keepSpaces } from '../core/format.js';
import { deviceLabel } from '../core/device-label.js';
import { el } from './dom.js';
import { uiSelect } from './ui-select.js';
import { ask, messageBlocks, YES_NO_SAFE } from './dialog.js';
import { etsClassOf } from '../core/schema-caps.js';
import { splitProjectHash } from './routes.js';
import { t, tn, locale } from './i18n.js';
import { appName } from '../core/meta.js';
import { N_ } from '../core/i18n.js';
import { fromKnxproj, rootOf } from './project-kit.js';
import { beginOp } from './project-step.js';
import { deviceBusyText } from './device-busy-note.js';

const UNDO_APP = N_('Applikation gewechselt: {from} → {to}');
const UNDO_APP_TO = N_('Applikation gewechselt auf {to}');

export function createProjectAppChange(sh) {
  const { ctx, api, P, RO, setStatus } = sh;
  const { entryOf } = sh;
  const { forgetDevicePart, fullHash, inProject, replaceHash, stamp } = sh;
  const { dropDeviceTabs, forgetHistory, refresh } = sh;
  const { renderWindow } = sh;
  const { ensureEntry } = sh;
  const { settingCharset } = sh;
  const { openDevice } = sh;
  const { editingProps } = sh;
  const { undoLabel, undoWrap } = sh;

  const appLabel = (a) => appName(a, ctx.config?.lang?.());
  function appChoices(d, dv) {
    const e = entryOf(d, dv);
    const cur = e?.apps?.find((a) => a.id === dv.appId);
    if (!e || !cur) return [];
    const out = new Map();
    const add = (entry, source) => {
      if (entry.manufacturerId !== e.manufacturerId) return;
      for (const a of entry.apps ?? []) {
        if (out.has(a.id) || a.number !== cur.number) continue;
        if (source === 'global' && [...out.values()].some((c) => c.source === 'global' && c.version === Number(a.version) && etsClassOf(c.schema) !== etsClassOf(entry.schema))) continue;
        out.set(a.id, { pid: entry.id, appId: a.id, id: a.id, name: appLabel(a), number: a.number, version: Number(a.version), replaces: a.replaces, source, schema: entry.schema,
          origin: source === 'global' ? 'catalog' : fromKnxproj(entry) ? 'file' : 'project', label: `${appLabel(a)} V${etsVersion(a.version)}` });
      }
    };
    add(e, 'project');
    for (const x of d.catalog) add(x, 'project');
    for (const x of P.global) add(x, 'global');
    const collator = new Intl.Collator(locale());
    return [...out.values()].sort((x, y) => collator.compare(x.name, y.name) || x.version - y.version);
  }

  function choiceLabel(c) {
    if (RO) return c.origin === 'file' ? t('{app} (Projektdatei)', { app: c.label }) : t('{app} (Katalog)', { app: c.label });
    return c.source === 'global' ? t('{app} (globaler Katalog)', { app: c.label }) : c.label;
  }

  function appChange(d, dv, app) {
    if (!P.globalLoaded) { P.globalLoaded = true; api.catalog.list().then((g) => { P.global = g; if (!editingProps()) ctx.renderProps(); }, () => {}); }
    const choices = appChoices(d, dv);
    const progBusy = sh.deviceBusy(d, dv.id);
    const busy = P.appBusy === dv.id || !!progBusy;
    const others = choices.filter((c) => c.appId !== dv.appId);
    const option = (c) => ({ value: c.appId, label: choiceLabel(c), selected: c.appId === dv.appId });
    const sel = uiSelect('project-input project-select', { id: 'project-app-change', 'aria-label': t('Applikationsprogramm ändern') }, choices.map(option));
    sel.value = dv.appId;
    sel.disabled = !others.length || busy;
    if (progBusy) sel.title = deviceBusyText(progBusy);
    sel.addEventListener('change', () => { const c = choices.find((x) => x.appId === sel.value); if (c) changeApplication(d, dv, c); });
    const curVersion = Number(app.version);
    const newest = choices.filter((c) => c.version > curVersion).sort((x, y) => y.version - x.version)[0];
    const upd = el('button', 'btn', { type: 'button', 'data-action': 'app-update', text: t('Aktualisieren'),
      title: newest ? keepSpaces(t('Auf {app} aktualisieren', { app: choiceLabel(newest) }))
        : RO ? t('Keine neuere Version in Projektdatei oder Katalog') : t('Keine neuere Version im Projekt- oder globalen Katalog') });
    upd.disabled = !newest || busy;
    if (progBusy) upd.title = deviceBusyText(progBusy);
    upd.addEventListener('click', () => { if (newest) changeApplication(d, dv, newest); });
    return el('div', 'project-settings project-app-change', {},
      el('div', 'project-setting', { 'data-key': 'app-change' }, el('label', 'project-setting-label', { for: 'project-app-change', text: t('Applikationsprogramm ändern') }),
        el('div', 'project-select-box', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'))),
      el('div', 'project-setting', { 'data-key': 'app-update' }, el('span', 'project-setting-label', { text: t('Applikationsprogramm-Version aktualisieren') }), el('div', '', {}, upd)));
  }

  async function changeApplication(d, dv, c) {
    if (P.appBusy) return;
    if (ctx.onlineRunning?.(rootOf(d).id, dv.id)) { setStatus(t('Eine Online-Funktion läuft gerade'), 'hint'); return; }
    if (sh.refuseBusy(d, dv.id)) return;
    P.appBusy = dv.id;
    ctx.renderProps();
    try { await changeApplicationNow(d, dv, c); } finally { P.appBusy = null; ctx.renderProps(); }
  }

  const koLine = (k) => `${k.number}: ${k.text || t('ohne Namen')}${k.fn ? ` – ${k.fn}` : ''}`;
  function lossBlocks(pre) {
    const comSettings = pre.comSettings ?? [];
    const warnings = pre.warnings ?? [];
    const paramLine = (x) => `${x.text || t('Parameter ohne Text')} = ${x.display ?? x.value}: ${x.reason}`;
    const resetLine = (x) => `${x.text || t('Parameter ohne Text')} = ${x.display ?? x.value}`;
    return [
      pre.coms.length && { head: tn(pre.coms.length, 'Dieses Kommunikationsobjekt fällt weg:', 'Diese {n} Kommunikationsobjekte fallen weg:'), items: pre.coms.map(koLine) },
      comSettings.length && { head: tn(comSettings.length, 'Die eigenen Einstellungen (Text, Flags, Datentyp, Priorität) dieses Kommunikationsobjekts entfallen:', 'Die eigenen Einstellungen (Text, Flags, Datentyp, Priorität) dieser {n} Kommunikationsobjekte entfallen:'),
        items: comSettings.map((k) => (k.number != null ? koLine(k) : k.com)) },
      pre.dropped.length && (pre.migrate === false
        ? { head: tn(pre.dropped.length, 'Diese geänderte Einstellung wird auf den Standardwert gesetzt:', 'Diese {n} geänderten Einstellungen werden auf den Standardwert gesetzt:'), items: pre.dropped.map(resetLine) }
        : { head: tn(pre.dropped.length, 'Diese Einstellung wird nicht übernommen:', 'Diese {n} Einstellungen werden nicht übernommen:'), items: pre.dropped.map(paramLine) }),
      warnings.length && { head: tn(warnings.length, 'Diese Einstellung passt nicht vollständig und wird mit Warnung übernommen:', 'Diese {n} Einstellungen passen nicht vollständig und werden mit Warnung übernommen:'), items: warnings.map(paramLine) },
      pre.blocked && linkCount(pre.unlink) && tn(linkCount(pre.unlink), 'Dabei wird 1 Verknüpfung entfernt; die Gruppenadressen bleiben bestehen.', 'Dabei werden {n} Verknüpfungen entfernt; die Gruppenadressen bleiben bestehen.'),
    ].filter(Boolean);
  }
  const hasLoss = (pre) => !!(pre.coms.length || pre.dropped.length || (pre.comSettings ?? []).length);
  const linkCount = (list) => (list ?? []).reduce((sum, x) => sum + (x.gas?.length ?? 0), 0);

  async function changeApplicationNow(x, dv, c) {
    const d = rootOf(x);
    const e = entryOf(d, dv);
    const cur = e?.apps?.find((a) => a.id === dv.appId);
    const from = cur ? `${appLabel(cur)} V${etsVersion(cur.version)}` : t('bisherige Applikation');
    for (const tb of ctx.tabs.filter((y) => y.prj === d.id && y.dev === dv.id && y.state.model)) {
      const wasBlocked = tb.state.saveBlocked;
      if (wasBlocked || !(await ctx.saveState(tb.state))) {
        setStatus(t('Applikation nicht gewechselt: Die letzten Änderungen dieses Geräts konnten nicht gespeichert werden. Bitte später erneut versuchen bzw. neu laden.'), wasBlocked ? true : 'note');
        ctx.renderProps();
        return;
      }
    }
    const body = { pid: c.pid, appId: c.appId, global: c.source === 'global', ...settingCharset() };
    const preview = (migrate) => api.projects.devices.previewApplication(d.id, dv.id, { ...body, migrate });
    const failed = (err) => { setStatus(t('Applikation nicht gewechselt: {error}', { error: err.message }), err); ctx.renderProps(); };
    let pre;
    try {
      pre = await preview(true);
      if (pre.compat === 'incompatible') pre = await preview(false);
    } catch (err) { failed(err); return; }
    const head = `${t('Applikationsprogramm von „{device}“ wechseln?', { device: deviceLabel(dv) })}\n\n    ${from}\n →  ${c.label}`;
    const confirmed = new Set();
    const unlinkOk = async (p) => {
      if (!p.blocked) return true;
      const linked = p.coms.filter((k) => k.linked);
      if (linked.every((k) => confirmed.has(k.ref))) return true;
      const n = linkCount(p.unlink);
      const ok = await ask(head, {
        title: t('Applikationsprogramm ändern'), kind: 'warning', icon: 'alert-outline',
        buttons: [{ label: t('Verknüpfungen entfernen und fortfahren'), value: true }, { label: t('Abbrechen'), value: null, primary: true }],
        content: messageBlocks([{ head: tn(linked.length, 'Dieses Kommunikationsobjekt hat Verknüpfungen und würde wegfallen:', 'Diese Kommunikationsobjekte haben Verknüpfungen und würden wegfallen:'), items: linked.map(koLine) },
          n ? tn(n, 'Dabei wird 1 Verknüpfung entfernt; die Gruppenadressen bleiben bestehen.', 'Dabei werden {n} Verknüpfungen entfernt; die Gruppenadressen bleiben bestehen.') : null,
          t('Entfernt wird erst, wenn der Wechsel bestätigt ist.')]),
      });
      if (!ok) { ctx.renderProps(); return false; }
      for (const k of linked) confirmed.add(k.ref);
      return true;
    };
    if (pre.blocked && !(await unlinkOk(pre))) return;
    const compat = pre.compat ?? 'upgrade';
    let migrate = compat !== 'incompatible';
    if (compat === 'upgrade' || compat === 'same' || compat === 'revert') {
      const loses = hasLoss(pre);
      const choice = await ask(head, {
        title: t('Applikationsprogramm ändern'), kind: 'warning', icon: loses || (pre.warnings ?? []).length ? 'alert-outline' : 'swap-horizontal',
        buttons: [{ label: t('Mit Migration'), value: 'migrate', primary: !loses }, { label: t('Ohne Migration'), value: 'reset' }, { label: t('Abbrechen'), value: null, primary: loses }],
        content: messageBlocks([
          compat === 'same' ? t('Gleiche Version dieser Applikation – die Einstellungen können übernommen werden (Migration).')
            : compat === 'revert' ? t('Ältere Version: Das ist der Rückweg einer vorgesehenen Migration – die Einstellungen können übernommen werden. Einstellungen, die es in der älteren Version nicht gibt, entfallen.')
              : t('Diese Version ist als Nachfolger der bisherigen vorgesehen – die Einstellungen können übernommen werden (Migration).'),
          `${t('Mit Migration: Die Einstellungen werden übernommen, soweit möglich.')}\n${t('Ohne Migration: Alle Einstellungen werden auf die Standardwerte gesetzt.')}`,
          ...(loses || (pre.warnings ?? []).length ? [t('Bei Migration gilt:'), ...lossBlocks(pre)] : [t('Mit Migration bleiben alle Einstellungen und Kommunikationsobjekte erhalten.')]),
        ]),
      });
      if (!choice) { ctx.renderProps(); return; }
      if (choice === 'reset') {
        migrate = false;
        try { pre = await preview(false); } catch (err) { failed(err); return; }
        if (pre.blocked && !(await unlinkOk(pre))) return;
        if (pre.coms.length || (pre.comSettings ?? []).length) {
          const ok = await ask(head, {
            title: t('Applikationsprogramm ändern'), kind: 'warning', icon: 'alert-outline', buttons: YES_NO_SAFE(),
            content: messageBlocks([t('Ohne Migration: Alle Einstellungen werden auf die Standardwerte gesetzt.'), ...lossBlocks({ ...pre, dropped: [] }), t('Trotzdem wechseln?')]),
          });
          if (!ok) { ctx.renderProps(); return; }
        }
      }
    } else {
      const notes = compat === 'downgrade'
        ? [t('Ältere Version: Das ist kein vorgesehener Migrationsweg. Es wird versucht, so viel wie möglich zu übernehmen.')]
        : [t('Einstellungen gehen verloren, weil diese Version nicht als Nachfolger der bisherigen vorgesehen ist (keine migrationsfähige Version).'),
          t('Alle Einstellungen werden auf die Standardwerte gesetzt.')];
      const ok = await ask(head, {
        title: t('Applikationsprogramm ändern'), kind: 'warning', icon: 'alert-outline', buttons: YES_NO_SAFE(),
        content: messageBlocks([...notes, ...lossBlocks(pre),
          compat === 'downgrade' ? t('Bitte Parameter und Kommunikationsobjekte vor dem Programmieren genau prüfen.') : null, t('Trotzdem wechseln?')]),
      });
      if (!ok) { ctx.renderProps(); return; }
    }
    const showing = ctx.view === 'device' && ctx.S?.prj === d.id && ctx.S.dev === dv.id;
    if (ctx.onlineRunning?.(d.id, dv.id)) { setStatus(t('Eine Online-Funktion läuft gerade'), 'hint'); return; }
    if (sh.refuseBusy(d, dv.id)) return;
    await dropDeviceTabs(d.id, dv.id, { forget: false });
    let r = null;
    let msg = '';
    let failedChange = false;
    let stepOf = null;
    try {
      let pid = c.pid;
      let appId = c.appId;
      const label = cur ? undoLabel(UNDO_APP, { from: `${cur.name} V${etsVersion(cur.version)}`, to: c.label }) : undoLabel(UNDO_APP_TO, { to: c.label });
      const joint = beginOp(api, { label, object: { kind: 'device', id: dv.id, text: deviceLabel(dv) }, jump: { view: 'device', dev: dv.id, kind: 'params' } });
      if (c.source === 'global' && !RO) {
        const entry = await ensureEntry(d, { pid: c.pid, label: c.label }, { forDevice: false, op: joint });
        pid = entry?.id ?? c.pid;
        appId = (entry?.apps?.find((a) => a.id === c.appId) ?? entry?.apps?.find((a) => a.number === c.number && Number(a.version) === c.version))?.id ?? c.appId;
      }
      r = await undoWrap(d, dv.id, { label, parts: ['app', 'links', 'coms'], viewer: true, jump: { kind: 'params' }, ...(joint && { joinOp: joint }) }, (h) => {
        stepOf = h;
        return api.projects.devices.changeApplication(d.id, dv.id, { pid, appId, migrate, ...(RO && c.source === 'global' && { global: true }),
          ...(pre.blocked && { unlinkDropped: true }), ...settingCharset() });
      });
      msg = `${[migrate
        ? tn(r.mapped, 'Applikationsprogramm gewechselt auf {app}: 1 Wert übernommen', 'Applikationsprogramm gewechselt auf {app}: {n} Werte übernommen', { app: c.label })
        : t('Applikationsprogramm gewechselt auf {app} ohne Migration: alle Einstellungen auf Standardwerten', { app: c.label }),
      migrate && r.dropped.length ? t('{n} nicht übernehmbar', { n: r.dropped.length }) : '',
      r.warnings?.length ? t('{n} mit Warnung', { n: r.warnings.length }) : '',
      r.coms?.length ? tn(r.coms.length, '1 Kommunikationsobjekt entfällt', '{n} Kommunikationsobjekte entfallen') : '',
      linkCount(r.unlinked) ? tn(linkCount(r.unlinked), '1 Verknüpfung entfernt', '{n} Verknüpfungen entfernt') : ''].filter(Boolean).join(', ')}.`
        + (compat === 'downgrade' ? ` ${t('Bitte Parameter und Kommunikationsobjekte prüfen.')}` : '')
        + (RO ? ` ${t('Nur im Speicher – nicht gespeichert.')}` : '');
    } catch (err) { msg = err.message; failedChange = true; setStatus(msg, err); }
    try { await refresh(d); } catch { }
    if (!failedChange) { forgetDevicePart(d.id, dv.id); if (!stepOf?.recorded) forgetHistory(d.id, dv.id); }
    await reopenAfterApplication(d, dv.id, showing, msg, failedChange);
  }

  async function reopenAfterApplication(d, devId, showing, msg, failedChange) {
    if (showing) {
      d.pendingStatus = msg ? { text: msg, error: failedChange } : null;
      const h = stamp(d, `#/prj/${d.id}/dev/${devId}`);
      if (location.hash !== h) location.hash = h; else await openDevice(d, devId);
    } else {
      renderWindow(d);
      ctx.renderProps();
      if (P.active === d.id && (ctx.view === 'project' || ctx.view === 'device')) {
        const want = fullHash(d);
        const old = location.hash;
        if (old !== want && inProject(splitProjectHash(old).main, d.id)) { replaceHash(want); if (ctx.nav?.current()?.hash === old) ctx.nav.mark({ hash: want }); d.lastHash = want; }
      }
      if (msg) setStatus(msg, failedChange);
    }
  }

  return { appLabel, appChange, koLine, reopenAfterApplication };
}
