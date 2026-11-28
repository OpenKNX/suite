import { setValue } from '../core/logic.js';
import { N_ } from '../core/i18n.js';
import { runCalculations } from '../platform/sandbox.js';
import { calcSnapshot } from '../core/calc/plan.js';
import { activeParamRefs } from '../core/memory.js';
import * as i18n from './i18n.js';

export const fractionOf = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(1, v / 100) : null);

export function createParamOnline(ctx, { redraw }) {
  const t = i18n.t;
  ctx.onlineRunning ??= (prj, dev = null) => [...(ctx.onlineRuns ?? [])].some((r) => r.prj === prj && (dev === null || dev === undefined || r.dev === dev));

  function gate(n, locked) {
    if (!ctx.config?.modules?.onlineBridge) return t('Online-Funktionen gibt es nur im OpenKNX Editor');
    if (n.online === 'ConnectionLess') return t('Verbindungslose Online-Funktionen werden noch nicht unterstützt');
    if (locked) return t('Bei gesperrtem Gerät oder Mehrfachauswahl nicht möglich');
    const st = ctx.S;
    if (st.onlineRun) return t('Eine Online-Funktion läuft gerade');
    const loaded = st.prj != null && st.dev != null ? ctx.projectDevice?.(st.prj, st.dev)?.loaded : null;
    if (!ctx.programOps?.track || !loaded?.address || !loaded?.application) return t('Nur mit programmiertem, verbundenem Gerät möglich');
    return null;
  }

  async function run(n, shown, b, stB = null, areaB = null) {
    const st = stB ?? ctx.S;
    if (st.onlineRun) return;
    const mine = { ctl: new AbortController(), prj: st.prj, dev: st.dev };
    st.onlineRun = mine;
    if (b) b.disabled = true;
    const runs = (ctx.onlineRuns ??= new Set());
    runs.add(mine);
    const unhold = ctx.deviceUndo?.hold?.(st);
    let runOp = null;
    let runKey = null;
    const freeUi = () => { if (st.onlineRun === mine) st.onlineRun = null; };
    const say = (text, kind) => {
      const device = st === ctx.S ? '' : (ctx.projectDeviceTitle?.(st.prj, st.dev) ?? st.label ?? '');
      ctx.setStatus(device ? t('„{device}“: {text}', { device, text }) : text, kind);
    };
    const fail = (text) => say(t('Funktion „{name}“: {error}', { name: n.handler, error: text }), true);
    const repaint = (verwerfen = false) => { if (st === ctx.S) redraw(verwerfen); else ctx.onDeviceValuesChanged?.(st); };
    try {
      let bridge;
      try { bridge = await ctx.config.modules.onlineBridge(); } catch (e) { fail(String(e?.message ?? e)); return; }
      const label = { key: N_('Online-Funktion „{name}“ (Gerätebefehle bleiben)'), params: { name: shown } };
      const jump = { area: areaB ?? ctx.activeArea?.() ?? 'main' };
      const row = ctx.programOps.track({ project: st.prj, device: { id: st.dev, label: ctx.projectDeviceTitle?.(st.prj, st.dev) ?? st.label ?? '' }, title: t('Gerätefunktion aufrufen'), type: 'online', onCancel: () => mine.ctl.abort() });
      ctx.showOps?.();
      runKey = `online:${Date.now()}`;
      runOp = ctx.deviceUndo?.opFor?.(st, { label, jump, mergeKey: runKey, keep: true, ambient: true }) ?? null;
      repaint();
      let res;
      let lastText = '';
      try {
        res = await bridge.runOnlineButton({
          api: ctx.config.api, project: st.prj, device: st.dev, model: st.model, values: st.values, btn: n,
          activeRefs: activeParamRefs(st.model, st.values), lang: i18n.uiLang() === 'en' ? 'en' : 'de',
          onSession: (sess) => { if (sess?.source) row?.progress({ connection: sess.source }); },
          onState: (sess) => { if (Number.isInteger(sess?.maxApdu) && sess.maxApdu > 0) row?.progress({ apdu: sess.maxApdu }); },
          onProgress: (p) => { if (typeof p.text === 'string') lastText = p.text; row?.progress({ ...(p.text !== undefined && { text: p.text }), ...(p.value !== undefined && { fraction: fractionOf(p.value) }) }); }, signal: mine.ctl.signal,
        });
      } catch (e) {
        res = { started: true, updates: [], error: String(e?.message ?? e) };
      } finally {
        freeUi();
      }
      const updates = (res.updates ?? []).filter(([r, v]) => st.model.params[r] && String(st.values[r] ?? '') !== String(v));
      const ok = !res.lost && !res.canceled && !res.error;
      const report = (applied) => {
        const kt = (text) => (applied ? t('{text} Die bis dahin gesetzten Parameter wurden übernommen.', { text }) : text);
        const done = (state, text) => row?.finish({ state, text: state === 'done' && lastText ? lastText : text });
        if (res.lost) { const x = t('Die Verbindung zur Online-Sitzung ging verloren.'); done('error', kt(x)); fail(kt(x)); }
        else if (res.canceled) { done('cancelled', kt(t('Abgebrochen. Bereits gesendete Befehle sind ausgeführt.'))); say(kt(t('Online-Funktion „{name}“ abgebrochen. Bereits gesendete Befehle sind ausgeführt.', { name: shown })), 'note'); }
        else if (res.error) { const x = res.errorKey ? t(res.errorKey, res.errorParams) : res.error; done('error', kt(x)); fail(kt(x)); }
        else done('done', t('Abgeschlossen'));
      };
      if (!updates.length) { repaint(); report(false); return; }

      const changed = updates.map(([r]) => r);
      const applyTo = async (values, set) => {
        const before = st.model.calcs?.length ? calcSnapshot(st.model, values) : null;
        for (const [r, v] of updates) set(r, v);
        if (st.model.calcs?.length) await runCalculations(st.model, values, new Set(changed), set, { before });
      };
      const g = ctx.linkGuard;
      if (g?.has(st)) {
        let hidden = [];
        try {
          const copy = { ...st.values };
          await applyTo(copy, (r, nv) => setValue(st.model, copy, r, nv));
          hidden = g.hidden(st, copy);
        } catch { hidden = []; }
        if (hidden.length) {
          if (!(await g.confirm([{ st, hidden }]))) {
            repaint(true);
            report(false);
            if (ok) say(t('Die Parameter wurden nicht übernommen. Die Befehle an das Gerät sind bereits ausgeführt.'), 'note');
            return;
          }
          const saved = await g.commit(st, hidden, { label, hold: unhold, joinOp: runOp?.op, jump: { kind: 'params', ref: changed[0], area: jump.area } }, async () => {
            await applyTo(st.values, (r, nv) => setValue(st.model, st.values, r, nv));
            repaint();
          });
          report(saved !== false);
          return;
        }
      }
      const h = ctx.deviceUndo?.begin(st, { label, jump, ...(runOp && { mergeKey: runKey, keep: true }) });
      const job = applyTo(st.values, (r, nv) => { h?.touch([r]); setValue(st.model, st.values, r, nv); });
      h?.end(job);
      repaint();
      let applied = true;
      let jobError = '';
      try { await job; } catch (e) { applied = false; jobError = String(e?.message ?? e); } finally { repaint(); ctx.scheduleSave?.(st); }
      report(applied);
      if (jobError) fail(jobError);
    } catch (e) {
      fail(String(e?.message ?? e));
    } finally {
      freeUi();
      runs.delete(mine);
      runOp?.end();
      unhold?.();
      if (b) b.disabled = false;
    }
  }

  return { gate, run };
}
