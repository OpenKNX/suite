import { N_ } from '../core/i18n.js';
import { singleLine } from '../core/format.js';
import { setAll, resolveAll } from '../core/multi-page.js';
import { runCalculations, validationsOf, validateChange, CalcRejected } from '../platform/sandbox.js';
import { calcSnapshot } from '../core/calc/plan.js';
import { setValue } from '../core/logic.js';
import * as i18n from './i18n.js';
import { tabDirection, isModifierKey } from './keys.js';

const FOCUSABLE = 'input:not([type=hidden]), select, textarea, button, [tabindex], a[href]';

export function createFocusTarget(doc) {
  const ac = new AbortController();
  const opts = { capture: true, signal: ac.signal };
  let record = null;
  const inDialog = (el) => !!el?.closest?.('dialog');

  const watched = new WeakSet();
  const onKey = (e) => {
    if (inDialog(e.target)) return;
    const dir = tabDirection(e);
    if (dir) {
      const a = doc.activeElement;
      record = a?.id ? { from: a.id, step: dir } : null;
    } else if (!isModifierKey(e)) record = null;
  };
  const onDown = (e) => {
    if (inDialog(e.target)) return;
    const t = e.target?.closest?.(FOCUSABLE);
    record = t?.id ? { to: t.id } : null;
  };
  function watch(host) {
    if (!host || watched.has(host)) return;
    watched.add(host);
    host.addEventListener('keydown', onKey, opts);
    host.addEventListener('mousedown', onDown, opts);
  }

  const byId = (id) => doc.getElementById(id);
  const tabbables = () => [...doc.querySelectorAll(FOCUSABLE)].filter((n) => !n.disabled && n.getAttribute('tabindex') !== '-1' && !n.closest('[hidden], dialog'));

  function apply() {
    const r = record;
    record = null;
    if (!r) return;
    let target = null;
    if (r.to) target = byId(r.to);
    else {
      const from = byId(r.from);
      const list = tabbables();
      const i = from ? list.indexOf(from) : -1;
      if (i >= 0) target = list[i + r.step] ?? null;
    }
    if (target && !target.disabled) target.focus({ preventScroll: true });
  }
  return { watch, apply, destroy: () => ac.abort() };
}

const CLICKABLE = 'button, input[type=checkbox], input[type=radio], label.ui-radio';

function clickTarget(target) {
  const t = target?.closest?.(CLICKABLE);
  return t?.matches('label.ui-radio') ? t.querySelector('input[type=radio]') : t;
}

export function clickKey(target) {
  const t = clickTarget(target);
  if (!t) return null;
  if (t.matches('.ui-updown-btn')) {
    const id = t.closest('.ui-updown')?.querySelector('input')?.id;
    return id ? `${t.classList.contains('ui-updown-up') ? 'up' : 'down'}:${id}` : null;
  }
  if (t.type === 'radio') {
    const g = t.closest('.ui-radio-group')?.id;
    return g ? `radio:${g}:${t.value}` : null;
  }
  if (t.dataset?.id && t.tagName === 'BUTTON') return `btn:${t.dataset.id}`;
  return t.id ? `id:${t.id}` : null;
}

const gesperrt = (el) => !!(el.disabled || el.closest('[disabled], .is-disabled, dialog'));

export function createClickRescue() {
  const ac = new AbortController();
  const opts = { capture: true, signal: ac.signal };
  const watched = new WeakSet();
  let down = null;

  const onDown = (host) => (e) => {
    down = null;
    if (e.button !== 0) return;
    const el = clickTarget(e.target);
    const key = clickKey(el);
    if (key && !gesperrt(el)) down = { el, key, host };
  };
  const onUp = (host) => (e) => {
    const d = down;
    down = null;
    if (!d || e.button !== 0 || d.host !== host || d.el.isConnected) return;
    const el = clickTarget(e.target);
    if (!el || el === d.el || gesperrt(el) || clickKey(el) !== d.key) return;
    el.click();
  };
  function watch(host) {
    if (!host || watched.has(host)) return;
    watched.add(host);
    host.addEventListener('mousedown', onDown(host), opts);
    host.addEventListener('mouseup', onUp(host), opts);
    const weg = () => { down = null; };
    host.addEventListener('mouseleave', weg, { signal: ac.signal });
    host.addEventListener('mouseenter', weg, { signal: ac.signal });
  }
  return { watch, destroy: () => ac.abort() };
}

