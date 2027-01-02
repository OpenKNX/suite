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
export function glow(c, x, y, R) { const g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(255,190,70,.75)'); g.addColorStop(1, 'rgba(255,150,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, R, 0, T); c.fill(); }
export const fit = (w, y) => Math.max(.45, Math.min(1, w / 1500, y / 700));
const ROW = 375;
export const side = (w, y, f, half = 0) => { const z = fit(w, y); return f < .5 ? Math.max(half * .3, Math.min(w * f * (.35 + .65 * z), w / 2 - ROW - half)) : Math.min(w - half * .3, Math.max(w - w * (1 - f) * (.45 + .55 * z), w / 2 + ROW + half)); };

const INK = 'rgba(40,25,50,.5)';
export const RIM = 'rgba(255,255,255,.65)';
export function pic(c, x, y, draw) {
  c.save(); c.translate(x, y); c.lineCap = c.lineJoin = 'round';
  const f = (col, d, edge = INK, w = .9) => { const q = new Path2D(d); if (col) { c.fillStyle = col; c.fill(q); } if (edge) { c.strokeStyle = edge; c.lineWidth = w; c.stroke(q); } };
  const o = (col, u, v, a, b = a, t = 0, edge = INK) => { c.beginPath(); c.ellipse(u, v, a, b, t, 0, T); c.fillStyle = col; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = .9; c.stroke(); } };
  const l = (col, d, w = 1.6) => { c.strokeStyle = col; c.lineWidth = w; c.stroke(new Path2D(d)); };
  draw(f, o, l); c.restore();
}
export const eyes = (o, u, v, q = 1.2, dx = 3) => { for (const d of [-1, 1]) o('#23202e', u + d * dx, v, q, q, 0, null); };
export const atIcon = (motif) => (c, b) => motif(c, b.x + b.w / 2, b.y + 1);
export const snowIcon = (n, tone, motif, { dim = false } = {}) => (c, b, dark) => {
  cap(c, b.x, b.y, b.w, tone(dark), { up: 6, down: 7, step: 10, seed: 21 + n * 13 });
  c.save();
  if (dim && dark) c.filter = 'brightness(.86)';
  motif(c, b.x + b.w / 2, b.y - 3);
  c.restore();
};
export function shuffled(n, random) {
  const list = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const m = Math.floor(random() * (i + 1)); [list[i], list[m]] = [list[m], list[i]]; }
  return list;
}
