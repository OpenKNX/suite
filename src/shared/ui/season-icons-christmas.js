import { TONES, rng, cap, T, shape, gift, star, glow, snowIcon, pic, eyes } from './season-draw.js';
import { fir } from './season-art-christmas.js';

function base(c, b, dark, i) {
  cap(c, b.x, b.y, b.w, dark ? TONES.dark : TONES.light, { up: 6, down: 7, step: 10, seed: 21 + i * 13 }); const y = b.y - 3;
  if (i % 3 === 0) { fir(c, b.x + b.w * .3, y, 38, rng(3), true); return; }
  if (i % 3 === 1) { gift(c, b.x + b.w * .42, y, 24, '#d8292f', '#ffd23f'); gift(c, b.x + b.w * .68, y, 16, '#2f7fd0', '#ffffff'); return; }
  const x = b.x + b.w * .7, eye = (u, v, q, col) => { c.fillStyle = col; c.beginPath(); c.arc(x + u, y + v, q, 0, T); c.fill(); };
  shape(c, '#ffffff', () => c.arc(x, y - 8, 9.5, 0, T), 'rgba(40,70,110,.45)'); shape(c, '#ffffff', () => c.arc(x, y - 22, 7, 0, T), 'rgba(40,70,110,.45)');
  c.fillStyle = '#d8292f'; c.beginPath(); c.roundRect(x - 7, y - 18, 14, 3.6, 1.8); c.rect(x + 2, y - 16, 3.4, 8); c.fill(); c.fillStyle = '#23262e'; c.fillRect(x - 8, y - 29, 16, 2.2); c.fillRect(x - 5, y - 37, 10, 9);
  eye(-2.4, -23.5, 1, '#23262e'); eye(2.4, -23.5, 1, '#23262e'); eye(0, -9.5, 1.1, '#23262e'); eye(0, -5, 1.1, '#23262e'); shape(c, '#ff8a24', () => { c.moveTo(x, y - 22.6); c.lineTo(x + 8, y - 20.8); c.lineTo(x, y - 19.8); }, null);
}

export const christmasIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  snowIcon(3, () => TONES.light, (c, x, y) => pic(c, x, y, (f, o, l) => { l('#7a4f2e', 'M-6 -24 Q-13 -28 -12 -37 M-11 -30 L-18 -34 M6 -24 Q13 -28 12 -37 M11 -30 L18 -34', 2.4); for (const d of [-1, 1]) o('#a8703f', d * 11.5, -20, 5, 2.6, d * -.35); f('#a8703f', 'M-8.5 -21 Q-8 -28 0 -28 Q8 -28 8.5 -21 Q8 -9 6.5 -5 Q3 -.5 0 -.5 Q-3 -.5 -6.5 -5 Q-8 -9 -8.5 -21Z'); o('#e6c49c', 0, -6, 6, 5.2, 0, null); eyes(o, 0, -17.5, 1.5, 3.6); o('#ff3b3b', 0, -8.6, 3.2, 2.8, 0, 'rgba(120,0,0,.6)'); o('#ffffff', -1, -9.6, .9, .7, 0, null); l('#7a4f2e', 'M-2.4 -3.6 Q0 -2 2.4 -3.6', 1); })),
  snowIcon(4, () => TONES.light, (c, x, y) => { glow(c, x, y - 31, 19); pic(c, x, y, (f, o, l) => { f('#f7f0dc', 'M-5.5 -4 V-24 Q0 -21.5 5.5 -24 V-4Z'); f('#ffffff', 'M-5.5 -24 Q0 -27 5.5 -24 V-17 Q4 -13 2.8 -18 Q0 -22 -1.5 -17 Q-3.5 -14 -5.5 -20Z', null); l('#4a3a2a', 'M0 -25 V-28', 1.2); f('#ffb52e', 'M0 -39 Q6 -31 0 -27 Q-6 -31 0 -39Z', null); f('#fff3b0', 'M0 -34 Q2.6 -30 0 -28 Q-2.6 -30 0 -34Z', null); for (const [a, col] of [[-1, '#2b8a4a'], [1, '#237a40']]) { f(col, `M0 -3 Q${a * 6} -13 ${a * 13} -9 Q${a * 16} -8 ${a * 21} -4 Q${a * 14} 1 0 0Z`); l('rgba(210,255,210,.55)', `M${a * 2} -3 Q${a * 10} -6 ${a * 18} -4`, .9); } for (const [u, v] of [[-3, -3], [3, -3], [0, -6.4]]) o('#e2303a', u, v, 2.6); }); }),
  snowIcon(5, () => TONES.light, (c, x, y) => { for (const [u, q, a, b] of [[-14, 9, '#ffd966', '#b87a00'], [14, 9, '#7cc4ff', '#1b5fa8'], [0, 11.5, '#ff7a7a', '#a5141c']]) { const g = c.createRadialGradient(x + u - q * .4, y - q * 1.4, 1, x + u, y - q, q * 1.15); g.addColorStop(0, '#ffffff'); g.addColorStop(.28, a); g.addColorStop(1, b); shape(c, '#e0b84a', () => c.rect(x + u - 2.6, y - q * 2 - 3, 5.2, 4)); c.strokeStyle = '#e0b84a'; c.lineWidth = 1.3; c.beginPath(); c.arc(x + u, y - q * 2 - 5, 2.1, 0, T); c.stroke(); shape(c, g, () => c.arc(x + u, y - q, q, 0, T), 'rgba(40,10,20,.45)'); } star(Object.assign(c, { fillStyle: 'rgba(255,255,255,.85)' }), x, y - 11, 4.6); }),
];
