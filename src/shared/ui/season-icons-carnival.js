import { T, shape, atIcon, pic } from './season-draw.js';
import { KOELN, clownHead, drum, kamelle, struessje } from './season-art-carnival.js';

function koelsch(c, x, y, h) { const q = h * .17; shape(c, '#ffc53a', () => c.rect(x - q, y - h * .8, q * 2, h * .8), 'rgba(255,255,255,.95)'); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x - q * .6, y - h * .72, q * .4, h * .6); c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(x - q * 1.1, y - h, q * 2.2, h * .25, q * .7); c.fill(); }

function base(c, b, dark, i) {
  const y = b.y; if (i % 3 === 0) { clownHead(c, b.x + b.w * .34, y - 12, 12); return; }
  if (i % 3 === 2) { struessje(c, b.x + b.w * .7, y + 2, 38); return; }
  const x = b.x + b.w / 2; for (const d of [-1.5, -.5, .5, 1.5]) koelsch(c, x + d * 11, y - 3, 21); shape(c, '#8a5a34', () => c.roundRect(x - 25, y - 5, 50, 6, 3)); c.strokeStyle = '#6b4226'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x, y - 27); c.stroke(); shape(c, '#8a5a34', () => c.arc(x, y - 28, 3.6, 0, T));
}

export const carnivalIcons = [
  ...[0, 1, 2].map((i) => (c, b, dark) => base(c, b, dark, i)),
  atIcon((c, x, y) => drum(c, x, y, 34)),
  atIcon((c, x, y) => { const Y = y - 11; for (const [d, col, a] of [[-15, '#1f9e4f', -.5], [0, '#ffc72e', 0], [15, '#ffffff', .5]]) { c.save(); c.translate(x + d * .7, Y - 5); c.rotate(a); shape(c, col, () => { c.moveTo(-4, 0); c.quadraticCurveTo(-7, -14, 0, -23); c.quadraticCurveTo(7, -14, 4, 0); }); c.restore(); }
    shape(c, '#e2202c', () => { c.moveTo(x, Y - 7); c.bezierCurveTo(x + 12, Y - 13, x + 27, Y - 11, x + 26, Y - 4); c.bezierCurveTo(x + 24, Y + 9, x + 8, Y + 11, x, Y + 3); c.bezierCurveTo(x - 8, Y + 11, x - 24, Y + 9, x - 26, Y - 4); c.bezierCurveTo(x - 27, Y - 11, x - 12, Y - 13, x, Y - 7); }, '#ffc72e'); c.fillStyle = '#2b0a12'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(x + d * 12, Y - 1, 6, 3.4, d * .25, 0, T); c.fill(); } }),
  atIcon((c, x, y) => { for (const [u, v, n, a] of [[-9, -27, 0, -.5], [8, -28, 2, .5], [0, -32, 3, .1]]) { c.save(); c.translate(x + u, y + v); c.rotate(a); kamelle(c, 0, 0, 6, KOELN[n]); c.restore(); } pic(c, x, y, (f) => { f('#ffffff', 'M-15 -24 L15 -24 L18 0 H-18Z'); c.save(); c.clip(new Path2D('M-15 -24 L15 -24 L18 0 H-18Z')); for (const u of [-14, -4, 6, 16]) f('#e2202c', `M${u - 3} -25 H${u + 2} L${u + 3} 0 H${u - 3.5}Z`, null); c.restore(); f('#ffc72e', 'M-16 -26 H16 V-21.5 H-16Z'); }); c.save(); c.translate(x + 23, y - 5); c.rotate(.3); kamelle(c, 0, 0, 5, KOELN[2]); c.restore(); }),
];
