import { el } from './dom.js';
import { t } from './i18n.js';

const EPS = 0.5;
const LINE_PX = 40;
const DRAG_PX = 5;
const EDGE_PX = 28;
const EDGE_STEP = 14;
const EDGE_MS = 40;
const GAP_PX = 6;

export function createTabScroller(host, { onMove = null } = {}) {
  const ac = new AbortController();
  const { signal } = ac;
  const strip = el('div', 'shell-tabs-strip');
  const prev = el('button', 'shell-tabs-scroll-btn is-prev', { type: 'button' }, el('span', 'mdi mdi-chevron-left', { 'aria-hidden': 'true' }));
  const next = el('button', 'shell-tabs-scroll-btn is-next', { type: 'button' }, el('span', 'mdi mdi-chevron-right', { 'aria-hidden': 'true' }));
  const box = el('div', 'shell-tabs-scroll', { hidden: true }, prev, next);
  let fixedEls = [];
  const labels = () => {
    for (const [b, text] of [[prev, t('Reiter nach links blättern')], [next, t('Reiter nach rechts blättern')]]) {
      b.title = text;
      b.setAttribute('aria-label', text);
    }
  };
  labels();
  host.replaceChildren(strip, box);

  let follow = true;
  let destroyed = false;
  let shown = null;

  const span = (tab) => {
    const s = strip.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    const left = r.left - s.left + strip.scrollLeft;
    return { left, right: left + r.width };
  };
  const tabs = () => [...strip.children];
  const maxScroll = () => Math.max(0, strip.scrollWidth - strip.clientWidth);

  function update(x = strip.scrollLeft) {
    if (destroyed) return;
    box.hidden = true;
    const all = [...tabs().filter((c) => !fixedEls.includes(c)), ...fixedEls];
    const need = all.reduce((sum, c) => sum + c.getBoundingClientRect().width + GAP_PX, 0);
    const avail = host.getBoundingClientRect().width;
    const over = all.length > 0 && avail > 0 && need > avail + EPS;
    for (const f of fixedEls) {
      if (over && f.parentElement !== strip) strip.append(f);
      else if (!over && f.parentElement !== host) host.append(f);
    }
    box.hidden = !over;
    host.classList.toggle('is-overflow', over);
    box.style.marginRight = '';
    if (over) {
      const right = box.getBoundingClientRect().right;
      const frac = right - Math.floor(right);
      box.style.marginRight = `${GAP_PX + (frac > 0.001 ? frac : 0)}px`;
    }
    strip.scrollLeft = over ? x : 0;
    sync();
  }

  function sync() {
    const over = !box.hidden;
    prev.disabled = !over || strip.scrollLeft <= EPS;
    next.disabled = !over || strip.scrollLeft >= maxScroll() - 1;
  }

  function reveal(tab = strip.querySelector('.active')) {
    if (!tab || box.hidden) return;
    const { left, right } = span(tab);
    const w = strip.clientWidth;
    if (left < strip.scrollLeft - EPS) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + w + EPS) strip.scrollLeft = Math.ceil(right - w);
    sync();
  }

  function scroll(dir) {
    if (box.hidden) return;
    follow = false;
    const x = strip.scrollLeft;
    const w = strip.clientWidth;
    const list = tabs().map(span);
    if (dir < 0) {
      const hit = list.filter((s) => s.left < x - EPS).pop();
      strip.scrollLeft = hit ? Math.floor(hit.left) : 0;
    } else {
      const hit = list.find((s) => s.right > x + w + EPS);
      strip.scrollLeft = hit ? Math.ceil(hit.right - w) : maxScroll();
    }
    sync();
  }

  prev.addEventListener('click', () => scroll(-1), { signal });
  next.addEventListener('click', () => scroll(1), { signal });
  strip.addEventListener('wheel', (e) => {
    if (box.hidden) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!d) return;
    e.preventDefault();
    follow = false;
    strip.scrollLeft += d * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? strip.clientWidth : 1);
    sync();
  }, { passive: false, signal });
  strip.addEventListener('scroll', sync, { signal });

  let drag = null;
  let justDragged = false;
  const MARKS = ['is-dragging', 'drop-before', 'drop-after'];
  const clearMarks = () => { for (const c of tabs()) c.classList.remove(...MARKS); };

  function endDrag(drop) {
    const d = drag;
    if (!d) return;
    drag = null;
    d.ac.abort();
    clearInterval(d.timer);
    host.classList.remove('is-tab-dragging');
    clearMarks();
    if (d.active) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 0);
      if (drop && d.target) onMove?.({ group: d.group, id: d.id }, { group: d.target.dataset.dragGroup, id: d.target.dataset.dragId }, d.before);
    }
  }

  function aim(d, x) {
    const peers = tabs().filter((c) => c !== d.tab && c.dataset.dragGroup === d.group);
    d.target = null;
    for (const c of peers) {
      const r = c.getBoundingClientRect();
      if (x < r.left + r.width / 2) { d.target = c; d.before = true; break; }
    }
    if (!d.target && peers.length) { d.target = peers[peers.length - 1]; d.before = false; }
    clearMarks();
    d.tab.classList.add('is-dragging');
    d.target?.classList.add(d.before ? 'drop-before' : 'drop-after');
  }

  function onPointerMove(e) {
    const d = drag;
    if (!d) return;
    d.lastX = e.clientX;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_PX) return;
      d.active = true;
      host.classList.add('is-tab-dragging');
      d.timer = setInterval(() => {
        if (box.hidden) return;
        const s = strip.getBoundingClientRect();
        const dx = d.lastX < s.left + EDGE_PX ? -EDGE_STEP : d.lastX > s.right - EDGE_PX ? EDGE_STEP : 0;
        if (!dx) return;
        follow = false;
        strip.scrollLeft += dx;
        sync();
        aim(d, d.lastX);
      }, EDGE_MS);
    }
    aim(d, e.clientX);
  }

  strip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    const tab = e.target.closest?.('.shell-tab');
    if (!tab || !tab.dataset.dragGroup || e.target.closest('.shell-tab-close')) return;
    const ac2 = new AbortController();
    drag = { tab, x: e.clientX, y: e.clientY, lastX: e.clientX, active: false, target: null, before: true, ac: ac2, timer: 0, group: tab.dataset.dragGroup, id: tab.dataset.dragId };
    const o = { signal: ac2.signal };
    document.addEventListener('pointermove', onPointerMove, o);
    document.addEventListener('pointerup', () => endDrag(true), o);
    document.addEventListener('pointercancel', () => endDrag(false), o);
    document.addEventListener('keydown', (k) => {
      if (k.key !== 'Escape') return;
      k.preventDefault();
      k.stopPropagation();
      endDrag(false);
    }, { ...o, capture: true });
  }, { signal });
  strip.addEventListener('click', (e) => {
    if (!justDragged) return;
    justDragged = false;
    e.stopPropagation();
    e.preventDefault();
  }, { capture: true, signal });

  const order = () => [...tabs().filter((c) => !fixedEls.includes(c)), ...fixedEls];
  const tabKey = (tab) => (tab.dataset.dragGroup ? `${tab.dataset.dragGroup}:${tab.dataset.dragId}`
    : ([...tab.classList].find((c) => /^is-(home|catalog|diagnostics|settings)$/.test(c)) ?? tab.title));
  function stops(stop = null) {
    const all = order();
    const one = (stop && all.includes(stop) ? stop : null) ?? all.find((c) => c.classList.contains('active')) ?? all[0];
    for (const c of all) c.tabIndex = c === one ? 0 : -1;
  }
  const focusedTab = () => {
    const a = host.ownerDocument.activeElement;
    const c = a && host.contains(a) ? a.closest?.('.shell-tab') : null;
    return c && order().includes(c) ? c : null;
  };
  host.addEventListener('focusin', (e) => {
    const c = e.target.closest?.('.shell-tab');
    if (c && order().includes(c)) stops(c);
  }, { signal });
  host.addEventListener('keydown', (e) => {
    const cur = e.target;
    if (!cur.classList?.contains('shell-tab') || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const all = order();
    const i = all.indexOf(cur);
    if (i < 0) return;
    let to = null;
    if (e.key === 'ArrowRight') to = all[(i + 1) % all.length];
    else if (e.key === 'ArrowLeft') to = all[(i - 1 + all.length) % all.length];
    else if (e.key === 'Home') to = all[0];
    else if (e.key === 'End') to = all.at(-1);
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cur.click(); return; }
    if (!to) return;
    e.preventDefault();
    follow = false;
    to.focus({ preventScroll: true });
    reveal(to);
  }, { signal });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    update();
    if (follow) reveal();
  }) : null;
  ro?.observe(strip);

  function render(list, fixed = []) {
    if (destroyed) return;
    endDrag(false);
    const x = strip.scrollLeft;
    const hadFocus = focusedTab();
    const focusKey = hadFocus ? tabKey(hadFocus) : null;
    strip.replaceChildren(...list);
    for (const f of fixedEls) f.remove();
    fixedEls = [...fixed];
    host.append(...fixedEls);
    labels();
    if (ro) { ro.disconnect(); ro.observe(strip); ro.observe(host); for (const tab of [...list, ...fixedEls]) ro.observe(tab); }
    const every = [...list, ...fixedEls];
    const active = every.findIndex((x) => x.classList.contains('active'));
    const sig = `${active}|${every[active]?.title ?? ''}`;
    if (sig !== shown) { shown = sig; follow = true; }
    update(x);
    if (follow) reveal();
    const back = focusKey === null ? null : (every.find((c) => tabKey(c) === focusKey) ?? every[active] ?? every[0]);
    stops(back);
    if (back) back.focus({ preventScroll: true });
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    endDrag(false);
    ac.abort();
    ro?.disconnect();
    host.classList.remove('is-overflow');
    host.replaceChildren();
  }

  return { strip, prev, next, render, scroll, reveal, update, destroy };
}
