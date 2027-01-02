import { rng, T, shape } from './season-draw.js';

export const LEAVES = ['#e8862e', '#d4502e', '#f2b632', '#b5642a', '#e06a3a'];
export function leaf(c, s, color) {
  shape(c, color, () => { c.moveTo(0, -s); c.quadraticCurveTo(s * .95, -s * .3, 0, s); c.quadraticCurveTo(-s * .95, -s * .3, 0, -s); }, null);
  c.strokeStyle = 'rgba(80,35,0,.45)'; c.lineWidth = Math.max(.5, s * .12); c.beginPath(); c.moveTo(0, -s * .7); c.lineTo(0, s * 1.35); c.stroke();
}
function leafPile(c, x0, x1, y, h, s, r, arch = false) {
  const n = Math.round((x1 - x0) / s * 1.6);
  for (let row = 0; row < 3; row++) for (let i = 0; i <= n; i++) {
    const f = (i + r() * .8) / (n + .8), top = arch ? Math.sin(Math.PI * f) : 1;
    c.save(); c.translate(x0 + (x1 - x0) * f, y - h * (1 - row / 2.4) * top * (.6 + r() * .4)); c.rotate(r() * T); leaf(c, s * (.75 + r() * .4), LEAVES[Math.floor(r() * 5)]); c.restore();
  }
}

export const autumn = {
  flakes: .5, speed: .9, alpha: () => .95,
  draw(c, f) { c.rotate(Math.sin(f.p * 1.3) * 1.2 + f.i); leaf(c, f.s * 2.1, LEAVES[f.i % 5]); },
  floor(c, w, y, k) { leafPile(c, 0, w, y, k ? 6 : 15, k ? 3.6 : 8, rng(17)); },
  logo(c, b) { const s = b.w / 84; leafPile(c, b.x, b.x + b.w, b.y + 2 * s, Math.max(5, 15 * s), Math.max(2.4, 7 * s), rng(23), true); },
};
