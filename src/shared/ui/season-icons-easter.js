import { rng, shape, atIcon, pic } from './season-draw.js';
import { EGGS, egg, grass, flower, tulip, chick, basket, bunny } from './season-art-easter.js';

function base(c, b, dark, i) {
  const y = b.y + 1, r = rng(40 + i); if (i % 3 === 0) { const x = b.x + b.w * .34; chick(c, x, y - 7, 25); shape(c, '#ffffff', () => { c.moveTo(x - 12, y - 11); for (let n = 1; n < 7; n++) c.lineTo(x - 12 + n * 4, y - (n % 2 ? 6.5 : 11)); c.bezierCurveTo(x + 13, y - 1, x + 6, y + 1, x, y + 1); c.bezierCurveTo(x - 6, y + 1, x - 13, y - 1, x - 12, y - 11); }, 'rgba(70,60,100,.5)'); return; }
  if (i % 3 === 1) { const x = b.x + b.w / 2; for (const [u, n, t] of [[-12, 0, -.25], [12, 2, .25], [0, 1, 0]]) egg(c, x + u, y - 5, 21, EGGS[n], t); c.lineCap = 'round'; for (let n = 0; n < 34; n++) { c.strokeStyle = ['#a8763c', '#c9964f', '#8a5d2c'][n % 3]; c.lineWidth = 1.6; const u = (r() - .5) * 46, v = r() * 8; c.beginPath(); c.moveTo(x + u - 7, y - v); c.quadraticCurveTo(x + u, y - v + 3 - r() * 4, x + u + 7, y - v - r() * 2); c.stroke(); } return; }
  bunny(c, b.x + b.w * .68, y, 40); grass(c, b.x + b.w * .4, b.x + b.w - 1, y, 7, r);
}

export const easterIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { l('#4a3f52', 'M-8 -8 V0 M-3 -7 V0 M5 -7 V0 M10 -8 V0', 2.6); for (const [u, v, q] of [[-11, -13, 6], [-5, -18, 6.5], [3, -19, 6.5], [9, -14, 6.5], [-6, -10, 6], [3, -9, 6.5], [0, -14, 8]]) o('#ffffff', u, v, q, q, 0, 'rgba(90,80,120,.3)'); o('#ffffff', 0, -14, 10, 7, 0, null); o('#4a3f52', 16, -23, 5, 6.4, -.25); o('#4a3f52', 10, -25, 4, 1.9, .5); o('#4a3f52', 21, -26, 3.6, 1.8, -.6); o('#ffffff', 14.5, -29, 4.4, 3.4); o('#ffffff', 14.6, -24, 1.4, 1.4, 0, null); o('#ffffff', 18.4, -24, 1.4, 1.4, 0, null); o('#1d1826', 14.9, -23.8, .7, .7, 0, null); o('#1d1826', 18.2, -23.8, .7, .7, 0, null); flower(c, 6, -29, 5, '#ff9ec4'); })),
  atIcon((c, x, y) => basket(c, x, y, 34)),
  atIcon((c, x, y) => { tulip(c, x - 11, y, 29, '#ffd23f'); tulip(c, x + 11, y, 30, '#ff9ec4'); tulip(c, x, y, 37, '#ff5d73'); }),
];
