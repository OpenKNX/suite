import { rng, T, shape } from './season-draw.js';

const EGGS = ['#ff9ec4', '#ffe066', '#8fd3ff', '#ffb27a', '#c9a7ff'];
function egg(c, x, y, h, color, tilt = 0) {
  const w = h * .74; c.save(); c.translate(x, y - h / 2); c.rotate(tilt);
  const p = () => { c.moveTo(0, -h / 2); c.bezierCurveTo(w * .42, -h / 2, w / 2, 0, w / 2, h * .12); c.bezierCurveTo(w / 2, h * .62, -w / 2, h * .62, -w / 2, h * .12); c.bezierCurveTo(-w / 2, 0, -w * .42, -h / 2, 0, -h / 2); };
  shape(c, color, p); c.beginPath(); p(); c.clip(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = h * .11; c.beginPath();
  for (let i = -4; i <= 4; i++) c.lineTo(i * w / 6, h * .06 + (i % 2 ? h * .1 : 0)); c.stroke(); c.restore();
}
function grass(c, x0, x1, y, h, r) {
  for (let x = x0; x < x1; x += h * .3) {
    const g = h * (.5 + r() * .5), lean = (r() - .5) * h * .6;
    c.beginPath(); c.moveTo(x - h * .12, y); c.quadraticCurveTo(x, y - g * .5, x + lean, y - g); c.quadraticCurveTo(x + h * .1, y - g * .5, x + h * .14, y);
    c.fillStyle = ['#8fd65a', '#a8e36b', '#74c247'][Math.floor(r() * 3)]; c.fill();
  }
}
function puffs(c, x, y, q) { c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); for (const [u, v, z] of [[-.32, .02, .15], [-.12, -.07, .2], [.12, -.05, .18], [.33, .03, .13]]) { c.moveTo(x + (u + z) * q, y + v * q); c.arc(x + u * q, y + v * q, z * q, 0, T); } c.roundRect(x - .46 * q, y, .92 * q, .16 * q, .08 * q); c.fill(); }
function flower(c, x, y, q, color) { c.save(); c.shadowColor = 'rgba(40,40,80,.4)'; c.shadowBlur = 1.5; c.fillStyle = color; c.beginPath(); for (let n = 0; n < 5; n++) { const a = n * T / 5 - T / 4, u = x + Math.cos(a) * q * .55, v = y + Math.sin(a) * q * .55; c.moveTo(u + q * .45, v); c.arc(u, v, q * .45, 0, T); } c.fill(); c.restore(); c.fillStyle = color === '#ffe066' ? '#ff9a3d' : '#ffc72e'; c.beginPath(); c.arc(x, y, q * .32, 0, T); c.fill(); }
function butterfly(c, q, open, color, tilt) { c.rotate(tilt); const z = .25 + open * .75; for (const d of [-1, 1]) { shape(c, color, () => c.ellipse(d * q * .55 * z, -q * .3, q * .55 * z, q * .5, d * .4, 0, T), 'rgba(60,40,90,.4)'); shape(c, '#ffffff', () => c.ellipse(d * q * .42 * z, q * .38, q * .38 * z, q * .34, -d * .4, 0, T), 'rgba(60,40,90,.3)'); } c.fillStyle = '#3a2b4a'; c.beginPath(); c.ellipse(0, 0, q * .09, q * .55, 0, 0, T); c.fill(); }
function tulip(c, x, y, h, color) { c.strokeStyle = '#2f8a3a'; c.lineWidth = h * .07; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h * .66); c.stroke(); c.fillStyle = '#3fa348'; for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + d * h * .3, y - h * .2, x + d * h * .24, y - h * .52); c.quadraticCurveTo(x + d * h * .06, y - h * .3, x, y); c.fill(); }
  shape(c, color, () => { c.moveTo(x - h * .17, y - h * .95); c.quadraticCurveTo(x - h * .23, y - h * .6, x, y - h * .6); c.quadraticCurveTo(x + h * .23, y - h * .6, x + h * .17, y - h * .95); c.lineTo(x + h * .08, y - h * .83); c.lineTo(x, y - h); c.lineTo(x - h * .08, y - h * .83); }, 'rgba(90,20,50,.35)'); }
