import { rng, T, shape } from './season-draw.js';

const LEAVES = ['#e8862e', '#d4502e', '#f2b632', '#b5642a', '#e06a3a'];
function leaf(c, s, color) {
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
  icon(c, b, dark, i) {
    const x = b.x + b.w * [.3, .5, .7][i % 3], y = b.y + 1;
    if (i % 3 === 0) { shape(c, '#f6ead2', () => { c.moveTo(x - 5, y); c.quadraticCurveTo(x - 3, y - 9, x - 4, y - 14); c.lineTo(x + 4, y - 14); c.quadraticCurveTo(x + 3, y - 9, x + 5, y); });
      shape(c, '#d8352a', () => { c.moveTo(x - 15, y - 12); c.bezierCurveTo(x - 13, y - 32, x + 13, y - 32, x + 15, y - 12); c.quadraticCurveTo(x, y - 8, x - 15, y - 12); });
      c.fillStyle = '#fff'; for (const [u, v, q] of [[-7, -16, 2.2], [1, -21, 2.6], [8, -15, 2]]) { c.beginPath(); c.arc(x + u, y + v, q, 0, T); c.fill(); }
    } else if (i % 3 === 1) { c.save(); c.translate(x, y - 11); c.rotate(.25);
      shape(c, '#c98a3a', () => { c.moveTo(-8, -3); c.quadraticCurveTo(-8, 9, 0, 13); c.quadraticCurveTo(8, 9, 8, -3); }); shape(c, '#7d5227', () => { c.moveTo(-10, -2); c.quadraticCurveTo(-8, -12, 0, -12); c.quadraticCurveTo(8, -12, 10, -2); c.quadraticCurveTo(0, 1, -10, -2); });
      c.strokeStyle = '#7d5227'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -11); c.lineTo(2, -16); c.stroke(); c.restore();
    } else { shape(c, '#7a3516', () => { c.moveTo(x - 12, y - 6); c.bezierCurveTo(x - 12, y - 18, x - 3, y - 17, x, y - 21); c.bezierCurveTo(x + 3, y - 17, x + 12, y - 18, x + 12, y - 6); c.quadraticCurveTo(x, y + 6, x - 12, y - 6); });
      shape(c, '#e3bd8c', () => c.ellipse(x, y - 3, 8, 3.2, 0, 0, T), null); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(x - 5, y - 12, 2, 3, .5, 0, T); c.fill(); }
    const r = rng(60 + i); for (const d of [-1, 1]) { c.save(); c.translate(x + d * 17, y - 3); c.rotate(d * (1 + r() * .5)); leaf(c, 6, LEAVES[(i + d + 5) % 5]); c.restore(); }
  },
};
