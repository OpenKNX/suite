import { rng, T, shape } from './season-draw.js';

const HEARTS = ['#ff4d6d', '#ff8fab', '#ffc2d1', '#e63956'];
function heart(c, x, y, s, color, tilt = 0, edge = null) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  shape(c, color, () => { c.moveTo(0, s * .9); c.bezierCurveTo(-s * 1.5, -s * .1, -s * .8, -s * 1.2, 0, -s * .4); c.bezierCurveTo(s * .8, -s * 1.2, s * 1.5, -s * .1, 0, s * .9); }, edge); c.restore();
}

export const valentine = {
  flakes: .45, speed: -.7, alpha: () => .85,
  draw(c, f, k) { heart(c, 0, 0, f.s * (k ? 1.7 : 2.6), HEARTS[f.i % 4], Math.sin(f.p) * .3); },
  floor(c, w, y, k) {
    const r = rng(14), s = k ? 3.6 : 9, n = Math.round(w / s * .9);
    for (let row = 0; row < 2; row++) for (let i = 0; i <= n; i++) heart(c, (i + r() * .8) / n * w, y - s * (row ? .3 : .9) * (.6 + r() * .6), s * (.6 + r() * .4), HEARTS[Math.floor(r() * 4)], (r() - .5) * 1.2, 'rgba(120,10,40,.25)');
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .34), cx = b.x + b.w / 2, cy = b.y + b.h * .5, a = -.5, cos = Math.cos(a), half = b.w / 2 / cos, L = half + 26 * s, inn = half - 15 * s, lw = Math.max(1.3, 4 * s);
    c.save(); c.translate(cx, cy); c.rotate(a); c.lineCap = 'butt';
    const shaft = (u, v) => { for (const [col, w] of [['rgba(90,50,0,.55)', lw + 1.2], ['#e9b95c', lw]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(u, 0); c.lineTo(v, 0); c.stroke(); } };
    shaft(half, L - 8 * s); c.restore();
    c.clearRect(b.x, b.y, b.w, b.h);
    c.save(); c.translate(cx, cy); c.rotate(a);
    shape(c, '#ff4d6d', () => { c.moveTo(L + 6 * s, 0); c.lineTo(L - 12 * s, -10 * s); c.lineTo(L - 8 * s, 0); c.lineTo(L - 12 * s, 10 * s); }, 'rgba(110,0,30,.6)');
    c.fillStyle = 'rgba(40,20,10,.55)'; c.beginPath(); c.ellipse(-inn, 0, 3 * s, 5.5 * s, 0, 0, T); c.fill();
    shaft(-L, -inn);
    for (const d of [-1, 1]) for (let k = 0; k < 3; k++) { const u = -L + (k * 6 - 2) * s; shape(c, k % 2 ? '#ffffff' : '#ff4d6d', () => { c.moveTo(u + 7 * s, 0); c.lineTo(u + 12 * s, 0); c.lineTo(u + 4 * s, d * 10 * s); c.lineTo(u - 1 * s, d * 10 * s); }, 'rgba(110,0,30,.45)'); }
    c.restore();
    heart(c, b.x + b.w * .22, b.y - 5 * s, 11 * s, '#ff4d6d', -.2, 'rgba(120,10,40,.5)'); heart(c, b.x + b.w * .42, b.y - 9 * s, 6.5 * s, '#ffc2d1', .25, 'rgba(120,10,40,.4)');
  },
  icon(c, b, dark, i) { const x = b.x + b.w * [.3, .5, .7][i % 3], y = b.y - 7; heart(c, x + 11, y + 2, 6, '#ffc2d1', .3, 'rgba(120,10,40,.35)'); heart(c, x - 3, y - 2, 11, HEARTS[(i * 3) % 4], -.15, 'rgba(120,10,40,.45)'); },
};