function chick(c, x, y, h) { c.strokeStyle = '#f08a24'; c.lineWidth = h * .05; c.lineCap = 'round'; c.beginPath(); for (const d of [-1, 1]) { c.moveTo(x + d * h * .12, y - h * .14); c.lineTo(x + d * h * .13, y); c.lineTo(x + d * h * .22, y); } c.stroke(); shape(c, '#ffd84a', () => c.ellipse(x, y - h * .35, h * .33, h * .27, 0, 0, T), 'rgba(150,95,0,.45)'); shape(c, '#ffe06a', () => c.arc(x, y - h * .7, h * .23, 0, T), 'rgba(150,95,0,.45)'); c.fillStyle = '#ffe06a'; c.fillRect(x - h * .15, y - h * .58, h * .3, h * .12); c.fillStyle = '#f5bd2c'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(x + d * h * .29, y - h * .36, h * .08, h * .16, -d * .4, 0, T); c.fill(); }
  c.fillStyle = '#2a2238'; for (const d of [-1, 1]) { c.beginPath(); c.arc(x + d * h * .09, y - h * .73, h * .032, 0, T); c.fill(); } c.fillStyle = '#f08a24'; c.beginPath(); c.moveTo(x - h * .06, y - h * .68); c.lineTo(x + h * .06, y - h * .68); c.lineTo(x, y - h * .6); c.fill(); }
function basket(c, x, y, q) { c.strokeStyle = '#8a5d2c'; c.lineWidth = q * .07; c.beginPath(); c.ellipse(x, y - q * .45, q * .42, q * .6, 0, Math.PI, 0); c.stroke(); for (const [u, v, n] of [[-.27, .4, 3], [.27, .4, 2], [-.1, .44, 0], [.12, .46, 1]]) egg(c, x + u * q, y - v * q + q * .12, q * .36, EGGS[n], u * .8); const wall = () => { c.moveTo(x - q * .5, y - q * .45); c.lineTo(x - q * .38, y); c.lineTo(x + q * .38, y); c.lineTo(x + q * .5, y - q * .45); }; shape(c, '#c9964f', wall, 'rgba(80,45,10,.6)'); c.save(); c.beginPath(); wall(); c.clip(); c.strokeStyle = 'rgba(110,68,25,.6)'; c.lineWidth = q * .03; c.beginPath(); for (let n = -4; n <= 4; n++) { c.moveTo(x + n * q * .12, y - q * .45); c.lineTo(x + n * q * .095, y); } for (const v of [.12, .24, .35]) { c.moveTo(x - q * .5, y - v * q); c.lineTo(x + q * .5, y - v * q); } c.stroke(); c.restore(); c.fillStyle = '#a8763c'; c.beginPath(); c.roundRect(x - q * .53, y - q * .49, q * 1.06, q * .09, q * .045); c.fill(); }
function tree(c, x, y, h, r) {
  const big = h > 100; c.strokeStyle = '#7a4f2e'; c.lineCap = 'round'; for (const [w, a] of [[.075, [0, 0, .01, .3, 0, .5]], [.04, [0, .36, -.1, .48, -.22, .6]], [.04, [0, .4, .1, .5, .21, .62]]]) { c.lineWidth = w * h; c.beginPath(); c.moveTo(x + a[0] * h, y - a[1] * h); c.quadraticCurveTo(x + a[2] * h, y - a[3] * h, x + a[4] * h, y - a[5] * h); c.stroke(); }
  for (const [col, off] of [['#e98db0', .015], ['#f7b3cc', 0], ['#ffd9e6', -.03]]) { c.fillStyle = col; for (const [u, v, q] of [[-.24, .64, .14], [.23, .66, .14], [-.12, .78, .16], [.12, .8, .16], [0, .9, .13], [0, .68, .16]]) { c.beginPath(); c.arc(x + (u + off * .6) * h, y - (v - off) * h, q * h * (1 + off * 6), 0, T); c.fill(); } }
  if (big) for (let n = 0; n < 34; n++) { const a = r() * T, q = Math.sqrt(r()); flower(c, x + Math.cos(a) * q * .31 * h, y - (.76 + Math.sin(a) * q * .2) * h, h * .028, n % 3 ? '#ffffff' : '#ff9ec4'); }
  for (const [u, v, n] of [[-.25, .43, 2], [-.09, .5, 1], [.1, .47, 4], [.26, .44, 3]]) { c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(.4, h * .005); c.beginPath(); c.moveTo(x + u * h, y - (v + .16) * h); c.lineTo(x + u * h, y - (v + .02) * h); c.stroke(); egg(c, x + u * h, y - (v - .07) * h, h * .1, EGGS[n], 0); }
}
function bunny(c, x, y, h) {
  const P = (u, v) => [x + u * h, y - v * h], fur = '#c99a6b', light = '#f6e6d2', ink = 'rgba(80,45,20,.5)', oval = (col, u, v, a, b, t = 0, e = ink) => shape(c, col, () => c.ellipse(...P(u, v), a * h, b * h, t, 0, T), e);
  for (const d of [-1, 1]) { oval(fur, d * .085, .82, .05, .175, d * .16); oval('#ffb3cf', d * .085, .81, .025, .125, d * .16, null); } oval('#ffffff', .23, .14, .065, .065); oval(fur, 0, .24, .22, .25); oval(light, 0, .22, .14, .19, 0, null); for (const d of [-1, 1]) oval(fur, d * .14, .045, .115, .05); oval(fur, 0, .55, .165, .145); for (const d of [-1, 1]) oval(light, d * .045, .5, .06, .05, 0, null);
  c.fillStyle = '#2a2238'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(...P(d * .068, .59), h * .02, h * .028, 0, 0, T); c.fill(); } c.fillStyle = '#ffffff'; for (const d of [-1, 1]) { c.beginPath(); c.arc(...P(d * .068 + .007, .6), h * .008, 0, T); c.fill(); } c.fillStyle = '#e8708f'; c.beginPath(); c.ellipse(...P(0, .54), h * .023, h * .016, 0, 0, T); c.fill(); c.fillStyle = 'rgba(255,130,150,.4)'; for (const d of [-1, 1]) { c.beginPath(); c.arc(...P(d * .115, .52), h * .025, 0, T); c.fill(); }
  egg(c, x, y - h * .17, h * .22, EGGS[0], 0); for (const d of [-1, 1]) oval(fur, d * .1, .275, .045, .085, d * 1); 
}

