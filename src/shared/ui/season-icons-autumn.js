import { rng, T, shape, atIcon, pic, eyes } from './season-draw.js';
import { LEAVES, leaf } from './season-art-autumn.js';

function base(c, b, dark, i) {
  const x = b.x + b.w * [.3, .5, .7][i % 3], y = b.y + 1;
  if (i % 3 === 0) { shape(c, '#f6ead2', () => { c.moveTo(x - 5, y); c.quadraticCurveTo(x - 3, y - 9, x - 4, y - 14); c.lineTo(x + 4, y - 14); c.quadraticCurveTo(x + 3, y - 9, x + 5, y); });
    shape(c, '#d8352a', () => { c.moveTo(x - 15, y - 12); c.bezierCurveTo(x - 13, y - 32, x + 13, y - 32, x + 15, y - 12); c.quadraticCurveTo(x, y - 8, x - 15, y - 12); });
    c.fillStyle = '#fff'; for (const [u, v, q] of [[-7, -16, 2.2], [1, -21, 2.6], [8, -15, 2]]) { c.beginPath(); c.arc(x + u, y + v, q, 0, T); c.fill(); }
  } else if (i % 3 === 1) { c.save(); c.translate(x, y - 11); c.rotate(.25);
    shape(c, '#c98a3a', () => { c.moveTo(-8, -3); c.quadraticCurveTo(-8, 9, 0, 13); c.quadraticCurveTo(8, 9, 8, -3); }); shape(c, '#7d5227', () => { c.moveTo(-10, -2); c.quadraticCurveTo(-8, -12, 0, -12); c.quadraticCurveTo(8, -12, 10, -2); c.quadraticCurveTo(0, 1, -10, -2); });
    c.strokeStyle = '#7d5227'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -11); c.lineTo(2, -16); c.stroke(); c.restore();
  } else { shape(c, '#7a3516', () => { c.moveTo(x - 12, y - 6); c.bezierCurveTo(x - 12, y - 18, x - 3, y - 17, x, y - 21); c.bezierCurveTo(x + 3, y - 17, x + 12, y - 18, x + 12, y - 6); c.quadraticCurveTo(x, y + 6, x - 12, y - 6); });
    shape(c, '#e3bd8c', () => c.ellipse(x, y - 3, 8, 3.2, 0, 0, T), null); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(x - 5, y - 12, 2, 3, .5, 0, T); c.fill(); }
  const r = rng(60 + i); for (const d of [-1, 1]) { c.save(); c.translate(x + d * 17, y - 3); c.rotate(d * (1 + r() * .5)); leaf(c, 6, LEAVES[(i + d + 5) % 5]); c.restore(); }
}

export const autumnIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  atIcon((c, x, y) => { pic(c, x, y, (f, o, l) => { const p = []; for (let n = 0; n <= 14; n++) { const a = Math.PI + n * Math.PI / 14, q = n % 2 ? 1 : .78; p.push(`${(Math.cos(a) * 19 * q - 3).toFixed(1)} ${(Math.sin(a) * 23 * q - 2).toFixed(1)}`); } f('#6b4a33', `M${p.join(' L')} L15 -1 H-20Z`); f('#e9c79d', 'M6 -15 Q14 -14 22 -6 Q20 -1 14 -1 H3 Q0 -9 6 -15Z'); o('#23202e', 22, -6, 2, 2, 0, null); o('#23202e', 12.5, -9, 1.3, 1.3, 0, null); o('#d9ac7a', 5, -12.5, 3, 3.4); l('#7a5236', 'M15 -3.6 Q17 -2.6 19 -3.8', 1); for (const u of [-11, -2, 8]) o('#d9ac7a', u, -.6, 3, 1.6); }); c.save(); c.translate(x - 7, y - 22); c.rotate(.6); leaf(c, 6, '#f2b632'); c.restore(); }),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { l('#fff3d6', 'M-3 -11 Q-14 -8 -8 -3 Q-2 1 -14 0', 1.4); for (const [u, v, col] of [[-10, -8, '#e2403f'], [-6, -2, '#2f9fd0']]) f(col, `M${u} ${v} l-4 -2.6 v5.2Z M${u} ${v} l4 -2.6 v5.2Z`); c.save(); c.translate(3, -22); c.rotate(.3); f('#e2403f', 'M0 -17 L-12 -3 H0Z', null); f('#ffd23f', 'M0 -17 L12 -3 H0Z', null); f('#2f9fd0', 'M-12 -3 L0 13 V-3Z', null); f('#58b368', 'M12 -3 L0 13 V-3Z', null); f(null, 'M0 -17 L12 -3 L0 13 L-12 -3Z', 'rgba(60,30,0,.6)', 1.1); eyes(o, 0, -5, 1.3, 3.4); l('#4a2410', 'M-3.6 0 Q0 3.6 3.6 0', 1.3); c.restore(); })),
  atIcon((c, x, y) => pic(c, x, y, (f, o, l) => { f('#c9662b', 'M-5 -2 Q-24 -3 -21 -20 Q-19 -36 -7 -34 Q1 -32 -3 -25 Q-7 -28 -10 -23 Q-13 -14 -3 -9Z'); f('#e58a45', 'M-9 -5 Q-19 -8 -17 -20 Q-15 -30 -8 -30 Q-14 -22 -12 -14 Q-11 -9 -5 -7Z', null); o('#c9662b', 3, -10, 8.5, 10); o('#fbe3c4', 6, -9, 4.8, 7.5, 0, null); o('#c9662b', 5, -1.6, 6.5, 2.4); f('#c9662b', 'M2 -29 L2 -36 L6.5 -30Z M9 -30 L12 -36 L12.5 -28Z'); o('#c9662b', 7, -24, 7.6, 6.6); o('#fbe3c4', 11, -21.5, 3.6, 2.8, 0, null); o('#23202e', 8.5, -25.5, 1.4, 1.4, 0, null); o('#4a2410', 14.3, -23, 1.3, 1.1, 0, null); o('#a8652c', 13.5, -11, 3.2, 4); f('#6b4226', 'M9.8 -13 Q13.5 -18.5 17.2 -13Z'); l('#c9662b', 'M5 -14 Q9 -14 11.5 -11', 3.2); })),
];
