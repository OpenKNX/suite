import { T, glow, RIM, atIcon, pic } from './season-draw.js';
import { NIGHT, pumpkin, web, ghost } from './season-art-halloween.js';

function base(c, b, dark, i) {
  if (i % 3 === 0) { const x = b.x + b.w * .32; glow(c, x, b.y - 10, 34); pumpkin(c, x, b.y + 3, 34); return; }
  if (i % 3 === 2) { ghost(c, b.x + b.w * .68, b.y - 13, 15); return; }
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1; web(c, b.x + b.w, b.y, 36, Math.PI / 2);
  const x = b.x + 15, y = b.y + 24; c.strokeStyle = NIGHT; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, b.y); c.lineTo(x, y);
  for (const d of [-1, 1]) for (const v of [-4, -1.5, 1.5, 4]) { c.moveTo(x, y); c.quadraticCurveTo(x + d * 6, y + v * 1.3 - 5, x + d * 10, y + v * 1.6 + 2); } c.stroke();
  c.fillStyle = NIGHT; c.beginPath(); c.arc(x, y - 1, 5.2, 0, T); c.arc(x, y + 5, 3.2, 0, T); c.fill(); c.fillStyle = '#ff4d3d'; for (const d of [-1, 1]) { c.beginPath(); c.arc(x + d * 1.3, y + 6, .9, 0, T); c.fill(); }
}

export const halloweenIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { l(RIM, 'M-13 -12 Q-24 -16 -19 -30 Q-17 -35 -13 -33', 5); l('#1d1428', 'M-13 -12 Q-24 -16 -19 -30 Q-17 -35 -13 -33', 3.6); f('#1d1428', 'M-15 0 L-14 -13 Q-7 -25 5 -17 L6 -23 L5 -33 L10.5 -28.5 H15.5 L21 -33 L20.5 -22 Q19 -16 13 -15.5 L12 0 H8 L7 -9 Q-2 -12 -9 -8 L-11 0Z', RIM); for (const d of [-1, 1]) { o('#ffe14d', 13 + d * 3.6, -23.5, 2, 2.2, 0, null); o('#1d1428', 13 + d * 3.6, -23.5, .7, 1.9, 0, null); } o('#ff8fab', 13, -20, 1.1, .8, 0, null); })),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { for (const u of [-9, 9]) l('#1d1428', `M${u} -3 L${u * 1.25} 0`, 3.4); f('#2a2038', 'M-16 -21 Q-23 -2 0 -1 Q23 -2 16 -21Z', RIM); o('#2a2038', 0, -21, 18, 4.6, 0, RIM); o('#7ee04a', 0, -21.5, 14.5, 3.2, 0, null); f('#7ee04a', 'M-14 -21 Q-13 -10 -11 -13 Q-9 -16 -8 -19Z M4 -19 Q5 -8 7.5 -11 Q9 -15 9 -20Z', null); for (const [u, v, q] of [[-6, -25, 3.4], [3, -28, 4], [8, -24, 2.4], [-2, -34, 2.2], [6, -36, 1.6]]) o('rgba(150,240,95,.9)', u, v, q, q, 0, 'rgba(40,110,20,.6)'); l('rgba(255,255,255,.35)', 'M-13 -14 Q-13 -8 -9 -5', 1.6); })),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { l('#6b4226', 'M-21 -1.5 H21', 3); f('#8a5a3a', 'M-12 -25 L-13 -36 L-6 -31 Q0 -33 6 -31 L13 -36 L12 -25 Q16 -10 8 -3 H-8 Q-16 -10 -12 -25Z', RIM); o('#e3bd8c', 0, -11, 7, 7.6, 0, null); l('#a8763c', 'M-4 -14 l2 2 l2 -2 l2 2 l2 -2 M-3 -9 l1.5 1.6 l1.5 -1.6 l1.5 1.6 l1.5 -1.6', 1.1); f('#6b4226', 'M-12.5 -22 Q-18 -10 -9 -5 Q-7 -14 -12.5 -22Z M12.5 -22 Q18 -10 9 -5 Q7 -14 12.5 -22Z', null); for (const d of [-1, 1]) { o('#ffe9ae', d * 5.2, -24.5, 5, 5, 0, 'rgba(70,35,10,.6)'); o('#1d1428', d * 4.9, -24.5, 2.4, 2.4, 0, null); o('#ffffff', d * 4.9 + .8, -25.4, .8, .8, 0, null); } f('#ff9a2e', 'M-2.2 -22 H2.2 L0 -17.5Z'); l('#ff9a2e', 'M-5 -2.6 v2.4 M-3 -2.6 v2.4 M3 -2.6 v2.4 M5 -2.6 v2.4', 1.5); })),
];
