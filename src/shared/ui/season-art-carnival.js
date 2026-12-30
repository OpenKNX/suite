import { rng, T, shape } from './season-draw.js';

const PARTY = ['#ffd23f', '#ff5d73', '#3fb8ff', '#ff9a3d', '#b57bff', '#ffffff'];
function streamer(c, x, y, len, amp, color, width) { c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.beginPath(); for (let v = 0; v <= len; v += 1.5) c.lineTo(x + Math.sin(v / (amp * 1.25)) * amp * (.45 + v / len * .55), y + v); c.stroke(); }
function balloon(c, x, y, q, color, kx, ky) {
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = Math.max(.5, q * .05); c.beginPath(); c.moveTo(x, y + q * 1.25); c.quadraticCurveTo(x + (kx - x) * .15, (y + ky) / 2, kx, ky); c.stroke();
  shape(c, color, () => { c.moveTo(x, y + q * 1.15); c.bezierCurveTo(x - q * 1.35, y + q * .35, x - q * 1.05, y - q * 1.2, x, y - q * 1.2); c.bezierCurveTo(x + q * 1.05, y - q * 1.2, x + q * 1.35, y + q * .35, x, y + q * 1.15); }, 'rgba(50,0,60,.35)'); c.fillStyle = color; c.beginPath(); c.moveTo(x, y + q * 1.1); c.lineTo(x - q * .16, y + q * 1.32); c.lineTo(x + q * .16, y + q * 1.32); c.fill();
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(x - q * .38, y - q * .55, q * .16, q * .3, .5, 0, T); c.fill();
}
function clownHead(c, x, y, q) {
  c.fillStyle = '#ff7a1f'; for (const d of [-1, 1]) for (const [u, v, z] of [[.95, -.35, .5], [1.15, .1, .5], [.9, .45, .42], [.72, -.72, .4]]) { c.beginPath(); c.arc(x + d * u * q, y + v * q, z * q, 0, T); c.fill(); }
  shape(c, '#ffe3cc', () => c.arc(x, y, q, 0, T), 'rgba(90,30,0,.4)'); c.fillStyle = '#ffffff'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(x + d * q * .38, y - q * .25, q * .24, q * .34, 0, 0, T); c.fill(); } c.beginPath(); c.ellipse(x, y + q * .5, q * .62, q * .33, 0, 0, T); c.fill();
  c.fillStyle = '#23262e'; for (const d of [-1, 1]) { c.beginPath(); c.arc(x + d * q * .36, y - q * .2, q * .11, 0, T); c.fill(); } c.strokeStyle = '#d8292f'; c.lineWidth = q * .13; c.lineCap = 'round'; c.beginPath(); c.arc(x, y + q * .3, q * .42, .35, Math.PI - .35); c.stroke(); shape(c, '#ff2f3f', () => c.arc(x, y + q * .12, q * .25, 0, T), 'rgba(90,0,0,.5)');
  shape(c, '#2f7fd0', () => { c.moveTo(x - q * .5, y - q * .85); c.lineTo(x + q * .12, y - q * 2); c.lineTo(x + q * .55, y - q * .82); c.quadraticCurveTo(x, y - q * .66, x - q * .5, y - q * .85); }, 'rgba(0,20,70,.5)'); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(x + q * .12, y - q * 2, q * .2, 0, T); c.fill(); c.beginPath(); c.arc(x + q * .06, y - q * 1.2, q * .13, 0, T); c.fill();
}
function clown(c, x, y, h) {
  const P = (u, v) => [x + u * h, y - v * h], ink = 'rgba(50,0,60,.5)', hand = P(-.33, .62);
  for (const [u, v, n] of [[-.5, 1.2, 0], [-.22, 1.3, 2], [-.38, 1.44, 1]]) balloon(c, x + u * h, y - v * h, h * .115, PARTY[n], ...hand);
  for (const d of [-1, 1]) shape(c, '#d8292f', () => { c.moveTo(...P(d * .03, 0)); c.lineTo(...P(d * .3, 0)); c.quadraticCurveTo(...P(d * .31, .09), ...P(d * .18, .1)); c.lineTo(...P(d * .03, .1)); }, ink);
  shape(c, '#2f7fd0', () => { c.moveTo(...P(-.17, .42)); c.quadraticCurveTo(...P(-.25, .22), ...P(-.19, .07)); c.lineTo(...P(-.02, .07)); c.lineTo(...P(0, .2)); c.lineTo(...P(.02, .07)); c.lineTo(...P(.19, .07)); c.quadraticCurveTo(...P(.25, .22), ...P(.17, .42)); }, ink); c.fillStyle = '#ffd23f'; for (const [u, v] of [[-.13, .15], [-.1, .28], [.1, .17], [.14, .3], [.02, .33]]) { c.beginPath(); c.arc(...P(u, v), h * .022, 0, T); c.fill(); }
  for (const [d, p1, p2] of [[-1, P(-.3, .5), hand], [1, P(.3, .46), P(.34, .34)]]) { c.lineCap = c.lineJoin = 'round'; for (const [col, z] of [['rgba(50,0,60,.5)', .1], ['#ff9a3d', .09]]) { c.strokeStyle = col; c.lineWidth = h * z; c.beginPath(); c.moveTo(...P(d * .11, .6)); c.quadraticCurveTo(...p1, ...p2); c.stroke(); } c.fillStyle = '#ffffff'; c.beginPath(); c.arc(...p2, h * .052, 0, T); c.fill(); }
  const shirt = () => { c.moveTo(...P(-.13, .66)); c.quadraticCurveTo(...P(-.2, .52), ...P(-.18, .4)); c.lineTo(...P(.18, .4)); c.quadraticCurveTo(...P(.2, .52), ...P(.13, .66)); }; shape(c, '#ffd23f', shirt, ink); c.save(); c.beginPath(); shirt(); c.clip(); c.fillStyle = '#ff5d73'; for (let n = -2; n < 3; n++) c.fillRect(x + (n * .08 - .02) * h, y - .7 * h, h * .04, h * .32); c.restore();
  for (const d of [-1, 1]) { c.strokeStyle = '#1f9e6a'; c.lineWidth = h * .025; c.beginPath(); c.moveTo(...P(d * .09, .66)); c.lineTo(...P(d * .1, .4)); c.stroke(); } c.fillStyle = '#ffffff'; for (let n = -3; n <= 3; n++) { c.beginPath(); c.arc(...P(n * .045, .665 - Math.abs(n) * -.004), h * .036, 0, T); c.fill(); }
  clownHead(c, x, y - h * .79, h * .105);
}
function drum(c, x, y, q) {
  const h = q * .62; c.lineCap = 'round'; shape(c, '#d8292f', () => c.rect(x - q / 2, y - h, q, h), 'rgba(50,0,60,.5)'); c.strokeStyle = '#ffd23f'; c.lineWidth = Math.max(.6, q * .035); c.beginPath(); for (let n = 0; n <= 6; n++) c.lineTo(x - q / 2 + n * q / 6, y - (n % 2 ? h * .9 : h * .1)); c.stroke();
  c.fillStyle = '#ffd23f'; c.fillRect(x - q * .53, y - h * .12, q * 1.06, h * .13); c.fillRect(x - q * .53, y - h * 1.02, q * 1.06, h * .13); shape(c, '#fff6e0', () => c.ellipse(x, y - h, q * .52, q * .11, 0, 0, T), 'rgba(110,70,0,.6)');
  for (const d of [-1, 1]) { c.strokeStyle = '#e9b95c'; c.lineWidth = Math.max(.8, q * .05); c.beginPath(); c.moveTo(x + d * q * .1, y - h * 1.05); c.lineTo(x + d * q * .52, y - h * 1.75); c.stroke(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x + d * q * .1, y - h * 1.05, q * .055, 0, T); c.fill(); }
}
const KOELN = ['#e2202c', '#ffffff', '#ffc72e', '#1f9e4f'];
function kamelle(c, x, y, q, color) { shape(c, color, () => { c.moveTo(x - q * .6, y); c.lineTo(x - q * 1.5, y - q * .6); c.lineTo(x - q * 1.5, y + q * .6); c.lineTo(x - q * .6, y); c.lineTo(x + q * .6, y); c.lineTo(x + q * 1.5, y - q * .6); c.lineTo(x + q * 1.5, y + q * .6); c.lineTo(x + q * .6, y); }, 'rgba(70,0,10,.4)'); shape(c, color, () => c.ellipse(x, y, q * .8, q * .62, 0, 0, T), 'rgba(70,0,10,.4)'); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = q * .2; c.beginPath(); c.moveTo(x - q * .25, y - q * .45); c.lineTo(x + q * .1, y + q * .5); c.stroke(); }
function struessje(c, x, y, h) {
  shape(c, '#ffffff', () => { c.moveTo(x, y); c.lineTo(x - h * .34, y - h * .52); c.lineTo(x + h * .34, y - h * .52); }, 'rgba(60,60,90,.45)'); c.fillStyle = '#2b9a4f'; for (const u of [-.32, 0, .32]) { c.beginPath(); c.ellipse(x + u * h, y - h * .56, h * .17, h * .09, u, 0, T); c.fill(); }
  for (const [u, v, n] of [[-.24, .68, 0], [.24, .68, 2], [0, .62, 1], [-.1, .86, 2], [.13, .87, 0]]) { const px = x + u * h, py = y - v * h; c.fillStyle = KOELN[n]; for (let m = 0; m < 5; m++) { c.beginPath(); c.arc(px + Math.cos(m * T / 5) * h * .08, py + Math.sin(m * T / 5) * h * .08, h * .075, 0, T); c.fill(); } c.fillStyle = n === 2 ? '#b5642a' : '#ffc72e'; c.beginPath(); c.arc(px, py, h * .05, 0, T); c.fill(); }
}
function koelsch(c, x, y, h) { const q = h * .17; shape(c, '#ffc53a', () => c.rect(x - q, y - h * .8, q * 2, h * .8), 'rgba(255,255,255,.95)'); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x - q * .6, y - h * .72, q * .4, h * .6); c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(x - q * 1.1, y - h, q * 2.2, h * .25, q * .7); c.fill(); }
function funk(c, x, y, h) {
  const P = (u, v) => [x + u * h, y - v * h], ink = 'rgba(60,0,10,.6)', arm = (pts, col, z) => { c.lineCap = c.lineJoin = 'round'; c.strokeStyle = col; c.lineWidth = z * h; c.beginPath(); c.moveTo(...P(...pts[0])); c.quadraticCurveTo(...P(...pts[1]), ...P(...pts[2])); c.stroke(); };
  for (const d of [-1, 1]) { shape(c, '#ffffff', () => c.rect(x + (d * .06 - .043) * h, y - .38 * h, .086 * h, .24 * h), 'rgba(80,80,110,.4)'); shape(c, '#1d1a22', () => { c.moveTo(...P(d * .06 - .046, .2)); c.lineTo(...P(d * .06 + .046, .2)); c.lineTo(...P(d * .06 + (d > 0 ? .085 : .043), 0)); c.lineTo(...P(d * .06 - (d < 0 ? .085 : .043), 0)); }, null); }
  shape(c, '#d21a27', () => { c.moveTo(...P(-.1, .66)); c.lineTo(...P(-.115, .42)); c.lineTo(...P(-.16, .29)); c.lineTo(...P(-.03, .31)); c.lineTo(...P(0, .38)); c.lineTo(...P(.03, .31)); c.lineTo(...P(.16, .29)); c.lineTo(...P(.115, .42)); c.lineTo(...P(.1, .66)); }, ink);
  c.strokeStyle = '#ffffff'; c.lineWidth = h * .03; c.lineCap = 'butt'; c.beginPath(); c.moveTo(...P(-.08, .65)); c.lineTo(...P(.1, .43)); c.moveTo(...P(.08, .65)); c.lineTo(...P(-.1, .43)); c.moveTo(...P(-.115, .42)); c.lineTo(...P(.115, .42)); c.stroke(); c.fillStyle = '#ffc72e'; c.fillRect(x - h * .022, y - h * .44, h * .044, h * .04);
  c.strokeStyle = '#7a4a26'; c.lineCap = 'round'; c.lineWidth = h * .032; c.beginPath(); c.moveTo(...P(.25, .24)); c.lineTo(...P(.19, .92)); c.stroke(); struessje(c, x + h * .19, y - h * .87, h * .2);
  arm([[-.09, .62], [-.23, .52], [-.2, .37]], '#7d0a14', .078); arm([[-.09, .62], [-.23, .52], [-.2, .37]], '#d21a27', .068); arm([[.09, .62], [.2, .5], [.215, .55]], '#7d0a14', .078); arm([[.09, .62], [.2, .5], [.215, .55]], '#d21a27', .068); c.fillStyle = '#ffffff'; for (const p of [[-.2, .35], [.218, .57]]) { c.beginPath(); c.arc(...P(...p), h * .034, 0, T); c.fill(); }
  c.fillStyle = '#ffffff'; for (const d of [-1, 1]) for (const v of [.73, .69]) { c.beginPath(); c.arc(...P(d * .078, v), h * .024, 0, T); c.fill(); } c.fillStyle = '#f5cfae'; c.beginPath(); c.arc(...P(0, .73), h * .074, 0, T); c.fill(); c.fillStyle = 'rgba(226,60,60,.5)'; for (const d of [-1, 1]) { c.beginPath(); c.arc(...P(d * .042, .71), h * .017, 0, T); c.fill(); } c.fillStyle = '#23262e'; for (const d of [-1, 1]) { c.beginPath(); c.arc(...P(d * .027, .742), h * .0095, 0, T); c.fill(); }
  c.fillStyle = '#5b3a24'; c.beginPath(); c.ellipse(x - h * .022, y - h * .703, h * .026, h * .009, -.25, 0, T); c.ellipse(x + h * .022, y - h * .703, h * .026, h * .009, .25, 0, T); c.fill(); c.strokeStyle = '#a5141c'; c.lineWidth = h * .009; c.beginPath(); c.arc(...P(0, .7), h * .026, .4, Math.PI - .4); c.stroke();
  shape(c, '#1d1a22', () => { c.moveTo(...P(-.085, .77)); c.quadraticCurveTo(...P(-.1, .96), ...P(0, 1.02)); c.quadraticCurveTo(...P(.1, .96), ...P(.085, .77)); c.quadraticCurveTo(...P(0, .795), ...P(-.085, .77)); }, 'rgba(255,255,255,.35)'); shape(c, '#ffc72e', () => { c.moveTo(...P(-.055, .79)); c.quadraticCurveTo(...P(-.055, .89), ...P(0, .93)); c.quadraticCurveTo(...P(.055, .89), ...P(.055, .79)); c.quadraticCurveTo(...P(0, .805), ...P(-.055, .79)); }, ink); c.fillStyle = '#d21a27'; c.beginPath(); c.arc(...P(0, .85), h * .022, 0, T); c.fill();
  shape(c, '#ffffff', () => c.ellipse(...P(.03, 1.05), h * .022, h * .055, .3, 0, T), 'rgba(80,80,110,.4)'); shape(c, '#d21a27', () => c.arc(...P(.018, 1.015), h * .02, 0, T), null);
}

