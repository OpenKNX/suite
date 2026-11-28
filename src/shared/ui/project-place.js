import { splitProjectHash } from './routes.js';
import { isDevSel, rootOf } from './project-kit.js';

const MARKS = ['tableSel', 'lineSel', 'spaceSel', 'funcSel', 'tradeSel', 'gaSel', 'entrySel'];
const FRESH_MS = 2000;

export function createProjectPlace(sh) {
  const { ctx, P } = sh;
  const tabKey = (...a) => sh.tabKey(...a);
  const shownNow = () => { const d = P.data.get(P.active); return d?.project && (ctx.view === 'project' || (ctx.view === 'device' && ctx.S?.prj === P.active)) ? d : null; };
  let touched = [];

  const stateOf = (d, dev) => ctx.tabs.find((v) => v.key === tabKey(d.id, dev))?.state ?? null;
  const areaOf = (x, st) => (x.isLower ? st?.split : st);

  function placeOf(x) {
    const d = rootOf(x);
    const own = (k) => (Object.hasOwn(x, k) ? x[k] : null);
    const place = { pane: x.isLower ? 'lower' : 'upper', center: x.center ?? null, assocSel: own('assocSel'), assocGa: x.sel?.ga ?? null };
    for (const k of MARKS) place[k] = x[k] ?? null;
    if (isDevSel(x.sel) && x.sel.tunnel === undefined) {
      const a = areaOf(x, stateOf(d, x.sel.dev));
      if (a?.tab === 'coms' && typeof a.highlightCo === 'string') place.co = { dev: x.sel.dev, id: a.highlightCo, sel: Array.isArray(a.comSel) ? [...a.comSel] : [a.highlightCo] };
    }
    return place;
  }

  function noteLeave(x, { soft = false } = {}) {
    const l = P.leave;
    if (soft && l && l.from === location.hash && Date.now() - l.at < 300) return;
    const d = rootOf(x);
    if (!d?.project || P.active !== d.id) { P.leave = null; return; }
    P.leave = { place: placeOf(x), from: location.hash, at: Date.now() };
  }
  function navTakeLeave() {
    const l = P.leave;
    P.leave = null;
    return l && Date.now() - l.at < FRESH_MS ? l.place : null;
  }
  function navSnapshot() {
    const d = shownNow();
    if (!d) return null;
    return placeOf(d.lowerOpen && d.focus === 'lower' ? d.lower : d);
  }

  function keepOf(d, hash, pane) {
    const f = d.fullRoute;
    const sc = f && f.hash === hash ? f.scroll?.[pane] : null;
    return sc ? { tree: !!sc.tree, mid: !!sc.mid } : null;
  }

  function navPlace(place, hash, d = P.data.get(P.active), { keepScroll } = {}) {
    if (!d?.project || !place || typeof hash !== 'string') return;
    const sp = splitProjectHash(hash);
    const lower = place.pane === 'lower';
    const keep = keepScroll ?? keepOf(d, hash, lower ? 'lower' : 'upper');
    if (lower ? sp.lower === null : !(sp.main === `#/prj/${d.id}` || sp.main.startsWith(`#/prj/${d.id}/`))) return;
    if (place.co && typeof place.co.dev === 'string' && typeof place.co.id === 'string') {
      const st = stateOf(d, place.co.dev);
      const a = st?.model ? areaOf(lower ? d.lower : d, st) : null;
      if (a) { a.highlightCo = place.co.id; a.comSel = Array.isArray(place.co.sel) && place.co.sel.length ? [...place.co.sel] : [place.co.id]; a.revealCo = place.co.id; touched.push(a); }
    }
    const marks = {};
    for (const k of MARKS) if (typeof place[k] === 'string') marks[k] = place[k];
    if (lower) {
      d.lowerRestore = { center: place.center, assocSel: place.assocSel, assocGa: place.assocGa, marks, keepScroll: keep };
    } else {
      d.restoreMarks = { hash: sp.main, center: place.center, ...marks, ...(place.assocSel && place.assocGa && { assocWant: { ga: place.assocGa, key: place.assocSel } }) };
      if (!keep?.tree) d.centerSel = true;
      if (!keep?.mid) d.centerMid = true;
    }
  }
  function navPlaceDone() {
    for (const a of touched) a.revealCo = null;
    touched = [];
    const d = P.data.get(P.active);
    if (!d) return;
    d.restoreMarks = null; d.lowerRestore = null;
    for (const x of [d, d.lower]) {
      if (!x) continue;
      for (const k of ['centerSel', 'centerMid']) if (Object.hasOwn(x, k)) x[k] = false;
      if (Object.hasOwn(x, 'assocWant') && !x.assocsBusy) x.assocWant = null;
    }
  }

  return { placeOf, noteLeave, navTakeLeave, navSnapshot, navPlace, navPlaceDone };
}
