import { TONES, cap, T, shape, snowIcon, pic, eyes } from './season-draw.js';
import { boot, sack } from './season-art-nicholas.js';

function base(c, b, dark, i) {
  cap(c, b.x, b.y, b.w, dark ? TONES.dark : TONES.light, { up: 6, down: 7, step: 10, seed: 21 + i * 13 }); const y = b.y - 3;
  if (i % 3 === 0) { boot(c, b.x + b.w * .32, y, 27, 0); return; }
  if (i % 3 === 1) { const x = b.x + b.w * .5; shape(c, '#ff9a2e', () => c.arc(x - 13, y - 7, 7.5, 0, T)); c.fillStyle = '#2b8a58'; c.beginPath(); c.ellipse(x - 10, y - 15, 4, 1.8, -.5, 0, T); c.fill(); shape(c, '#d8292f', () => { c.moveTo(x + 3, y - 13); c.bezierCurveTo(x + 14, y - 18, x + 15, y, x + 3, y); c.bezierCurveTo(x - 9, y, x - 8, y - 18, x + 3, y - 13); }); c.strokeStyle = '#5b3a24'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + 3, y - 13); c.lineTo(x + 5, y - 18); c.stroke();
    shape(c, '#c08a4d', () => c.ellipse(x + 18, y - 5.5, 6, 5.5, 0, 0, T)); c.strokeStyle = 'rgba(80,45,10,.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 18, y - 11); c.quadraticCurveTo(x + 15.5, y - 5, x + 18, y); c.stroke(); return; }
  sack(c, b.x + b.w * .68, y, 30);
}

export const nicholasIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  snowIcon(3, () => TONES.light, (c, x, y) => pic(c, x, y, (f, o, l) => { l('rgba(80,40,10,.6)', 'M-5 -14 L-13 -19 M5 -14 L13 -19 M-4 -7 L-7 -3 M4 -7 L7 -3', 9); l('#b8713a', 'M-5 -14 L-13 -19 M5 -14 L13 -19 M-4 -7 L-7 -3 M4 -7 L7 -3', 7.4); o('#b8713a', 0, -12, 7.6, 8.4, 0, null); o('#b8713a', 0, -26, 8.6); l('#ffffff', 'M-15 -16.5 L-13 -22 M15 -16.5 L13 -22 M-10 -4.5 L-4.5 -1.5 M10 -4.5 L4.5 -1.5', 1.3); eyes(o, 0, -27.5, 1.3, 3.2); l('#ffffff', 'M-3.6 -23.6 Q0 -20.4 3.6 -23.6', 1.4); for (const [v, col] of [[-15, '#e2403f'], [-9.5, '#3fa348']]) o(col, 0, v, 1.7); })),
  snowIcon(4, () => TONES.light, (c, x, y) => pic(c, x, y, (f, o, l) => { l('#f2c14a', 'M17 0 V-28 C17 -38 30 -36 27 -28 C25 -23 20 -26 22 -29', 2.4); f('#a5141c', 'M-15 -6 Q-19 -25 -2 -37 Q13 -25 11 -6Z'); f('#d8292f', 'M-16 -4 Q-20 -22 -4 -36 Q11 -22 9 -4 Q-3 -1 -16 -4Z'); l('#f2c14a', 'M-3.8 -32 V-10 M-9.5 -21 H2', 2.6); f('#f2c14a', 'M-16.6 -8 Q-4 -5 9.3 -8 V-3 Q-3 0 -16.3 -3Z'); for (const u of [-11, -3.5, 4]) o('#2f7fd0', u, -4.2, 1.3, 1.3, 0, null); })),
  snowIcon(5, () => TONES.light, (c, x, y) => pic(c, x, y, (f, o, l) => { for (const d of [-1, 1]) { c.save(); c.scale(d, 1); const s = 'M-9 -1 L5 -25 C9 -33 21 -28 17 -20'; l('rgba(90,0,10,.5)', s, 7); l('#ffffff', s, 5.6); c.setLineDash([3.4, 4.2]); c.lineCap = 'butt'; l('#e2303a', s, 5.6); c.setLineDash([]); c.lineCap = 'round'; c.restore(); } f('#2b9a4f', 'M0 -13 Q-11 -20 -12 -12 Q-10 -6 0 -13Z M0 -13 Q11 -20 12 -12 Q10 -6 0 -13Z'); o('#ffd23f', 0, -13, 2.8); })),
];
