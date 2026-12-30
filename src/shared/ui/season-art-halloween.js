import { rng, T, shape } from './season-draw.js';

function pumpkin(c, x, y, w, glow = true) {
  const h = w * .78; c.save(); c.translate(x, y - h / 2);
  shape(c, '#5f8a2c', () => c.roundRect(-w * .06, -h * .72, w * .12, h * .3, w * .03), null);
  for (const [dx, rx, col] of [[-.27, .24, '#e8761c'], [.27, .24, '#e8761c'], [0, .27, '#ff8f2b']]) shape(c, col, () => c.ellipse(dx * w, 0, rx * w, h / 2, 0, 0, T), 'rgba(120,45,0,.55)');
  c.fillStyle = glow ? '#ffe27a' : '#5a2400';
  for (const d of [-1, 1]) { c.beginPath(); c.moveTo(d * w * .3, -h * .02); c.lineTo(d * w * .1, -h * .02); c.lineTo(d * w * .2, -h * .24); c.fill(); }
  c.beginPath(); c.moveTo(-w * .32, h * .12); c.quadraticCurveTo(0, h * .26, w * .32, h * .12); c.quadraticCurveTo(0, h * .58, -w * .32, h * .12); c.fill(); c.restore();
}
const NIGHT = '#170c26';
function glow(c, x, y, R) { const g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(255,190,70,.75)'); g.addColorStop(1, 'rgba(255,150,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, R, 0, T); c.fill(); }
function web(c, x, y, R, from) {
  const n = 5, at = (j) => from + j * Math.PI / 2 / n; c.beginPath();
  for (let j = 0; j <= n; j++) { c.moveTo(x, y); c.lineTo(x + Math.cos(at(j)) * R, y + Math.sin(at(j)) * R); }
  for (const q of [.25, .45, .67, .9]) for (let j = 0; j < n; j++) { const a = at(j), e = at(j + 1), m = (a + e) / 2; c.moveTo(x + Math.cos(a) * R * q, y + Math.sin(a) * R * q); c.quadraticCurveTo(x + Math.cos(m) * R * q * .84, y + Math.sin(m) * R * q * .84, x + Math.cos(e) * R * q, y + Math.sin(e) * R * q); } c.stroke();
}
function branch(c, x, y, len, a, width, depth, r) {
  const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, bend = (r() - .5) * len * .35; c.lineWidth = width; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + ex) / 2 + bend, (y + ey) / 2, ex, ey); c.stroke();
  if (depth > 1) for (const d of [-1, 1]) branch(c, ex, ey, len * (.58 + r() * .2), a + d * (.35 + r() * .4), width * .6, depth - 1, r);
}
function ghost(c, x, y, s) {
  shape(c, '#ffffff', () => { c.moveTo(x - s, y + s); c.lineTo(x - s, y - s * .2); c.bezierCurveTo(x - s, y - s * 1.6, x + s, y - s * 1.6, x + s, y - s * .2); c.lineTo(x + s, y + s); for (let j = 0; j < 3; j++) { const u = x + s - j * s * 2 / 3; c.quadraticCurveTo(u - s / 6, y + s * 1.45, u - s / 3, y + s * 1.05); c.quadraticCurveTo(u - s / 2, y + s * .75, u - s * 2 / 3, y + s); } }, 'rgba(60,30,90,.45)');
  c.fillStyle = NIGHT; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(x + d * s * .36, y - s * .3, s * .15, s * .24, 0, 0, T); c.fill(); } c.beginPath(); c.ellipse(x, y + s * .22, s * .17, s * .25, 0, 0, T); c.fill();
}

