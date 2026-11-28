import { createNavHistory } from '../core/nav-history.js';
import { $ } from './dom.js';
import { navKeyOf } from './routes.js';
import { bindNavKeys } from './nav-keys.js';
import { onRegionChange, reapplyRegion, regionSnapshot, restoreRegion } from './region-mark.js';

export function replaceUrl(hash) {
  if (location.hash === hash) return;
  const api = globalThis.navigation?.updateCurrentEntry ? globalThis.navigation : null;
  let state;
  try { state = api?.currentEntry?.getState?.(); } catch { state = undefined; }
  history.replaceState(history.state, '', hash);
  if (api && state !== undefined) try { api.updateCurrentEntry({ state }); } catch { }
}

const KEY_MERGE_MS = 1000;
const NO_HISTORY = new Set(['prj']);

export function createNavControl(ctx) {
  const store = new Map();
  const none = createNavHistory();
  let lastKey = null;
  const keyFor = (hash) => navKeyOf(hash) ?? 'catalog';
  const slotOf = (hash) => {
    const k = keyFor(hash);
    const v = k.startsWith('prj:') ? ctx.navViewOf?.(hash) : undefined;
    return v ? `${k}|${v}` : k;
  };
  const frontKey = () => (navKeyOf(location.hash) ? slotOf(location.hash) : lastKey ?? 'catalog');
  const baseOf = (slot) => slot.split('|')[0];
  const historyOf = (key) => { if (NO_HISTORY.has(key)) return null; let h = store.get(key); if (!h) store.set(key, h = createNavHistory()); return h; };
  const front = () => store.get(frontKey()) ?? none;
  const nav = {
    keyOf: keyFor,
    slotOf,
    frontKey,
    of: (key) => {
      const direct = store.get(key);
      if (direct || !key.startsWith('prj:') || key.includes('|')) return direct ?? null;
      const v = ctx.navViewOf?.(`#/prj/${key.slice(4)}`);
      return (v && store.get(`${key}|${v}`)) || null;
    },
    keys: () => [...new Set([...store.keys()].map(baseOf))],
    slots: () => [...store.keys()],
    drop: (key) => { for (const k of [...store.keys()]) if (k === key || k.startsWith(`${key}|`)) store.delete(k); },
    dropView: (hash, viewId) => { store.delete(`${keyFor(hash)}|${viewId}`); },
    record: (hash, info) => historyOf(slotOf(hash))?.record(hash, info) ?? null,
    replace: (hash, info) => historyOf(slotOf(hash))?.replace(hash, info) ?? null,
    step: (dir) => front().step(dir),
    canBack: () => front().canBack(),
    canForward: () => front().canForward(),
    current: () => front().current(),
    mark: (extra) => front().mark(extra),
    entries: () => front().entries(),
    removeWhere: (pred) => { for (const h of store.values()) h.removeWhere(pred); },
  };
  let own = false;
  let ownKey = null;
  let seq = 0;
  let settled = '';
  let ownFocus = null;
  const ac = new AbortController();
  let hold = false;
  let busy = false;
  let settling = null;

  const api = globalThis.navigation?.addEventListener ? globalThis.navigation : null;
  const GUARD = 'okxNavGuard';
  const kindOf = (entry) => { try { return entry?.getState?.()?.[GUARD] ?? null; } catch { return null; } };
  const stateOf = (kind) => ({ [GUARD]: kind });

  function replaceTo(url) {
    busy = true;
    try { api.navigate(url, { history: 'replace', state: api.currentEntry?.getState?.() }); } finally { busy = false; }
  }

  function onGuardStep(e, kind) {
    const dir = kind === 'back' ? -1 : 1;
    if (e.cancelable) { e.preventDefault(); go(dir); return; }
    const midKey = api.currentEntry?.key;
    if (!midKey) return;
    hold = true;
    api.addEventListener('currententrychange', () => {
      const back = api.traverseTo(midKey);
      Promise.resolve(back.finished).catch(() => {}).then(() => setTimeout(() => { hold = false; go(dir); }, 0));
    }, { once: true, signal: ac.signal });
  }

  api?.addEventListener('navigate', (e) => {
    if (busy) return;
    if (e.navigationType === 'traverse') {
      const kind = kindOf(api.entries?.().find((x) => x.key === e.destination?.key));
      if (kind === 'back' || kind === 'fwd') onGuardStep(e, kind);
      return;
    }
    if (e.navigationType === 'push' && e.hashChange && e.cancelable && e.destination?.sameDocument !== false) {
      e.preventDefault();
      const url = e.destination.url;
      if (settling) settling.then(() => replaceTo(url));
      else replaceTo(url);
    }
  }, { signal: ac.signal });

  function ensureGuards() {
    if (!api || settling || hold) return;
    const cur = api.currentEntry;
    if (!cur) return;
    const list = api.entries();
    const kind = kindOf(cur);
    if (kind === 'back' || kind === 'fwd') return;
    const hasBack = kind === 'mid' && kindOf(list[cur.index - 1]) === 'back';
    const hasFwd = kind === 'mid' && kindOf(list[cur.index + 1]) === 'fwd';
    if (hasBack && hasFwd) return;
    const push = (k) => { history.pushState(history.state, '', location.href); api.updateCurrentEntry({ state: stateOf(k) }); };
    let midKey;
    busy = true;
    try {
      if (hasBack) midKey = cur.key;
      else {
        api.updateCurrentEntry({ state: stateOf('back') });
        push('mid');
        midKey = api.currentEntry.key;
      }
      push('fwd');
    } catch { return; } finally { busy = false; }
    settling = Promise.resolve(api.traverseTo(midKey).finished).catch(() => {}).then(() => { settling = null; });
  }
  let guardTimer = 0;
  const planGuards = () => { if (!guardTimer) guardTimer = setTimeout(() => { guardTimer = 0; ensureGuards(); }, 0); };
  if (api) for (const type of ['pointerdown', 'keydown']) addEventListener(type, planGuards, { capture: true, signal: ac.signal });

  function leaveAndRestore(from, to, noSnap = false) {
    const here = noSnap ? null : ctx.navSnapshot?.();
    if (here && from) from.place = here;
    if (to?.place) ctx.navPlace?.(to.place, to.hash);
  }

  function pendingStep(key) {
    const step = ctx.navStep;
    if (!step || step.own || NO_HISTORY.has(key) || location.hash !== settled || slotOf(location.hash) !== key) return false;
    return store.get(key)?.current()?.hash !== location.hash && !!store.get(key)?.current();
  }

  function updateButtons() {
    const back = $('#nav-back');
    const fwd = $('#nav-forward');
    if (back) back.disabled = !nav.canBack() && !pendingStep(frontKey());
    if (fwd) fwd.disabled = !nav.canForward() || pendingStep(frontKey());
  }

  function begin() {
    const step = { seq: ++seq, own, key: own ? ownKey : null, from: lastKey, focus: own ? ownFocus : null, start: location.hash, keyed: !!ctx.navKeyStep?.() };
    own = false;
    ownKey = null;
    ownFocus = null;
    settled = location.hash;
    const left = ctx.navTakeLeave?.() ?? null;
    step.leave = !step.own ? left : null;
    ctx.navStep = step;
    updateButtons();
    return step;
  }

  function settle(hash) { settled = hash; }

  const catalogDevice = () => ctx.view === 'device' && ctx.S && !ctx.S.prj && !!ctx.splitShown?.();
  const focusNow = () => ctx.navFocus?.() ?? (catalogDevice() && ctx.activeArea?.() === 'split' ? 'split' : undefined);
  function applyFocus(f) {
    if (/^#\/prj(\/|$)/.test(location.hash)) ctx.navFocusPane?.(f);
    else if (catalogDevice() && /^#\/p\//.test(location.hash)) ctx.setActiveArea?.(f === 'split' ? 'split' : 'main');
  }

  function end(step, hash) {
    if (location.hash === settled) {
      const h = hash ?? location.hash;
      const key = slotOf(h);
      const H = historyOf(key);
      if (!H) { }
      else if (step.own && step.key === key) { if (H.current() && H.current().hash !== h) H.mark({ hash: h }); }
      else if (key !== step.from && H.current()?.hash === h) { }
      else if (key !== step.from && step.from && baseOf(key) === baseOf(step.from) && H.current()) H.mark({ hash: h });
      else {
        reapplyRegion();
        const prev = H.current();
        if (step.keyed && prev?.key && !H.canForward() && Date.now() - prev.at < KEY_MERGE_MS) H.replace(h, { focus: focusNow(), region: regionSnapshot(), key: true, at: Date.now() });
        else {
          H.record(h, { focus: focusNow(), region: regionSnapshot(), ...(step.keyed && { key: true, at: Date.now() }) });
          if (step.leave && prev && H.current() !== prev && key === step.from) prev.place = step.leave;
        }
      }
      lastKey = key;
      if (step.focus) applyFocus(step.focus);
      if (step.own) restoreRegion(H?.current()?.region);
    }
    if (step.own && step.seq === seq) ctx.navPlaceDone?.();
    if (ctx.navStep === step) ctx.navStep = null;
    updateButtons();
  }

  const REGION_WAIT_MS = 300;
  let regionTimer = 0;
  function checkRegionStep(cur) {
    regionTimer = 0;
    if (ctx.isRouting?.() || own) { regionTimer = setTimeout(() => checkRegionStep(cur), REGION_WAIT_MS); return; }
    if (!cur || nav.current() !== cur || location.hash !== cur.hash) return;
    const region = regionSnapshot();
    if (JSON.stringify(region ?? null) === JSON.stringify(cur.region ?? null)) return;
    nav.record(location.hash, { focus: focusNow(), region });
    updateButtons();
  }
  const offRegion = onRegionChange(() => {
    clearTimeout(regionTimer);
    const cur = nav.current();
    regionTimer = setTimeout(() => checkRegionStep(cur), REGION_WAIT_MS);
  });

  function go(d) {
    const key = frontKey();
    if (pendingStep(key)) {
      if (d > 0) return;
      reapplyRegion();
      historyOf(key)?.record(location.hash, { focus: focusNow(), region: regionSnapshot() });
    }
    const r = store.get(key)?.step(d);
    if (!r) return;
    leaveAndRestore(r.from, r.entry, own || !!ctx.isRouting?.());
    own = true;
    ownKey = key;
    ownFocus = r.focus ?? 'upper';
    updateButtons();
    if (location.hash === r.entry.hash) ctx.route(); else location.hash = r.entry.hash;
  }

  bindNavKeys({ go, signal: ac.signal });

  return { nav, begin, end, settle, holdRoute: () => hold, goBack: () => go(-1), goForward: () => go(1), updateButtons, destroy: () => { clearTimeout(regionTimer); clearTimeout(guardTimer); guardTimer = 0; offRegion(); ac.abort(); } };
}
