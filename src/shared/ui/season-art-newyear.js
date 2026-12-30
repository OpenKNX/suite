import { rng, T, shape, star } from './season-draw.js';

const FIRE = ['255,84,112', '84,190,255', '255,208,74', '190,120,255', '110,240,150', '255,150,60'];
function burst(c, u, R, kind, a, b, small) {
  const grow = 1 - (1 - u) ** 3, fade = Math.min(1, (1 - u) * 1.6), n = small ? 12 : kind === 1 ? 24 : 28, drop = u * u * R * (kind === 1 ? .75 : .22);
  if (u < .18) { const g = c.createRadialGradient(0, 0, 0, 0, 0, R * .7); g.addColorStop(0, `rgba(255,255,255,${.35 * (1 - u / .18)})`); g.addColorStop(1, `rgba(${a},0)`); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R * .7, 0, T); c.fill(); }
  for (const [q, col, from] of kind === 1 ? [[1, '255,205,95', .15], [.7, '255,235,170', .1]] : kind === 2 ? [[1, a, .82], [.58, b, .4]] : [[1, a, .45], [.62, b, .3]]) {
    const L = R * q * grow;
    c.strokeStyle = `rgba(${col},${.65 * fade})`; c.lineWidth = small ? .8 : kind === 1 ? 1.3 : 1.7; c.beginPath(); for (let m = 0; m < n; m++) { const t = m * T / n + q, x = Math.cos(t), y = Math.sin(t); c.moveTo(x * L * from, y * L * from + drop * from * from); c.quadraticCurveTo(x * L * (from + 1) / 2, y * L * (from + 1) / 2 + drop * .3, x * L, y * L + drop); } c.stroke();
    if (!small) { c.fillStyle = `rgba(255,255,255,${.7 * fade})`; c.beginPath(); for (let m = 0; m < n; m++) { const t = m * T / n + q, x = Math.cos(t) * L, y = Math.sin(t) * L + drop, z = 1 + (m % 3) * .4; c.moveTo(x + z, y); c.arc(x, y, z, 0, T); } c.fill(); }
  }
}
function spark(c, x, y, q) { c.beginPath(); for (let n = 0; n < 8; n++) { const a = n * T / 8 - T / 4, v = n % 2 ? q * .22 : q; c.lineTo(x + Math.cos(a) * v, y + Math.sin(a) * v); } c.fill(); }
function clock(c, x, y, h) {
  const P = (u, v) => [x + u * h, y - v * h], big = h > 100, poly = (col, pts) => { c.fillStyle = col; c.beginPath(); for (const p of pts) c.lineTo(...P(...p)); c.closePath(); c.fill(); }; poly('#1d1440', [[-.13, 0], [-.115, .74], [.115, .74], [.13, 0]]); poly('#2a1d58', [[-.145, .74], [-.145, .78], [.145, .78], [.145, .74]]); poly('#1d1440', [[-.12, .78], [0, 1], [.12, .78]]); poly('#ffd34d', [[-.006, .98], [0, 1.06], [.006, .98]]);
  if (big) { c.fillStyle = '#ffd261'; for (const v of [.08, .2, .32]) for (const u of [-.06, .035]) { c.beginPath(); c.roundRect(x + u * h, y - (v + .07) * h, .028 * h, .07 * h, [.014 * h, .014 * h, 0, 0]); c.fill(); } }
  const [cx, cy] = P(0, .585), R = .098 * h; c.save(); c.shadowColor = 'rgba(255,220,130,.95)'; c.shadowBlur = h * .12; c.fillStyle = '#fff6da'; c.beginPath(); c.arc(cx, cy, R, 0, T); c.fill(); c.restore(); c.strokeStyle = '#c98a12'; c.lineWidth = R * .13; c.beginPath(); c.arc(cx, cy, R, 0, T); c.stroke(); c.strokeStyle = '#23183f'; c.lineCap = 'round';
  if (big) for (let n = 0; n < 12; n++) { const a = n * T / 12, q = n % 3 ? .8 : .7; c.lineWidth = n % 3 ? 1.4 : 2.8; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * q, cy + Math.sin(a) * R * q); c.lineTo(cx + Math.cos(a) * R * .87, cy + Math.sin(a) * R * .87); c.stroke(); }
  c.lineWidth = R * .11; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - R * .48); c.stroke(); c.lineWidth = R * .07; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx - R * .05, cy - R * .76); c.stroke(); c.fillStyle = '#23183f'; c.beginPath(); c.arc(cx, cy, R * .09, 0, T); c.fill();
}
function bottle(c, x, y, h, tilt) {
  c.save(); c.translate(x, y); c.rotate(tilt); const P = (u, v) => [u * h, -v * h], r = rng(8); c.fillStyle = 'rgba(255,248,220,.95)'; for (let n = 0; n < 34; n++) { const v = r(), a = (r() - .5) * .75 * (v + .25); c.globalAlpha = 1 - v * .6; c.beginPath(); c.arc(Math.sin(a) * v * h * .75, -h * (.98 + v * .52), h * (.035 - v * .02), 0, T); c.fill(); } c.globalAlpha = 1;
  shape(c, '#1f6b3f', () => { c.moveTo(...P(-.15, 0)); c.lineTo(...P(-.15, .45)); c.bezierCurveTo(...P(-.15, .62), ...P(-.055, .62), ...P(-.05, .76)); c.lineTo(...P(-.05, .96)); c.lineTo(...P(.05, .96)); c.lineTo(...P(.05, .76)); c.bezierCurveTo(...P(.055, .62), ...P(.15, .62), ...P(.15, .45)); c.lineTo(...P(.15, 0)); }, 'rgba(255,255,255,.5)');
  shape(c, '#ffd34d', () => c.rect(-.056 * h, -.97 * h, .112 * h, .24 * h), 'rgba(110,70,0,.5)'); shape(c, '#fff1c4', () => c.rect(-.15 * h, -.38 * h, .3 * h, .22 * h), 'rgba(110,70,0,.5)'); c.fillStyle = '#c98a12'; star(c, 0, -.27 * h, .075 * h); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(-.115 * h, -.5 * h, .03 * h, .47 * h); shape(c, '#d9a566', () => c.roundRect(-.03 * h, -1.68 * h, .08 * h, .1 * h, .02 * h), 'rgba(90,50,10,.6)'); c.restore();
}
function glass(c, x, y, h, tilt) {
  c.save(); c.translate(x, y); c.rotate(tilt); c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(-h * .16, 0); c.lineTo(h * .16, 0); c.moveTo(0, 0); c.lineTo(0, -h * .38); c.stroke();
  const cup = (t) => { c.moveTo(-h * .13, -h * t); c.quadraticCurveTo(-h * .15, -h * .42, 0, -h * .38); c.quadraticCurveTo(h * .15, -h * .42, h * .13, -h * t); };
  shape(c, '#ffd766', () => cup(.82), null); c.beginPath(); cup(1); c.stroke();
  c.fillStyle = '#fff'; for (const [a, b] of [[-.04, .55], [.05, .66], [0, .76]]) { c.beginPath(); c.arc(a * h, -b * h, 1, 0, T); c.fill(); } c.restore();
}