export const halloween = {
  flakes: .24, speed: -.6, alpha: () => .95,
  draw(c, f, k) {
    if (f.i % 6 === 3) { c.globalAlpha *= .75; c.rotate(Math.sin(f.p) * .15); ghost(c, 0, 0, (k ? 5 : 9) * f.s ** .5); return; }
    const s = f.s * (k ? 3 : 5.5) + (k ? 0 : 3), flap = Math.sin(f.p * 7) * .45; c.fillStyle = NIGHT; c.beginPath();
    for (const d of [1, -1]) { c.moveTo(0, -s * .3); c.quadraticCurveTo(d * s * .7, -s * (.5 + flap), d * s * 1.5, -s * flap); c.quadraticCurveTo(d * s, -s * flap * .3, d * s * .85, s * .25); c.quadraticCurveTo(d * s * .5, 0, 0, s * .5); }
    c.fill(); c.beginPath(); c.ellipse(0, 0, s * .2, s * .5, 0, 0, T); c.fill(); c.beginPath(); for (const d of [-1, 1]) { c.moveTo(0, -s * .3); c.lineTo(d * s * .2, -s * .72); c.lineTo(d * s * .2, -s * .25); } c.fill();
  },
  floor(c, w, y, k) {
    const r = rng(5), sky = c.createLinearGradient(0, 0, 0, y);
    for (const [p, col] of [[0, '#2a1650'], [.45, '#5a2a78'], [.8, '#a8436a'], [1, '#f0802e']]) sky.addColorStop(p, col);
    c.fillStyle = sky; c.fillRect(0, 0, w, y);
    if (!k) { c.fillStyle = '#fff'; for (let i = 0; i < 70; i++) { c.globalAlpha = .25 + r() * .55; c.beginPath(); c.arc(r() * w, r() * y * .55, .5 + r() * .9, 0, T); c.fill(); } c.globalAlpha = 1; }
    const R = k ? 13 : 72, mx = k ? w - 225 : w - 185, my = k ? 17 : 122, halo = c.createRadialGradient(mx, my, R * .8, mx, my, R * 2.4);
    halo.addColorStop(0, 'rgba(255,225,150,.55)'); halo.addColorStop(1, 'rgba(255,225,150,0)'); c.fillStyle = halo; c.fillRect(mx - R * 2.4, my - R * 2.4, R * 4.8, R * 4.8);
    c.fillStyle = '#ffe9ae'; c.beginPath(); c.arc(mx, my, R, 0, T); c.fill(); c.fillStyle = 'rgba(205,160,85,.4)'; for (const [u, v, q] of [[-.35, -.3, .2], [.3, .1, .26], [-.15, .45, .15], [.35, -.5, .11], [-.6, .15, .1]]) { c.beginPath(); c.arc(mx + u * R, my + v * R, q * R, 0, T); c.fill(); }
    if (!k) { c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; web(c, 0, 0, 150, 0); web(c, w, 0, 105, Math.PI / 2); }
    const H = k ? 5 : 34, top = (x) => y - H * (.6 + .4 * Math.sin(x / (k ? 60 : 170) + 1)); c.fillStyle = NIGHT; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, top(x)); c.lineTo(w, y); c.fill();
    for (let x = (k ? 60 : 105), i = 0; x < w; x += (k ? 95 : 165) * (.8 + r() * .4), i++) {
      const g = top(x) + 2; c.strokeStyle = c.fillStyle = NIGHT;
      if (i % 3 === 0 && (k || Math.abs(x - w / 2) > 330)) branch(c, x, g, (k ? 9 : 48) * (.85 + r() * .3), -Math.PI / 2 + (r() - .5) * .25, k ? 1.6 : 7, k ? 3 : 5, r);
      else { const q = k ? 5 : 21; c.save(); c.translate(x, g); c.rotate((r() - .5) * .3); c.beginPath(); if (i % 3 === 1) c.roundRect(-q / 2, -q * 1.35, q, q * 1.5, [q / 2, q / 2, 0, 0]); else { c.rect(-q * .13, -q * 1.6, q * .26, q * 1.7); c.rect(-q * .5, -q * 1.2, q, q * .26); } c.fill(); c.restore(); }
    }
    const gap = k ? 118 : 215; for (let x = gap * .5; x < w; x += gap * (.75 + r() * .5)) { const q = (k ? 14 : 46) * (.78 + r() * .4); glow(c, x, y - q * .35, q * 1.25); pumpkin(c, x, y + 1, q); }
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .32), x = b.x + b.w / 2, y = b.y + 2 * s, edge = 'rgba(205,170,255,.6)';
    shape(c, '#33204d', () => { c.moveTo(x - 27 * s, y); c.quadraticCurveTo(x - 13 * s, y - 22 * s, x - 9 * s, y - 45 * s); c.quadraticCurveTo(x + 6 * s, y - 62 * s, x + 30 * s, y - 50 * s); c.quadraticCurveTo(x + 14 * s, y - 50 * s, x + 12 * s, y - 38 * s); c.quadraticCurveTo(x + 15 * s, y - 18 * s, x + 27 * s, y); }, edge);
    shape(c, '#ff8a24', () => { c.moveTo(x - 27 * s, y); c.quadraticCurveTo(x - 23 * s, y - 7 * s, x - 19.5 * s, y - 14 * s); c.quadraticCurveTo(x, y - 9 * s, x + 18.5 * s, y - 14 * s); c.quadraticCurveTo(x + 22 * s, y - 7 * s, x + 27 * s, y); }, null);
    shape(c, '#33204d', () => c.ellipse(x, y + s, 55 * s, 7.5 * s, 0, 0, T), edge);
    c.strokeStyle = '#ffe27a'; c.lineWidth = Math.max(1, 2.6 * s); c.strokeRect(x - 6 * s, y - 13 * s, 12 * s, 9 * s);
  },
  icon(c, b, dark, i) {
    if (i % 3 === 0) { const x = b.x + b.w * .32; glow(c, x, b.y - 10, 34); pumpkin(c, x, b.y + 3, 34); return; }
    if (i % 3 === 2) { ghost(c, b.x + b.w * .68, b.y - 13, 15); return; }
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1; web(c, b.x + b.w, b.y, 36, Math.PI / 2);
    const x = b.x + 15, y = b.y + 24; c.strokeStyle = NIGHT; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, b.y); c.lineTo(x, y);
    for (const d of [-1, 1]) for (const v of [-4, -1.5, 1.5, 4]) { c.moveTo(x, y); c.quadraticCurveTo(x + d * 6, y + v * 1.3 - 5, x + d * 10, y + v * 1.6 + 2); } c.stroke();
    c.fillStyle = NIGHT; c.beginPath(); c.arc(x, y - 1, 5.2, 0, T); c.arc(x, y + 5, 3.2, 0, T); c.fill(); c.fillStyle = '#ff4d3d'; for (const d of [-1, 1]) { c.beginPath(); c.arc(x + d * 1.3, y + 6, .9, 0, T); c.fill(); }
  },
};
