import { T, rng } from './season-draw.js';
import { snow } from './season-art-snow.js';
import { valentine } from './season-art-valentine.js';
import { carnival } from './season-art-carnival.js';
import { easter } from './season-art-easter.js';
import { autumn } from './season-art-autumn.js';
import { halloween } from './season-art-halloween.js';
import { nicholas } from './season-art-nicholas.js';
import { christmas } from './season-art-christmas.js';
import { newyear } from './season-art-newyear.js';

const ART = { snow, valentine, carnival, easter, autumn, halloween, nicholas, christmas, newyear };
const FRAME_MS = 50;
const NAME_GAP = 34;
const DIM = 'brightness(.82) saturate(.9)';

export function mountSeasonLayers(host, season, { flakes, size, speed, floorOn = null, logo = null, icon = null, icons = null, order = null, small = false, stack = false }) {
  const doc = host.ownerDocument, win = doc.defaultView, art = ART[season];
  const ac = new AbortController(), { signal } = ac;
  const stacked = stack ? { position: host.style.position, zIndex: host.style.zIndex } : null;
  if (stack) Object.assign(host.style, { position: 'relative', zIndex: '0' });
  const layer = (name, z) => {
    const el = doc.createElement('canvas');
    el.setAttribute('aria-hidden', 'true');
    el.dataset.season = season;
    el.dataset.layer = name;
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: z });
    host.append(el);
    return el;
  };
  const floor = layer('floor', '-1'), back = layer('flakes', '-1'), front = layer('front', '5');
  const still = win.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  const r = rng(7), list = Array.from({ length: flakes }, (_, i) => ({ i, x: r(), y: r(), s: size[0] + r() * (size[1] - size[0]), v: .6 + r() * .8, p: r() * T }));
  const isDark = () => doc.documentElement.dataset.theme === 'dark';
  let W = 0, H = 0, ratio = 0, timer = 0, last = 0, seen = true, moving = 0, frame = 0;

  function clear(el) {
    const dpr = win.devicePixelRatio || 1, w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    const c = el.getContext('2d');
    if (!c) return null;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    return c;
  }
  function drawFront() {
    const c = clear(front);
    if (!c) return;
    const box = host.getBoundingClientRect(), dark = isDark();
    const each = (sel, draw) => sel && host.querySelectorAll(sel).forEach((el, i) => {
      const b = el.getBoundingClientRect();
      if (!b.width) return;
      c.save();
      draw(c, { x: b.left - box.left, y: b.top - box.top, w: b.width, h: b.height }, dark, i);
      c.restore();
    });
    each(logo, art.logo);
    const motifs = icons?.[season];
    if (motifs) each(icon, (ctx, b, night, i) => motifs[order[i % motifs.length]](ctx, b, night));
  }
  function drawFlakes(dt) {
    const c = clear(back);
    if (!c || H < 1) return;
    const dark = isDark(), n = Math.round(flakes * art.flakes);
    for (const f of list.slice(0, n)) {
      f.y += f.v * speed * art.speed * dt / H;
      f.p += dt;
      if (f.y > 1.03) { f.y = -.03; f.x = Math.random(); } else if (f.y < -.03) { f.y = 1.03; f.x = Math.random(); }
      c.save();
      c.globalAlpha = art.alpha(dark) * (dark && !art.tones ? .8 : 1) + (art.tones ? .4 * (f.s - size[0]) / (size[1] - size[0]) : 0);
      const pos = art.at?.(f, small) ?? f;
      c.translate(pos.x * W + (pos === f ? Math.sin(f.p) * 6 : 0), pos.y * H);
      art.draw(c, f, small, dark);
      c.restore();
    }
  }
  function drawStatic() {
    ratio = win.devicePixelRatio;
    floor.style.filter = front.style.filter = isDark() && !art.tones ? DIM : '';
    const box = host.getBoundingClientRect();
    W = box.width; H = box.height;
    const c = clear(floor);
    if (c && W >= 1 && H >= 1) {
      const base = floorOn ? host.querySelector(floorOn) : null;
      c.save();
      const name = small ? host.querySelector('.shell-logo') : null;
      art.floor(c, W, base ? base.getBoundingClientRect().top - box.top : H, small, isDark(), name ? Math.round(name.getBoundingClientRect().right - box.left) + NAME_GAP : 0);
      c.restore();
    }
    drawFront();
    drawFlakes(0);
    run();
  }
  const tick = () => {
    const now = win.performance.now();
    if (win.devicePixelRatio !== ratio) drawStatic();
    drawFlakes(Math.min(.1, (now - last) / 1000));
    last = now;
  };
  function run() {
    const go = !signal.aborted && seen && !doc.hidden && !still?.matches;
    if (go && !timer) { last = win.performance.now(); timer = win.setInterval(tick, FRAME_MS); }
    if (!go && timer) { win.clearInterval(timer); timer = 0; }
  }
  const follow = () => { drawFront(); frame = moving > 0 ? win.requestAnimationFrame(follow) : 0; };
  host.addEventListener('transitionrun', (e) => { if (e.propertyName === 'transform' && moving++ === 0) follow(); }, { signal });
  for (const type of ['transitionend', 'transitioncancel']) {
    host.addEventListener(type, (e) => { if (e.propertyName === 'transform') { moving = Math.max(0, moving - 1); drawFront(); } }, { signal });
  }
  doc.addEventListener('visibilitychange', run, { signal });
  still?.addEventListener?.('change', run, { signal });
  const resizes = win.ResizeObserver ? new win.ResizeObserver(drawStatic) : null;
  resizes?.observe(host);
  const themes = new win.MutationObserver(drawStatic);
  themes.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const views = win.IntersectionObserver ? new win.IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }) : null;
  views?.observe(host);
  drawStatic();

  return {
    destroy() {
      if (signal.aborted) return;
      ac.abort();
      resizes?.disconnect();
      themes.disconnect();
      views?.disconnect();
      run();
      if (frame) win.cancelAnimationFrame(frame);
      floor.remove(); back.remove(); front.remove();
      if (!stacked) return;
      Object.assign(host.style, stacked);
      if (!host.getAttribute('style')) host.removeAttribute('style');
    },
  };
}