export function createParamApply(ctx, deps) {
  const { redrawOf, recalc, orphaned, rejectValue, rejectOverflow, paintValidity, validityKey, inputSeq } = deps;
  const put = (st, rs, v) => { const ok = setAll(st.model, st.values, rs, v); ctx.syncModel?.(st); return ok; };
  const beforeCalc = (st) => (st.model.calcs?.length ? calcSnapshot(st.model, st.values) : null);

  function previewHidden(c) {
    const g = ctx.linkGuard;
    if (!g?.has(c.st)) return [];
    const { model } = c.st;
    const copy = { ...c.st.values };
    const before = beforeCalc(c.st);
    setAll(model, copy, c.rs, c.v);
    if (!model.calcs?.length) return g.hidden(c.st, copy);
    const done = () => g.hidden(c.st, copy);
    return runCalculations(model, copy, new Set(c.rs.filter((r) => model.params[r])), (r, nv) => setValue(model, copy, r, nv), { before }).then(done, done);
  }

  const overflowOf = (groups) => groups.find(({ st, rs, v }) => {
    if (!st.template || st.model.calcs?.length) return false;
    const copy = { ...st.values };
    setAll(st.model, copy, rs, v);
    return (ctx.newAllocatorErrors?.(st, copy).length ?? 0) > 0;
  })?.st ?? null;

  async function calcError(groups) {
    for (const { st, rs, v } of groups) {
      const { model } = st;
      if (!model.calcs?.length) continue;
      const copy = { ...st.values };
      const before = beforeCalc(st);
      setAll(model, copy, rs, v);
      try { await runCalculations(model, copy, new Set(rs.filter((r) => model.params[r])), (r, nv) => setValue(model, copy, r, nv), { before, strict: true }); }
      catch (e) { if (e instanceof CalcRejected) { return e; } }
      if (st.template && ctx.newAllocatorErrors?.(st, copy).length) return { overflow: st };
    }
    return null;
  }

  function guardLinks(changes, go, st) {
    const g = ctx.linkGuard;
    if (!g || !changes.some((c) => g.has(c.st))) return go(null);
    const decide = (lists) => {
      const hits = new Map();
      changes.forEach((c, i) => { if (lists[i].length) hits.set(c.st, lists[i]); });
      if (!hits.size) return go(null);
      return g.confirm([...hits].map(([s, hidden]) => ({ st: s, hidden }))).then((ok) => {
        if (!ok) { redrawOf(st, true); return false; }
        return go(hits);
      });
    };
    const pre = changes.map(previewHidden);
    return pre.some((p) => p?.then) ? Promise.all(pre).then(decide) : decide(pre);
  }

  function forParam(c) {
    const { st: stR, ref, refs, area: areaR, valuesList, stateList, cross, validated } = c;
    const undoInfo = () => ({
      label: refs.length > 1 ? { key: N_('{n} Parameter geändert'), params: { n: refs.length } } : { key: N_('Parameter „{name}“ geändert'), params: { name: singleLine(c.label()) } },
      mergeKey: `p:${refs.join(' ')}`,
      jump: { ref, area: areaR },
      refs,
    });
    const labelOf = (rs) => (rs.length > 1 ? { key: N_('{n} Parameter geändert'), params: { n: rs.length } } : { key: N_('Parameter „{name}“ geändert'), params: { name: singleLine(c.label()) } });
    const applyPlain = (st, v) => {
      const h = ctx.deviceUndo?.begin(st, undoInfo());
      let calc = null;
      try {
        const before = beforeCalc(st);
        put(st, refs, v);
        redrawOf(st);
        calc = recalc(refs, () => redrawOf(st), (r) => h?.touch([r]), st, before);
      } finally { h?.end(calc && st.model.calcs?.length ? calc : null); }
    };
    const applyLinked = (st, rs, v, hidden, lead) => ctx.linkGuard.commit(st, hidden, { label: labelOf(rs), jump: { kind: 'params', ref: rs[0], area: areaR } }, async () => {
      const before = beforeCalc(st);
      put(st, rs, v);
      if (st === lead) redrawOf(st); else ctx.onDeviceValuesChanged?.(st);
      await recalc(rs, st === lead ? () => redrawOf(st) : () => ctx.onDeviceValuesChanged?.(st), undefined, st, before);
    });
    const byStates = () => {
      const byState = new Map();
      refs.forEach((r, i) => { const s = stateList[i]; byState.set(s, [...(byState.get(s) ?? []), r]); });
      return byState;
    };
    const applyCross = (v, hits) => {
      const lead = stR;
      const runs = [];
      const linked = [];
      for (const [s, rs] of byStates()) {
        if (hits?.has(s)) { linked.push([s, rs]); continue; }
        const h = ctx.deviceUndo?.begin(s, { ...undoInfo(), mergeKey: `p:${rs.join(' ')}`, refs: rs, label: labelOf(rs) });
        const before = beforeCalc(s);
        put(s, rs, v);
        runs.push({ s, rs, h, before });
      }
      redrawOf(lead);
      for (const { s, rs, h, before } of runs) {
        const calc = recalc(rs, s === lead ? () => redrawOf(lead) : () => ctx.onDeviceValuesChanged?.(s), (r) => h?.touch([r]), s, before);
        h?.end(calc && s.model.calcs?.length ? calc : null);
        if (s !== lead) { ctx.onDeviceValuesChanged?.(s); ctx.scheduleSave?.(s); }
      }
      if (linked.length) return Promise.all(linked.map(([s, rs]) => applyLinked(s, rs, v, hits.get(s), lead))).then((r) => r.every(Boolean));
    };
    const apply = (v) => {
      const lead = stR;
      const groups = cross ? [...byStates()].map(([st, rs]) => ({ st, rs, v })) : [{ st: lead, rs: refs, v }];
      for (const g of groups) g.st.calcRejected = null;
      const over = overflowOf(groups);
      if (over) return rejectOverflow(over).then(() => false);
      const go = () => guardLinks(groups, (hits) => (cross ? applyCross(v, hits) : hits ? applyLinked(lead, refs, v, hits.get(lead), lead) : applyPlain(lead, v)), lead);
      if (!groups.some((g) => g.st.model.calcs?.length)) return go();
      return calcError(groups).then((err) => {
        if (err?.overflow) return rejectOverflow(err.overflow).then(() => false);
        if (!err) return go();
        for (const g of groups) { g.st.calcRejected = new Set(g.rs); redrawOf(g.st); }
        return false;
      });
    };
    const fitsAll = (v) => refs.length < 2 || !!resolveAll(stR.model, stR.values, refs, v, valuesList);
    const misfit = () => i18n.t('Der Wert ist für mindestens eine der markierten Seiten ungültig.');
    const applyChecked = (v) => { if (!fitsAll(v)) { rejectValue(misfit(), stR); return; } return apply(v); };
    const set = !validated ? applyChecked : async (v) => {
      const st = stR;
      const seqs = inputSeq.get(st) ?? inputSeq.set(st, new Map()).get(st);
      const seqKey = refs.join(' ');
      const mySeq = (seqs.get(seqKey) ?? 0) + 1;
      seqs.set(seqKey, mySeq);
      if (!fitsAll(v)) { await rejectValue(misfit(), st); return; }
      let res = { ok: true };
      const out = refs.length === 1 ? [v] : resolveAll(st.model, st.values, refs, v, valuesList) ?? refs.map(() => (typeof v === 'function' ? v(ref) : v));
      for (const [k, r] of refs.entries()) {
        if (!validationsOf(st.model, r).length) continue;
        res = await validateChange(st.model, valuesList?.[k] ?? st.values, r, out[k]);
        if (!res.ok) break;
      }
      if (orphaned(c.ctrl(), st)) return;
      if (seqs.get(seqKey) !== mySeq) return;
      if (!res.ok) { await rejectValue(res.message, st); return; }
      const applied = apply(v);
      if (applied?.then && (await applied) === false) return;
      st.validity ??= new Map();
      for (const r of refs) for (const x of validationsOf(st.model, r)) st.validity.set(validityKey(st, x), '');
      if (st === ctx.S) { paintValidity(); ctx.refreshProps?.(); }
    };

    function textLinks() {
      const base = stR.textLinkBase;
      stR.textLinkBase = null;
      if (!base || base.key !== undoInfo().mergeKey) return false;
      const typed = c.ctrl().value;
      const hidden = ctx.linkGuard.hidden(stR, stR.values, base.values);
      if (!hidden.length) return false;
      (async () => {
        let reset = false;
        try {
          const ok = await ctx.linkGuard.confirm([{ st: stR, hidden }]);
          stR.values = { ...base.values };
          reset = true;
          ctx.deviceUndo?.closeText(stR);
          if (ok) {
            try { await ctx.saveState?.(stR); } catch { }
            await applyLinked(stR, refs, typed, hidden, stR);
          } else {
            ctx.scheduleSave?.(stR);
            redrawOf(stR, true);
          }
        } catch (e) {
          stR.textLinkBase = base;
          if (reset) {
            stR.values = { ...base.values };
            ctx.deviceUndo?.openText(stR, undoInfo());
            put(stR, refs, typed);
            redrawOf(stR);
          } else if (stR !== ctx.S) redrawOf(stR);
          if (stR === ctx.S) ctx.setStatus?.(e?.message ?? String(e), true);
        }
        ctx.refreshProps?.();
      })();
      return true;
    }

    return { set, textLinks, undoInfo };
  }

  return { forParam };
}
