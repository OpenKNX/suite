import { TONES, rng, cap, T, shape, gift, star } from './season-draw.js';

function boot(c, x, y, h, kind) {
  const P = (u, v) => [x + u * h, y - v * h]; c.lineCap = 'round';
  c.strokeStyle = '#ffffff'; c.lineWidth = h * .1; c.beginPath(); c.moveTo(...P(-.2, .8)); c.lineTo(...P(-.2, 1.25)); c.quadraticCurveTo(...P(-.2, 1.42), ...P(-.36, 1.36)); c.stroke(); c.strokeStyle = '#e6343b'; c.setLineDash([h * .07, h * .12]); c.lineCap = 'butt'; c.stroke(); c.setLineDash([]);
  c.fillStyle = ['#ff9a2e', '#d8292f', '#c08a4d'][kind]; c.beginPath(); c.arc(...P(.06, 1.04), h * .15, 0, T); c.fill(); c.fillStyle = '#2b8a58'; c.beginPath(); c.moveTo(...P(-.1, .95)); c.lineTo(...P(-.02, 1.38)); c.lineTo(...P(.08, .95)); c.fill();
  shape(c, ['#c8222a', '#1f7a4a', '#c8222a'][kind], () => { c.moveTo(...P(-.32, .9)); c.lineTo(...P(-.3, 0)); c.lineTo(...P(.42, 0)); c.bezierCurveTo(...P(.56, .02), ...P(.54, .34), ...P(.34, .36)); c.quadraticCurveTo(...P(.18, .38), ...P(.16, .55)); c.lineTo(...P(.18, .9)); }, 'rgba(70,0,10,.55)');
  c.fillStyle = '#4a2418'; c.beginPath(); c.roundRect(x - .32 * h, y - .08 * h, .84 * h, .09 * h, .03 * h); c.fill(); shape(c, '#ffffff', () => c.roundRect(x - .39 * h, y - .98 * h, .64 * h, .2 * h, .1 * h), 'rgba(60,80,120,.4)');
}
function sack(c, x, y, h) {
  gift(c, x - h * .14, y - h * .68, h * .3, '#2f7fd0', '#ffffff'); gift(c, x + h * .16, y - h * .7, h * .24, '#d8292f', '#ffd23f');
  shape(c, '#a87544', () => { c.moveTo(x - h * .26, y - h * .74); c.bezierCurveTo(x - h * .6, y - h * .4, x - h * .5, y, x - h * .3, y); c.lineTo(x + h * .3, y); c.bezierCurveTo(x + h * .5, y, x + h * .6, y - h * .4, x + h * .26, y - h * .74); }, 'rgba(70,40,10,.6)');
  c.strokeStyle = '#ffd23f'; c.lineWidth = Math.max(.8, h * .06); c.beginPath(); c.moveTo(x - h * .27, y - h * .66); c.quadraticCurveTo(x, y - h * .58, x + h * .27, y - h * .66); c.stroke();
}
function nikolaus(c, x, y, h) {
  const P = (u, v) => [x + u * h, y - v * h], ink = 'rgba(60,0,10,.5)', skin = '#f3c9a5'; sack(c, x + h * .36, y, h * .4);
  c.strokeStyle = '#f2c14a'; c.lineCap = 'round'; c.lineWidth = h * .022; c.beginPath(); c.moveTo(...P(-.3, 0)); c.lineTo(...P(-.3, .84)); c.bezierCurveTo(...P(-.3, 1.02), ...P(-.12, 1), ...P(-.14, .89)); c.bezierCurveTo(...P(-.15, .82), ...P(-.23, .84), ...P(-.22, .9)); c.stroke();
  shape(c, '#c8222a', () => { c.moveTo(...P(-.1, .66)); c.quadraticCurveTo(...P(-.22, .3), ...P(-.25, 0)); c.lineTo(...P(.25, 0)); c.quadraticCurveTo(...P(.22, .3), ...P(.1, .66)); }, ink);
  c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(...P(-.045, .6)); c.lineTo(...P(-.075, 0)); c.lineTo(...P(.075, 0)); c.lineTo(...P(.045, .6)); c.fill(); c.fillStyle = '#f2c14a'; c.fillRect(x - h * .012, y - h * .4, h * .024, h * .3); c.fillRect(x - h * .045, y - h * .32, h * .09, h * .024); c.fillStyle = '#ffffff'; c.fillRect(x - h * .25, y - h * .035, h * .5, h * .035);
  for (const d of [-1, 1]) { shape(c, '#b01c24', () => { c.moveTo(...P(d * .1, .62)); c.quadraticCurveTo(...P(d * .26, .54), ...P(d * .32, .4)); c.lineTo(...P(d * .22, .36)); c.quadraticCurveTo(...P(d * .16, .44), ...P(d * .08, .46)); }, ink); c.fillStyle = skin; c.beginPath(); c.arc(...P(d * .29, .38), h * .033, 0, T); c.fill(); }
  c.fillStyle = skin; c.beginPath(); c.arc(...P(0, .7), h * .085, 0, T); c.fill();
  shape(c, '#ffffff', () => { c.moveTo(...P(-.09, .71)); c.bezierCurveTo(...P(-.13, .56), ...P(-.06, .46), ...P(0, .44)); c.bezierCurveTo(...P(.06, .46), ...P(.13, .56), ...P(.09, .71)); c.quadraticCurveTo(...P(.05, .66), ...P(0, .67)); c.quadraticCurveTo(...P(-.05, .66), ...P(-.09, .71)); }, 'rgba(90,90,120,.4)');
  c.fillStyle = '#23262e'; for (const d of [-1, 1]) { c.beginPath(); c.arc(...P(d * .033, .72), h * .0095, 0, T); c.fill(); }
  shape(c, '#d8292f', () => { c.moveTo(...P(-.095, .75)); c.quadraticCurveTo(...P(-.13, .88), ...P(0, 1.02)); c.quadraticCurveTo(...P(.13, .88), ...P(.095, .75)); c.quadraticCurveTo(...P(0, .775), ...P(-.095, .75)); }, ink); c.fillStyle = '#f2c14a'; c.fillRect(x - h * .01, y - h * .96, h * .02, h * .18); c.fillRect(x - h * .045, y - h * .89, h * .09, h * .02); c.fillRect(x - h * .095, y - h * .785, h * .19, h * .02);
}

