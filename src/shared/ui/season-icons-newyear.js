import { T, shape, RIM, atIcon, pic, eyes } from './season-draw.js';
import { glass, bottle } from './season-art-newyear.js';

function spark(c, x, y, q) { c.beginPath(); for (let n = 0; n < 8; n++) { const a = n * T / 8 - T / 4, v = n % 2 ? q * .22 : q; c.lineTo(x + Math.cos(a) * v, y + Math.sin(a) * v); } c.fill(); }
const clover = (c, x, y, q) => { for (let n = 0; n < 4; n++) { c.save(); c.translate(x, y); c.rotate(n * T / 4 + T / 8); c.scale(q, q); shape(c, '#6fd04c', () => { c.moveTo(0, 0); c.bezierCurveTo(-7, -3, -4.5, -9, 0, -6); c.bezierCurveTo(4.5, -9, 7, -3, 0, 0); }, 'rgba(25,80,20,.7)'); c.restore(); } };

function base(c, b, dark, i) {
  const y = b.y; if (i % 3 === 0) { const x = b.x + b.w * .36; glass(c, x - 13, y + 1, 36, .2); glass(c, x + 13, y + 1, 36, -.2); c.fillStyle = '#fff6cf'; spark(c, x, y - 40, 7); return; }
  if (i % 3 === 2) { bottle(c, b.x + b.w * .62, y + 1, 30, .2); return; }
  const x = b.x + b.w / 2, eye = (u, v, q, col) => { c.fillStyle = col; c.beginPath(); c.arc(x + u, y + v, q, 0, T); c.fill(); }; c.fillStyle = '#f58aa8'; for (const u of [-10, -4, 5, 11]) c.fillRect(x + u - 2, y - 6, 4, 6); c.strokeStyle = '#f58aa8'; c.lineWidth = 2; c.beginPath(); c.arc(x - 18, y - 14, 3, 0, 4.6); c.stroke();
  shape(c, '#ffa9c2', () => c.ellipse(x, y - 12, 17, 10.5, 0, 0, T), 'rgba(120,30,60,.5)'); shape(c, '#ffa9c2', () => c.arc(x + 14, y - 17, 8.5, 0, T), 'rgba(120,30,60,.5)'); shape(c, '#f58aa8', () => { c.moveTo(x + 7, y - 23); c.lineTo(x + 8, y - 31); c.lineTo(x + 14, y - 25); }, 'rgba(120,30,60,.5)'); shape(c, '#f58aa8', () => c.ellipse(x + 19, y - 15, 3.6, 3, 0, 0, T), 'rgba(120,30,60,.5)'); eye(13, -19, 1.2, '#23262e'); eye(18, -15, .7, '#7a2040'); eye(20.5, -15, .7, '#7a2040');
  c.strokeStyle = '#3f9a3a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x + 21, y - 12); c.quadraticCurveTo(x + 27, y - 14, x + 28, y - 21); c.stroke(); for (let n = 0; n < 4; n++) { c.save(); c.translate(x + 28, y - 23); c.rotate(n * T / 4 + T / 8); shape(c, '#7ddb55', () => { c.moveTo(0, 0); c.bezierCurveTo(-7, -3, -4.5, -9, 0, -6); c.bezierCurveTo(4.5, -9, 7, -3, 0, 0); }, 'rgba(25,80,20,.6)'); c.restore(); }
}

export const newyearIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { c.rotate(.22); l('#c98545', 'M0 0 V-16', 2.2); f('#e2403f', 'M-5.5 -11 H5.5 V-28 H-5.5Z'); f('#ffd34d', 'M-5.5 -16 H5.5 V-19.5 H-5.5Z M-5.5 -23 H5.5 V-26 H-5.5Z', null); f('#2f7fd0', 'M-7.5 -28 H7.5 L0 -39Z'); f('#ff9a3d', 'M-3.5 -11 L-6 -3 L-1.5 -6 L0 0 L1.8 -6 L6 -3 L3.5 -11Z', null); c.fillStyle = '#fff6cf'; spark(c, -13, -30, 5); spark(c, 13, -17, 4); })),
  atIcon((c, x, y) => { pic(c, x, y, (f, o, l) => { l('#7a4c05', 'M-9 -3 C-24 -36 24 -36 9 -3', 8.4); l('#f0b93c', 'M-9 -3 C-24 -36 24 -36 9 -3', 6.6); l('#fff0b8', 'M-13.6 -14 C-14 -24 -6 -28 0 -28', 1.2); for (const [u, v] of [[-11.5, -8], [-13.4, -16], [-8.5, -25], [8.5, -25], [13.4, -16], [11.5, -8]]) o('#6b4204', u, v, 1.2, 1.2, 0, null); l('#3f9a3a', 'M0 -13 Q1 -6 4 -2', 1.7); }); clover(c, x, y - 14, .95); }),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => {
    l('#c98545', 'M12 0 L17 -35 M19 0 L24 -35 M13 -7 L20 -7 M14 -14 L21 -14 M15 -21 L22 -21 M16 -28 L23 -28', 1.8); f('#2a2738', 'M-7 0 L-6 -20 H7 L8 0 H2 L.5 -9 L-1 0Z', RIM); l('#2a2738', 'M6 -18 L14 -13 M-6 -18 L-12 -12', 4.2); o('#f5cfae', 14.5, -12.5, 2, 2, 0, null); o('#f5cfae', -12.5, -11.5, 2, 2, 0, null); o('#f5cfae', 0, -24.5, 5.4); eyes(o, 0, -25, .9, 2); l('#a5141c', 'M-2 -22.3 Q0 -20.8 2 -22.3', 1);
    f('#2a2738', 'M-5 -28 V-38 H5 V-28Z M-8 -29.5 H8 V-27 H-8Z', RIM); for (const v of [-17, -13]) o('#ffd34d', .5, v, 1.1, 1.1, 0, null); l('#8f5a2b', 'M-13 -3 V-30', 1.5); l('#3a3550', 'M-13 -33 L-19 -37 M-13 -33 L-20 -33 M-13 -33 L-18 -28 M-13 -33 L-13 -40 M-13 -33 L-8 -38 M-13 -33 L-8 -29', 1.8); })),
];