export const easter = {
  flakes: .5, speed: .6, alpha: () => .9,
  draw(c, f, k) { if (f.i % 11 === 3) { butterfly(c, f.s ** .4 * (k ? 2.6 : 7), Math.abs(Math.sin(f.p * 4)), EGGS[f.i % 5], Math.sin(f.p) * .4); return; } c.rotate(f.p); c.fillStyle = f.i % 3 ? '#ffd3e4' : '#ffffff'; const s = f.s * 1.8; c.beginPath(); c.ellipse(0, 0, s, s * .55, 0, 0, T); c.fill(); },
  floor(c, w, y, k, dark, left) {
    const r = rng(31), sky = c.createLinearGradient(0, 0, 0, y); sky.addColorStop(0, '#1b63a8'); sky.addColorStop(1, '#4696cf'); c.fillStyle = sky; c.fillRect(0, 0, w, y);
    const R = k ? 9 : 50, sx = k ? w * .62 : w * .7, sy = k ? 13 : 78, halo = c.createRadialGradient(sx, sy, R * .6, sx, sy, R * 2.8); halo.addColorStop(0, 'rgba(255,240,170,.6)'); halo.addColorStop(1, 'rgba(255,240,170,0)'); c.fillStyle = halo; c.fillRect(sx - R * 2.8, sy - R * 2.8, R * 5.6, R * 5.6); c.fillStyle = '#ffe680'; c.beginPath(); c.arc(sx, sy, R, 0, T); c.fill();
    for (const [f, v, q] of k ? [[.5, .3, 26], [.74, .36, 20]] : [[.08, .17, 130], [.33, .1, 95], [.93, .14, 110]]) puffs(c, w * f, y * v, q);
    const hill = (h, len, off, top, low) => { const at = (x) => y - h * (.68 + .32 * Math.sin(x / len + off)), g = c.createLinearGradient(0, y - h, 0, y); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, at(x)); c.lineTo(w, y); c.fill(); return at; };
    hill(k ? 14 : 92, k ? 80 : 240, 2.2, '#4fa04b', '#3c8a3c'); const near = hill(k ? 9 : 52, k ? 110 : 300, .3, '#7ac943', '#56a834'), x0 = k ? left + 18 : 0;
    if (k) { tree(c, w - 262, y, 34, r); bunny(c, w - 222, y, 24); } else { tree(c, w * .865, near(w * .865) + 6, 270, r); bunny(c, w * .165, y - 8, 185); basket(c, w * .245, y - 6, 74); chick(c, w * .745, y - 7, 38); chick(c, w * .775, y - 4, 30); }
    grass(c, x0, w, y + 1, k ? 5 : 15, r); const gap = k ? 95 : 118;
    for (let x = x0 + gap * .45, n = 0; x < w; x += gap * (.7 + r() * .6), n++) { if (!k && (Math.abs(x - w * .19) < 150 || Math.abs(x - w * .76) < 48)) continue; if (n % 2) tulip(c, x, y, (k ? 13 : 46) * (.8 + r() * .3), ['#ff5d73', '#ffd23f', '#ff9ec4'][n % 3]); else egg(c, x, y + 1, (k ? 9 : 27) * (.85 + r() * .25), EGGS[n % 5], (r() - .5) * .4); }
    grass(c, x0, w, y + 1, k ? 3.4 : 9, r);
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .34), ear = (x, tilt, L) => { c.save(); c.translate(x, b.y + 2); c.rotate(tilt); shape(c, '#ffffff', () => { c.moveTo(-8 * s, 0); c.bezierCurveTo(-15 * s, -L * .55, -7 * s, -L, 0, -L); c.bezierCurveTo(7 * s, -L, 15 * s, -L * .55, 8 * s, 0); }, 'rgba(70,60,100,.45)'); shape(c, '#ffb3cf', () => { c.moveTo(-4 * s, -2 * s); c.bezierCurveTo(-8.5 * s, -L * .5, -4 * s, -L * .86, 0, -L * .86); c.bezierCurveTo(4 * s, -L * .86, 8.5 * s, -L * .5, 4 * s, -2 * s); }, null); c.restore(); };
    ear(b.x + b.w * .33, -.17, (s < .5 ? 33 : 54) * s);
    if (s < .5) ear(b.x + b.w * .67, .2, 33 * s); else { const x = b.x + b.w * .67, y = b.y + 2; c.save(); c.translate(x, y); c.rotate(.12); shape(c, '#ffffff', () => { c.moveTo(-8, 0); c.bezierCurveTo(-13, -20, -9, -36, 3, -39); c.lineTo(13, -26); c.bezierCurveTo(12, -16, 11, -8, 8, 0); }, 'rgba(70,60,100,.45)'); shape(c, '#ffb3cf', () => { c.moveTo(-4, -2); c.bezierCurveTo(-7, -18, -4, -29, 3, -32); c.lineTo(8, -24); c.bezierCurveTo(8, -15, 6, -7, 4, -2); }, null); shape(c, '#ffffff', () => { c.moveTo(-1, -39); c.bezierCurveTo(14, -46, 36, -34, 37, -13); c.bezierCurveTo(27, -10, 16, -17, 12, -26); c.quadraticCurveTo(8, -34, -1, -39); }, 'rgba(70,60,100,.45)'); c.restore(); }
    c.clearRect(b.x, b.y, b.w, b.h); if (s > .5) for (const [u, q, col] of [[.2, 7, '#ff9ec4'], [.34, 8.5, '#ffffff'], [.49, 7, '#ffe066'], [.63, 8.5, '#ff9ec4'], [.78, 7, '#ffffff']]) flower(c, b.x + b.w * u, b.y, q, col);
  },
  icon(c, b, dark, i) {
    const y = b.y + 1, r = rng(40 + i); if (i % 3 === 0) { const x = b.x + b.w * .34; chick(c, x, y - 7, 25); shape(c, '#ffffff', () => { c.moveTo(x - 12, y - 11); for (let n = 1; n < 7; n++) c.lineTo(x - 12 + n * 4, y - (n % 2 ? 6.5 : 11)); c.bezierCurveTo(x + 13, y - 1, x + 6, y + 1, x, y + 1); c.bezierCurveTo(x - 6, y + 1, x - 13, y - 1, x - 12, y - 11); }, 'rgba(70,60,100,.5)'); return; }
    if (i % 3 === 1) { const x = b.x + b.w / 2; for (const [u, n, t] of [[-12, 0, -.25], [12, 2, .25], [0, 1, 0]]) egg(c, x + u, y - 5, 21, EGGS[n], t); c.lineCap = 'round'; for (let n = 0; n < 34; n++) { c.strokeStyle = ['#a8763c', '#c9964f', '#8a5d2c'][n % 3]; c.lineWidth = 1.6; const u = (r() - .5) * 46, v = r() * 8; c.beginPath(); c.moveTo(x + u - 7, y - v); c.quadraticCurveTo(x + u, y - v + 3 - r() * 4, x + u + 7, y - v - r() * 2); c.stroke(); } return; }
    bunny(c, b.x + b.w * .68, y, 40); grass(c, b.x + b.w * .4, b.x + b.w - 1, y, 7, r);
  },
};