export const nicholas = {
  flakes: 1, speed: .8, alpha: () => .85,
  draw(c, f) { if (f.i % 7) { c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, f.s, 0, T); c.fill(); return; } c.fillStyle = '#ffd766'; star(c, 0, 0, f.s * 2.1, f.p * .5); },
  floor(c, w, y, k, dark, left) {
    const r = rng(61), sky = c.createLinearGradient(0, 0, 0, y); for (const [p, col] of [[0, '#2b0d22'], [.5, '#7a1f34'], [1, '#e08a4e']]) sky.addColorStop(p, col); c.fillStyle = sky; c.fillRect(0, 0, w, y);
    c.fillStyle = '#ffe9b0'; for (let n = 0; n < (k ? 40 : 90); n++) { c.globalAlpha = .3 + r() * .6; c.beginPath(); c.arc(r() * w, r() * y * .6, (k ? .4 : .6) + r() * (k ? .4 : .9), 0, T); c.fill(); } c.globalAlpha = 1;
    const homes = k ? [w * .5, w * .5 + 19, w * .68, w * .76, w * .76 + 19] : [w * .05, w * .05 + 76, w * .245, w * .7, w * .945];
    for (const [n, x0] of homes.entries()) { if (k && x0 < 222) continue; const q = (k ? 16 : 66) * [1, .82, .9, .85, 1][n], h = (k ? 7 : 40) * [1, .8, .9, .85, 1.05][n], p = q * .42, x = x0 - q / 2, g = y - (k ? 3 : 14);
      c.fillStyle = '#421a30'; c.fillRect(x, g - h, q, h + 20); c.fillRect(x + q * .68, g - h - p * .95, q * .13, p); c.beginPath(); c.moveTo(x - q * .04, g - h); c.lineTo(x + q / 2, g - h - p); c.lineTo(x + q * 1.04, g - h); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(1.1, q * .075); c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - q * .04, g - h); c.lineTo(x + q / 2, g - h - p); c.lineTo(x + q * 1.04, g - h); c.stroke();
      c.fillStyle = '#ffd261'; for (const u of [.2, .62]) c.fillRect(x + q * u, g - h + (k ? 2 : 9), q * .17, k ? 2.4 : 12); }
    const H = k ? 5 : 22; c.fillStyle = '#f4f8fc'; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, y - H * (.75 + .25 * Math.sin(x / (k ? 40 : 130)))); c.lineTo(w, y); c.fill();
    nikolaus(c, k ? w - 235 : w * .84, y - (k ? 1 : 5), k ? 34 : 190);
    const gap = k ? left + 8 : 330; for (let x = k ? 300 : gap * .55, n = 0; x < w; x += gap * (.8 + r() * .4), n++) if (Math.abs(x - (k ? w - 235 : w * .84)) > (k ? 22 : 85)) boot(c, x, y - (k ? 1 : 4), (k ? 13 : 40) * (.9 + r() * .2), n % 3);
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .3), x = b.x + b.w / 2, y = b.y, P = (u, v) => [x + u * s, y + v * s], g = c.createLinearGradient(...P(-30, -50), ...P(30, 0)); g.addColorStop(0, '#f0444a'); g.addColorStop(1, '#b3151d');
    shape(c, g, () => { c.moveTo(...P(-38, -3)); c.bezierCurveTo(...P(-35, -34), ...P(-14, -57), ...P(13, -53)); c.bezierCurveTo(...P(38, -49), ...P(55, -34), ...P(57, -12)); c.lineTo(...P(48, -11)); c.bezierCurveTo(...P(45, -23), ...P(39, -29), ...P(30, -30)); c.bezierCurveTo(...P(36, -21), ...P(38, -12), ...P(38, -3)); }, 'rgba(90,0,0,.55)');
    c.strokeStyle = 'rgba(90,0,0,.4)'; c.lineWidth = Math.max(.6, 1.6 * s); c.beginPath(); c.moveTo(...P(30, -30)); c.quadraticCurveTo(...P(20, -40), ...P(6, -40)); c.stroke();
    const fur = (u, v, q) => { c.moveTo(x + (u + q) * s, y + v * s); c.arc(x + u * s, y + v * s, q * s, 0, T); }, puff = () => { c.beginPath(); for (let u = -39; u <= 39; u += 9.75) fur(u, u % 2 ? -3 : -1.5, 7.6); for (const [u, v, q] of [[53, -5, 8], [48, -2, 5], [58, -2, 5], [53, 1, 5.5]]) fur(u, v, q); };
    c.save(); c.shadowColor = 'rgba(20,40,80,.5)'; c.shadowBlur = 2.5; c.shadowOffsetY = 1; c.fillStyle = '#ffffff'; puff(); c.fill(); c.restore();
  },
  icon(c, b, dark, i) {
    cap(c, b.x, b.y, b.w, dark ? TONES.dark : TONES.light, { up: 6, down: 7, step: 10, seed: 21 + i * 13 }); const y = b.y - 3;
    if (i % 3 === 0) { boot(c, b.x + b.w * .32, y, 27, 0); return; }
    if (i % 3 === 1) { const x = b.x + b.w * .5; shape(c, '#ff9a2e', () => c.arc(x - 13, y - 7, 7.5, 0, T)); c.fillStyle = '#2b8a58'; c.beginPath(); c.ellipse(x - 10, y - 15, 4, 1.8, -.5, 0, T); c.fill(); shape(c, '#d8292f', () => { c.moveTo(x + 3, y - 13); c.bezierCurveTo(x + 14, y - 18, x + 15, y, x + 3, y); c.bezierCurveTo(x - 9, y, x - 8, y - 18, x + 3, y - 13); }); c.strokeStyle = '#5b3a24'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + 3, y - 13); c.lineTo(x + 5, y - 18); c.stroke();
      shape(c, '#c08a4d', () => c.ellipse(x + 18, y - 5.5, 6, 5.5, 0, 0, T)); c.strokeStyle = 'rgba(80,45,10,.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 18, y - 11); c.quadraticCurveTo(x + 15.5, y - 5, x + 18, y); c.stroke(); return; }
    sack(c, b.x + b.w * .68, y, 30);
  },
};