export const carnival = {
  flakes: 1, speed: 1.1, alpha: () => .95,
  draw(c, f, k) {
    if (f.i % 11 === 4) { c.rotate(f.p * .8); kamelle(c, 0, 0, f.s ** .4 * (k ? 1.9 : 5.5), KOELN[[0, 2, 3][f.i % 3]]); return; } if (!k && f.i % 15 === 7) { c.rotate(Math.sin(f.p) * .7); struessje(c, 0, 9, 24); return; }
    c.rotate(f.p * 1.4); c.scale(1, Math.cos(f.p * 2)); c.fillStyle = KOELN[f.i % 4]; const s = f.s * (k ? 1.5 : 2); if (f.i % 3) c.fillRect(-s, -s * .55, s * 2, s * 1.1); else { c.beginPath(); c.arc(0, 0, s * .8, 0, T); c.fill(); }
  },
  floor(c, w, y, k, dark, left) {
    const r = rng(12), cx = w / 2, cy = y * (k ? 2.4 : 1.05); c.fillStyle = '#8c0f1b'; c.fillRect(0, 0, w, y);
    c.save(); c.beginPath(); c.rect(0, 0, w, y); c.clip(); for (let n = 0, m = k ? 60 : 28; n < m; n += 2) { c.fillStyle = ['#b81825', '#c9222e', '#a81420'][(n / 2) % 3]; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(n * T / m) * w, cy + Math.sin(n * T / m) * w); c.lineTo(cx + Math.cos((n + 1) * T / m) * w, cy + Math.sin((n + 1) * T / m) * w); c.fill(); } c.restore();
    for (let x = k ? left + 33 : 95, n = 0; x < w; x += (k ? 90 : 170) * (.75 + r() * .5), n++) if (k || Math.abs(x - cx) > 230) streamer(c, x, 0, (k ? 20 : 140) * (.6 + r() * .6), k ? 2.2 : 11, KOELN[1 + n % 3], k ? 1.1 : 4.5);
    const quay = k ? 2.5 : 19; c.fillStyle = '#6b5a5e'; c.fillRect(0, y - quay, w, quay); c.fillStyle = '#b9a8a6'; c.fillRect(0, y - quay, w, k ? .8 : 4); if (!k) { c.strokeStyle = 'rgba(30,10,20,.35)'; c.lineWidth = 1; c.beginPath(); for (const [v, off] of [[4, 0], [11.5, 13]]) { c.moveTo(0, y - quay + v + 7.5); c.lineTo(w, y - quay + v + 7.5); for (let x = off; x < w; x += 26) { c.moveTo(x, y - quay + v); c.lineTo(x, y - quay + v + 7.5); } } c.stroke(); }
    const flags = (y0, sp, sag, h, step, off) => { const at = (x) => { const u = ((x + off) % sp) / sp; return y0 + sag * 4 * u * (1 - u); }; c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = k ? .8 : 1.5; c.beginPath(); for (let x = 0; x <= w; x += 5) c.lineTo(x, at(x)); c.stroke();
      for (let x = step / 2, n = 0; x < w; x += step, n++) shape(c, n % 2 ? '#ffffff' : '#e2202c', () => { const q = step * .4; c.moveTo(x - q, at(x - q)); c.lineTo(x + q, at(x + q)); c.lineTo(x, at(x) + h); }, 'rgba(90,0,10,.45)'); }; flags(k ? 0 : 3, k ? 150 : 300, k ? 3 : 24, k ? 8 : 26, k ? 14 : 32, 0);
    if (k) { funk(c, w - 235, y - 1, 36); drum(c, w * .66, y - 1, 12); return; }
    clown(c, w * .185, y - 5, 205); funk(c, w * .845, y - 5, 225); drum(c, w * .735, y - 5, 58);
    for (let x = 20, n = 0; x < w; x += 46 * (.6 + r() * .8), n++) if (n % 4 === 3) struessje(c, x, y - 1, 24); else { c.save(); c.translate(x, y - 6); c.rotate((r() - .5) * 1.2); kamelle(c, 0, 0, 7, KOELN[[0, 2, 3][n % 3]]); c.restore(); }
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .3), x = b.x + b.w / 2, y = b.y, P = (u, v) => [x + u * s, y + v * s], ink = 'rgba(50,0,60,.55)';
    const bell = (u, v) => { shape(c, '#ffd23f', () => c.arc(...P(u, v), Math.max(1.5, 5.5 * s), 0, T), 'rgba(110,70,0,.7)'); if (s > .5) { c.strokeStyle = 'rgba(110,70,0,.8)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(...P(u - 3.5, v + 1)); c.lineTo(...P(u + 3.5, v + 1)); c.moveTo(...P(u, v + 1)); c.lineTo(...P(u, v + 5)); c.stroke(); } };
    for (const [d, col] of [[-1, '#e2202c'], [1, '#ffffff']]) shape(c, col, () => { c.moveTo(...P(d * 40, -2)); c.bezierCurveTo(...P(d * 38, -22), ...P(d * 44, -30), ...P(d * 58, -16)); c.bezierCurveTo(...P(d * 54, -50), ...P(d * 20, -54), ...P(0, -30)); c.lineTo(...P(0, -2)); }, ink);
    shape(c, '#ffc72e', () => { c.moveTo(...P(-19, -2)); c.bezierCurveTo(...P(-22, -30), ...P(-12, -46), ...P(2, -62)); c.bezierCurveTo(...P(12, -46), ...P(22, -30), ...P(19, -2)); }, ink); c.fillStyle = '#1f9e4f'; for (const [u, v] of [[-7, -16], [7, -16], [0, -29], [1, -44]]) { c.beginPath(); c.arc(...P(u, v), 2.8 * s, 0, T); c.fill(); }
    bell(-58, -12); bell(58, -12); bell(2, -63); shape(c, '#1f9e4f', () => { c.moveTo(...P(-43, -7)); c.lineTo(...P(43, -7)); for (let n = 0; n < 7; n++) { const u = 43 - n * 86 / 7; c.lineTo(...P(u - 43 / 7, 11)); c.lineTo(...P(u - 86 / 7, 1)); } }, ink);
    if (s > .5) for (let n = 0; n < 7; n++) { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(...P(43 - 43 / 7 - n * 86 / 7, 11), 2.4 * s, 0, T); c.fill(); }
  },
  icon(c, b, dark, i) {
    const y = b.y; if (i % 3 === 0) { clownHead(c, b.x + b.w * .34, y - 12, 12); return; }
    if (i % 3 === 2) { struessje(c, b.x + b.w * .7, y + 2, 38); return; }
    const x = b.x + b.w / 2; for (const d of [-1.5, -.5, .5, 1.5]) koelsch(c, x + d * 11, y - 3, 21); shape(c, '#8a5a34', () => c.roundRect(x - 25, y - 5, 50, 6, 3)); c.strokeStyle = '#6b4226'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x, y - 27); c.stroke(); shape(c, '#8a5a34', () => c.arc(x, y - 28, 3.6, 0, T));
  },
};
