import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { fitTabTitles } from '../../shared/ui/tab-title-fit.js';

const HYSTERESIS = 8;
const EPS = 0.5;
const LINE_PX = 40;
const STAGES = ['is-nobadge', 'is-short', 'is-scroll'];

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

export function createReiterFit(bar, nav, { hysteresis = HYSTERESIS } = {}) {
  const ac = new AbortController();
  const { signal } = ac;
  let destroyed = false;
  let stage = 0;
  let needs = null;
  let follow = true;
  let shown = null;

  const prev = el('button', 'devices-tabs-scroll-btn is-prev', { type: 'button' }, el('span', 'mdi mdi-chevron-left', { 'aria-hidden': 'true' }));
  const next = el('button', 'devices-tabs-scroll-btn is-next', { type: 'button' }, el('span', 'mdi mdi-chevron-right', { 'aria-hidden': 'true' }));
  const box = el('div', 'devices-tabs-scroll', { hidden: true }, prev, next);
  for (const [b, text] of [[prev, t('Reiter nach links blättern')], [next, t('Reiter nach rechts blättern')]]) { b.title = text; b.setAttribute('aria-label', text); b.tabIndex = -1; }

  const tabs = () => [...nav.children];
  const setStage = (s) => {
    for (let i = 0; i < STAGES.length; i++) bar.classList.toggle(STAGES[i], s > i);
    box.hidden = s < 3;
  };

  const labelOf = (tab) => tab.children[1];
  function fitTitles() {
    const projectTabs = tabs().filter((b) => String(b.dataset.tab ?? '').startsWith('project:'));
    fitTabTitles(projectTabs, {
      box: labelOf, title: (box) => box, icon: (tab) => tab.children[0], placeholder: false,
      extra: (tab, cs) => {
        const badge = tab.querySelector('.tab-badge');
        return num(cs.borderLeftWidth) + num(cs.borderRightWidth) + (badge ? badge.getBoundingClientRect().width + num(cs.columnGap) : 0);
      },
    });
  }

  const widthOfTabs = () => tabs().reduce((sum, b) => sum + b.getBoundingClientRect().width, 0);
  function measure() {
    const keep = stage;
    const x = nav.scrollLeft;
    setStage(0);
    fitTitles();
    needs = [0, 1, 2].map((s) => { setStage(s); return Math.ceil(widthOfTabs()); });
    setStage(keep);
    if (keep === 3) nav.scrollLeft = x;
    mo?.takeRecords();
  }

  function space() {
    const cs = getComputedStyle(bar);
    const search = bar.querySelector(':scope > .search-box');
    const items = [...bar.children].filter((k) => k !== box && !k.hidden && getComputedStyle(k).display !== 'none').length;
    return bar.clientWidth - num(cs.paddingLeft) - num(cs.paddingRight) - (search ? num(getComputedStyle(search).minWidth) : 0) - num(cs.columnGap) * Math.max(0, items - 1);
  }

  function update() {
    if (destroyed) return;
    if (!bar.clientWidth) return;
    if (!needs) measure();
    const room = space();
    let target = 3;
    for (let s = 0; s < 3; s++) if (needs[s] <= room) { target = s; break; }
    let to = stage;
    if (target >= stage) to = target;
    else { for (let s = 0; s < stage; s++) if (needs[s] + hysteresis <= room) { to = s; break; } }
    if (to !== stage) { stage = to; setStage(stage); }
    sync();
    if (stage === 3 && follow) reveal();
  }

  function remeasure() {
    if (destroyed) return;
    needs = null;
    const key = nav.querySelector("button.active")?.dataset.tab ?? null;
    if (key !== shown) { shown = key; follow = true; }
    update();
  }

  const maxScroll = () => Math.max(0, nav.scrollWidth - nav.clientWidth);
  function sync() {
    const over = stage === 3;
    prev.disabled = !over || nav.scrollLeft <= EPS;
    next.disabled = !over || nav.scrollLeft >= maxScroll() - 1;
  }
  const span = (tab) => {
    const s = nav.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    const left = r.left - s.left + nav.scrollLeft;
    return { left, right: left + r.width };
  };
  function reveal(tab = nav.querySelector('button.active')) {
    if (!tab || stage !== 3) return;
    const { left, right } = span(tab);
    const w = nav.clientWidth;
    if (left < nav.scrollLeft - EPS) nav.scrollLeft = left;
    else if (right > nav.scrollLeft + w + EPS) nav.scrollLeft = Math.ceil(right - w);
    sync();
  }
  function scroll(dir) {
    if (stage !== 3) return;
    follow = false;
    const x = nav.scrollLeft;
    const w = nav.clientWidth;
    const list = tabs().map(span);
    if (dir < 0) {
      const hit = list.filter((s) => s.left < x - EPS).pop();
      nav.scrollLeft = hit ? Math.floor(hit.left) : 0;
    } else {
      const hit = list.find((s) => s.right > x + w + EPS);
      nav.scrollLeft = hit ? Math.ceil(hit.right - w) : maxScroll();
    }
    sync();
  }
  prev.addEventListener('click', () => scroll(-1), { signal });
  next.addEventListener('click', () => scroll(1), { signal });
  nav.addEventListener('wheel', (e) => {
    if (stage !== 3) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!d) return;
    e.preventDefault();
    follow = false;
    nav.scrollLeft += d * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? nav.clientWidth : 1);
    sync();
  }, { passive: false, signal });
  nav.addEventListener('scroll', sync, { signal });
  nav.addEventListener('focusin', (e) => { const b = e.target.closest?.('button[role=tab]'); if (b) reveal(b); }, { signal });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { update(); }) : null;
  ro?.observe(bar);
  const mo = typeof MutationObserver === 'function' ? new MutationObserver(() => remeasure()) : null;
  mo?.observe(nav, { childList: true, characterData: true, subtree: true });
  const onFonts = () => remeasure();
  document.fonts?.ready?.then(onFonts).catch(() => {});
  document.fonts?.addEventListener?.('loadingdone', onFonts);
  update();

  return {
    box, update, remeasure, reveal, scroll,
    stage: () => stage,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      ac.abort();
      ro?.disconnect();
      mo?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', onFonts);
      bar.classList.remove(...STAGES);
      box.remove();
    },
  };
}
