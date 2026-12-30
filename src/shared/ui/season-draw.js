export const TONES = { light: ['#ffffff', '#f7fbfe', '#cfe1ef'], dark: ['#e9f0f5', '#d3dfe8', '#9fb4c3'] };
export function rng(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 16807 + 11) % 2147483647) / 2147483647); }
export function smooth(c, pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[i + 1];
    c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  c.lineTo(...pts.at(-1));
}
export function fill(c, y0, y1, tone) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, tone[0]); g.addColorStop(.55, tone[1]); g.addColorStop(1, tone[2]);
  c.save(); c.shadowColor = 'rgba(20,45,60,.4)'; c.shadowBlur = 2; c.shadowOffsetY = 1; c.fillStyle = g; c.fill(); c.restore();
}
export function cap(c, x, y, w, tone, { up, down, step, seed, over = 2 }) {
  const r = rng(seed), n = Math.max(3, Math.round(w / step)), x0 = x - over, x1 = x + w + over, top = [], bottom = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, px = x0 + (x1 - x0) * f, hump = Math.pow(Math.max(0, Math.sin(Math.PI * f)), .35);
    top.push([px, y - up * hump * (.65 + r() * .35)]);
    bottom.push([px, y + down * (i % 2 ? .75 + r() * .5 : .15 + r() * .3)]);
  }
  c.beginPath(); c.moveTo(x0, y); smooth(c, top); smooth(c, bottom.reverse()); c.closePath();
  fill(c, y - up, y + down, tone);
}
export const T = 6.2832;
export function shape(c, color, path, edge = 'rgba(20,45,30,.35)') { c.beginPath(); path(); c.closePath(); c.fillStyle = color; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = .7; c.stroke(); } }
export function gift(c, x, y, q, color, band) { const h = q * .78; shape(c, color, () => c.rect(x - q / 2, y - h, q, h)); c.fillStyle = band; c.fillRect(x - q * .09, y - h, q * .18, h); c.fillRect(x - q / 2, y - h * .62, q, h * .2); c.strokeStyle = band; c.lineWidth = q * .1; c.beginPath(); for (const d of [-1, 1]) { c.moveTo(x, y - h); c.bezierCurveTo(x + d * q * .1, y - h - q * .38, x + d * q * .5, y - h - q * .32, x, y - h); } c.stroke(); }
export function star(c, x, y, q, a = 0) { c.beginPath(); for (let n = 0; n < 10; n++) { const u = a - Math.PI / 2 + n * T / 10, v = n % 2 ? q * .42 : q; c.lineTo(x + Math.cos(u) * v, y + Math.sin(u) * v); } c.fill(); }