export const newyear = {
  flakes: 1, speed: .9, alpha: () => 1,
  at(f, k) { if (f.i % (k ? 15 : 18)) return f; const n = Math.floor(f.p * .21), h = (z) => { const v = Math.sin((f.i + 1) * 12.99 + n * 78.23 + z * 37.7) * 43758.55; return v - Math.floor(v); }; return { x: k ? .16 + h(1) * .82 : h(2) < .5 ? .03 + h(1) * .33 : .64 + h(1) * .33, y: k ? .25 + h(3) * .35 : .1 + h(3) * .38 }; },
  draw(c, f, k) {
    if (f.i % (k ? 15 : 18)) { c.globalAlpha *= .15 + .5 * Math.abs(Math.sin(f.p * 2.3 + f.i)); c.fillStyle = f.i % 4 ? '#ffd766' : '#ffffff'; const q = f.s * (k ? .7 : 1.1); c.beginPath(); c.moveTo(0, -q * 1.6); c.lineTo(q * .4, -q * .4); c.lineTo(q * 1.6, 0); c.lineTo(q * .4, q * .4); c.lineTo(0, q * 1.6); c.lineTo(-q * .4, q * .4); c.lineTo(-q * 1.6, 0); c.lineTo(-q * .4, -q * .4); c.fill(); return; }
    const cycle = f.p * .21, n = Math.floor(cycle), u = cycle - n; c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    if (u < .22) { const v = 1 - u / .22, y = v * v * (k ? 34 : 300), g = c.createLinearGradient(0, y, 0, y + (k ? 14 : 70)); g.addColorStop(0, '#fff2c0'); g.addColorStop(1, 'rgba(255,150,40,0)'); c.strokeStyle = g; c.lineWidth = k ? 1.2 : 2.6; c.beginPath(); c.moveTo(0, y); c.lineTo(Math.sin(y * .05) * 3, y + (k ? 14 : 70)); c.stroke(); return; }
    burst(c, (u - .22) / .78, (k ? 19 : 100) * (.75 + (f.i * 7 + n * 5) % 10 / 22), (f.i + n) % 3, FIRE[(f.i * 3 + n) % 6], FIRE[(f.i + n * 2 + 2) % 6], k);
  },
  floor(c, w, y, k, dark, left) {
    const r = rng(99), sky = c.createLinearGradient(0, 0, 0, y); for (const [p, col] of [[0, '#050716'], [.45, '#141341'], [.8, '#432063'], [1, '#96456f']]) sky.addColorStop(p, col); c.fillStyle = sky; c.fillRect(0, 0, w, y);
    c.fillStyle = '#fff'; for (let n = 0; n < (k ? 50 : 140); n++) { c.globalAlpha = .2 + r() * .6; c.beginPath(); c.arc(r() * w, r() * y * .7, .4 + r() * (k ? .4 : .8), 0, T); c.fill(); } c.globalAlpha = 1;
    for (const [f, v, col] of [[.12, .5, '255,90,120'], [.33, .75, '255,190,80'], [.68, .6, '90,170,255'], [.93, .55, '190,110,255']]) { const R = k ? 60 : 300, g = c.createRadialGradient(w * f, y * v, 0, w * f, y * v, R); g.addColorStop(0, `rgba(${col},.2)`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(w * f - R, 0, R * 2, y); }
    for (const [col, size, lit] of [['#2c1a4d', 1.35, 0], ['#120c2b', 1, 1]]) for (let x = k ? left : -10; x < w;) {
      const mid = !k && Math.abs(x + 20 - w / 2) < 310, q = (k ? 11 : 44) * (.6 + r() * .8), h = (k ? 11 : 105) * size * (.4 + r() * .6) * (mid ? .5 : 1), g = y - h; c.fillStyle = col; c.fillRect(x, g, q, h); const roof = r(); if (roof > .78) { c.beginPath(); c.moveTo(x, g); c.lineTo(x + q / 2, g - q * .7); c.lineTo(x + q, g); c.fill(); } else if (roof > .6) c.fillRect(x + q * .46, g - q * .6, q * .08, q * .6); else if (roof > .45) c.fillRect(x + q * .2, g - q * .18, q * .6, q * .2);
      if (lit) for (let a = x + (k ? 2 : 6); a < x + q - (k ? 2 : 7); a += k ? 3 : 10) for (let b = g + (k ? 2 : 8); b < y - (k ? 2 : 8); b += k ? 3.4 : 13) if (r() > .48) { c.fillStyle = r() > .25 ? '#ffd261' : '#9fd8ff'; c.globalAlpha = .55 + r() * .45; c.fillRect(a, b, k ? 1.3 : 4.5, k ? 1.6 : 6.5); c.globalAlpha = 1; } x += q + (k ? 0 : r() * 3); }
    if (k) { clock(c, w - 235, y, 40); return; }
    clock(c, w * .845, y, 330); bottle(c, w * .09, y - 2, 150, .16); glass(c, w * .155, y - 2, 88, -.05); glass(c, w * .19, y - 2, 88, .08);
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .3), gold = c.createLinearGradient(-30 * s, 0, 30 * s, 0), silk = c.createLinearGradient(-30 * s, 0, 30 * s, 0), rim = '#e3b04a', lw = Math.max(.7, 1.5 * s);
    for (const [p, col] of [[0, '#a86f10'], [.35, '#ffe9a0'], [.6, '#e6ae2e'], [1, '#a86f10']]) gold.addColorStop(p, col); for (const [p, col] of [[0, '#15131f'], [.24, '#5a5674'], [.4, '#262335'], [.8, '#1a1826'], [1, '#3a3650']]) silk.addColorStop(p, col);
    const part = (fill, path) => { c.beginPath(); path(); c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = rim; c.lineWidth = lw; c.stroke(); };
    c.save(); c.translate(b.x + b.w / 2, b.y - 1 * s); c.rotate(-.1); c.lineJoin = 'round';
    part(silk, () => c.ellipse(0, 0, 45 * s, 8 * s, 0, 0, T));
    part(silk, () => { c.moveTo(-25 * s, -2 * s); c.quadraticCurveTo(-24 * s, -26 * s, -29 * s, -47 * s); c.quadraticCurveTo(0, -55 * s, 29 * s, -47 * s); c.quadraticCurveTo(24 * s, -26 * s, 25 * s, -2 * s); c.quadraticCurveTo(0, 5 * s, -25 * s, -2 * s); });
    c.beginPath(); c.moveTo(-25 * s, -2 * s); c.lineTo(-25 * s, -13 * s); c.quadraticCurveTo(0, -6 * s, 25 * s, -13 * s); c.lineTo(25 * s, -2 * s); c.quadraticCurveTo(0, 5 * s, -25 * s, -2 * s); c.fillStyle = gold; c.fill();
    part('#2f2b42', () => c.ellipse(0, -47 * s, 29 * s, 5 * s, 0, 0, T)); c.restore();
  },
  icon(c, b, dark, i) {
    const y = b.y; if (i % 3 === 0) { const x = b.x + b.w * .36; glass(c, x - 13, y + 1, 36, .2); glass(c, x + 13, y + 1, 36, -.2); c.fillStyle = '#fff6cf'; spark(c, x, y - 40, 7); return; }
    if (i % 3 === 2) { bottle(c, b.x + b.w * .62, y + 1, 42, .2); return; }
    const x = b.x + b.w / 2, eye = (u, v, q, col) => { c.fillStyle = col; c.beginPath(); c.arc(x + u, y + v, q, 0, T); c.fill(); }; c.fillStyle = '#f58aa8'; for (const u of [-10, -4, 5, 11]) c.fillRect(x + u - 2, y - 6, 4, 6); c.strokeStyle = '#f58aa8'; c.lineWidth = 2; c.beginPath(); c.arc(x - 18, y - 14, 3, 0, 4.6); c.stroke();
    shape(c, '#ffa9c2', () => c.ellipse(x, y - 12, 17, 10.5, 0, 0, T), 'rgba(120,30,60,.5)'); shape(c, '#ffa9c2', () => c.arc(x + 14, y - 17, 8.5, 0, T), 'rgba(120,30,60,.5)'); shape(c, '#f58aa8', () => { c.moveTo(x + 7, y - 23); c.lineTo(x + 8, y - 31); c.lineTo(x + 14, y - 25); }, 'rgba(120,30,60,.5)'); shape(c, '#f58aa8', () => c.ellipse(x + 19, y - 15, 3.6, 3, 0, 0, T), 'rgba(120,30,60,.5)'); eye(13, -19, 1.2, '#23262e'); eye(18, -15, .7, '#7a2040'); eye(20.5, -15, .7, '#7a2040');
    c.strokeStyle = '#3f9a3a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x + 21, y - 12); c.quadraticCurveTo(x + 27, y - 14, x + 28, y - 21); c.stroke(); for (let n = 0; n < 4; n++) { c.save(); c.translate(x + 28, y - 23); c.rotate(n * T / 4 + T / 8); shape(c, '#7ddb55', () => { c.moveTo(0, 0); c.bezierCurveTo(-7, -3, -4.5, -9, 0, -6); c.bezierCurveTo(4.5, -9, 7, -3, 0, 0); }, 'rgba(25,80,20,.6)'); c.restore(); }
  },
};
