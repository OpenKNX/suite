import { TONES, rng, cap, T, shape, gift } from './season-draw.js';

const LIGHTS = ['#ffd23f', '#ff5d5d', '#5cc4ff', '#ffffff', '#ff9a3d'];
function fir(c, x, y, h, r, deco) {
  c.fillStyle = '#5b3a24'; c.fillRect(x - h * .05, y - h * .12, h * .1, h * .12);
  for (let n = 0; n < 3; n++) { const top = y - h * (.5 + n * .25), base = y - h * (.1 + n * .24), q = h * (.36 - n * .085);
    c.fillStyle = deco ? ['#1c6b43', '#237a4d', '#2b8a58'][n] : '#3f6f86'; c.beginPath(); c.moveTo(x, top); c.lineTo(x + q, base); c.quadraticCurveTo(x, base + h * .06, x - q, base); c.fill();
    c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.moveTo(x, top); c.lineTo(x + q * .42, top + (base - top) * .42); c.quadraticCurveTo(x + q * .15, top + (base - top) * .3, x, top + (base - top) * .48); c.quadraticCurveTo(x - q * .15, top + (base - top) * .3, x - q * .42, top + (base - top) * .42); c.fill(); }
  if (!deco) return;
  for (const [u, v, n] of [[-.2, .17, 0], [.02, .2, 1], [.22, .16, 2], [-.12, .4, 3], [.13, .41, 4], [-.04, .6, 1], [.06, .73, 0]]) { const px = x + u * h, py = y - v * h, q = Math.max(.7, h * .026); c.save(); c.shadowColor = LIGHTS[n]; c.shadowBlur = h * .1; c.fillStyle = LIGHTS[n]; c.beginPath(); c.arc(px, py, q, 0, T); c.fill(); c.restore(); }
  c.save(); c.shadowColor = '#ffd23f'; c.shadowBlur = h * .16; c.fillStyle = '#ffe27a'; c.beginPath(); for (let n = 0; n < 10; n++) { const a = -Math.PI / 2 + n * T / 10, q = h * (n % 2 ? .035 : .085); c.lineTo(x + Math.cos(a) * q, y - h * 1.02 + Math.sin(a) * q); } c.fill(); c.restore();
}
function house(c, x, y, q) {
  const h = q * .55, big = q > 20; c.fillStyle = '#6d3626'; c.fillRect(x + q * .2, y - h * 1.95, q * .13, h * .8); c.fillStyle = '#fff'; c.fillRect(x + q * .18, y - h * 2, q * .17, h * .12); c.fillStyle = '#9a4f36'; c.fillRect(x - q / 2, y - h, q, h);
  if (big) for (const [u, v, a] of [[.3, 2.25, .5], [.36, 2.55, .35], [.31, 2.9, .22]]) { c.fillStyle = `rgba(255,255,255,${a})`; c.beginPath(); c.arc(x + u * q, y - v * h, q * .06 * v * .6, 0, T); c.fill(); }
  c.save(); c.shadowColor = '#ffc94d'; c.shadowBlur = q * .3; c.fillStyle = '#ffdc73'; for (const u of [-.35, .13]) c.fillRect(x + u * q, y - h * .72, q * .22, h * .42); c.restore();
  c.strokeStyle = '#6d3626'; c.lineWidth = Math.max(.5, q * .02); for (const u of [-.35, .13]) { c.beginPath(); c.moveTo(x + (u + .11) * q, y - h * .72); c.lineTo(x + (u + .11) * q, y - h * .3); c.moveTo(x + u * q, y - h * .51); c.lineTo(x + (u + .22) * q, y - h * .51); c.stroke(); }
  c.fillStyle = '#5a2b1d'; c.fillRect(x - q * .08, y - h * .62, q * .15, h * .62); shape(c, '#ffffff', () => { c.moveTo(x - q * .62, y - h * .92); c.lineTo(x - q * .3, y - h * 1.7); c.lineTo(x + q * .3, y - h * 1.7); c.lineTo(x + q * .62, y - h * .92); c.quadraticCurveTo(x, y - h * .78, x - q * .62, y - h * .92); }, 'rgba(60,90,140,.4)');
}
function sleigh(c, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, s); c.rotate(-.12); c.strokeStyle = c.fillStyle = '#14213f'; c.lineCap = c.lineJoin = 'round';
  for (const [dx, dy] of [[14, 0], [62, -3]]) { c.save(); c.translate(dx, dy); c.beginPath(); c.ellipse(0, 0, 14, 6, -.1, 0, T); c.fill(); c.lineWidth = 6; c.beginPath(); c.moveTo(11, -3); c.lineTo(18, -14); c.stroke(); c.beginPath(); c.ellipse(22, -16, 6.5, 3.6, .35, 0, T); c.fill();
    c.lineWidth = 2.4; c.beginPath(); for (const [a, b, e, f] of [[9, 3, 19, 9], [6, 4, 13, 14], [-9, 3, -17, 11], [-11, 2, -22, 6]]) { c.moveTo(a, b); c.lineTo(e, f); } c.stroke(); c.lineWidth = 1.7; c.beginPath(); for (const d of [0, 4]) { c.moveTo(17 + d, -19); c.quadraticCurveTo(12 + d, -26, 15 + d, -33); c.moveTo(14 + d, -26); c.lineTo(8 + d, -29); } c.stroke(); c.restore(); }
  c.fillStyle = '#ff4d3d'; c.beginPath(); c.arc(90.5, -17, 2.4, 0, T); c.fill(); c.fillStyle = '#14213f'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-34, -6); c.lineTo(76, -12); c.stroke();
  c.beginPath(); c.moveTo(-88, -20); c.quadraticCurveTo(-82, 8, -66, 8); c.lineTo(-40, 8); c.quadraticCurveTo(-28, 6, -26, -10); c.quadraticCurveTo(-40, -2, -54, -5); c.quadraticCurveTo(-74, -8, -88, -20); c.fill(); c.lineWidth = 2.6; c.beginPath(); c.moveTo(-88, 14); c.lineTo(-34, 14); c.quadraticCurveTo(-20, 14, -20, 4); c.moveTo(-70, 8); c.lineTo(-70, 14); c.moveTo(-44, 8); c.lineTo(-44, 14); c.stroke();
  c.beginPath(); c.arc(-74, -20, 12, 0, T); c.ellipse(-50, -14, 9, 11, 0, 0, T); c.fill(); c.beginPath(); c.arc(-48, -28, 5.5, 0, T); c.moveTo(-54, -30); c.lineTo(-58, -42); c.lineTo(-43, -31); c.fill(); c.lineWidth = 4; c.beginPath(); c.moveTo(-46, -16); c.lineTo(-34, -13); c.stroke(); c.restore();
}
function lights(c, w, k) {
  const span = k ? 120 : 240, sag = k ? 4 : 20, step = k ? 15 : 30, y0 = k ? 0 : 5, at = (x) => { const u = (x % span) / span; return y0 + sag * 4 * u * (1 - u); };
  c.strokeStyle = '#1f4a22'; c.lineWidth = k ? 1 : 1.6; c.beginPath(); for (let x = 0; x <= w; x += 4) c.lineTo(x, at(x)); c.stroke();
  for (let x = step / 2, i = 0; x < w; x += step, i++) { const s = k ? 1.9 : 4; c.save(); c.shadowColor = LIGHTS[i % 5]; c.shadowBlur = k ? 4 : 12; c.fillStyle = LIGHTS[i % 5]; c.beginPath(); c.ellipse(x, at(x) + s * 1.4, s * .8, s * 1.25, 0, 0, T); c.fill(); c.restore(); }
}

export const christmas = {
  flakes: 1, speed: .9, alpha: () => .85, draw(c, f) { c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, f.s, 0, T); c.fill(); },
  floor(c, w, y, k, dark, left) {
    const r = rng(25), sky = c.createLinearGradient(0, 0, 0, y); for (const [p, col] of [[0, '#0c1a3f'], [.55, '#21437f'], [1, '#6f97c8']]) sky.addColorStop(p, col); c.fillStyle = sky; c.fillRect(0, 0, w, y);
    c.fillStyle = '#fff'; for (let n = k ? 40 : 110, m = 0; m < n; m++) { c.globalAlpha = .3 + r() * .6; c.beginPath(); c.arc(r() * w, r() * y * .65, (k ? .4 : .5) + r() * (k ? .4 : 1), 0, T); c.fill(); } c.globalAlpha = 1;
    const R = k ? 13 : 74, mx = k ? w - 225 : w - 190, my = k ? 20 : 138, halo = c.createRadialGradient(mx, my, R * .8, mx, my, R * 2.2); halo.addColorStop(0, 'rgba(225,238,255,.5)'); halo.addColorStop(1, 'rgba(225,238,255,0)');
    c.fillStyle = halo; c.fillRect(mx - R * 2.2, my - R * 2.2, R * 4.4, R * 4.4); c.fillStyle = '#f6f4e2'; c.beginPath(); c.arc(mx, my, R, 0, T); c.fill(); sleigh(c, mx, my, k ? .24 : 1);
    const hill = (h, len, off, top, low) => { const at = (x) => y - h * (.68 + .32 * Math.sin(x / len + off)), g = c.createLinearGradient(0, y - h, 0, y); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, at(x)); c.lineTo(w, y); c.fill(); return at; };
    const mid = (x) => !k && Math.abs(x - w / 2) < 300, far = hill(k ? 11 : 74, k ? 70 : 210, 2, '#a9c4e2', '#cfe0f1');
    for (let x = k ? left + 3 : 40; x < w; x += (k ? 34 : 74) * (.6 + r() * .8)) fir(c, x, far(x) + 2, (k ? 9 : mid(x) ? 26 : 50) * (.8 + r() * .4), r, false);
    const near = hill(k ? 7 : 40, k ? 95 : 260, 0, '#ffffff', '#dbe9f6');
    for (const f of k ? [.62] : [.17, .8]) house(c, w * f, near(w * f) + (k ? 1 : 5), k ? 11 : 58);
    for (let x = k ? left + 18 : 60, n = 0; x < w; x += (k ? 115 : 175) * (.75 + r() * .5), n++) if ((k ? [.62] : [.17, .8]).every((f) => Math.abs(x - w * f) > (k ? 16 : 75))) fir(c, x, near(x) + (k ? 2 : 9), (k ? 17 : mid(x) ? 44 : 98) * (.85 + r() * .25), r, true);
    lights(c, w, k);
  },
  logo(c, b) {
    const s = Math.max(b.w / 84, .3), x = b.x + b.w / 2, y = b.y, q = Math.max(2.4, 9 * s), my = b.y + b.h / 2;
    const band = (u, v, w, h) => { c.fillStyle = '#d8292f'; c.fillRect(u, v, w, h); c.fillStyle = '#ffd766'; const t = Math.max(.5, 1.3 * s); if (h > w) { c.fillRect(u, v, t, h); c.fillRect(u + w - t, v, t, h); } else { c.fillRect(u, v, w, t); c.fillRect(u, v + h - t, w, t); } };
    band(b.x, my - q / 2, b.w, q); band(x - q / 2, b.y, q, b.h);
    const k = s * (s < .5 ? .95 : 1.15), edge = 'rgba(90,0,0,.55)';
    for (const d of [-1, 1]) {
      shape(c, '#b3151d', () => { c.moveTo(x, y - 3 * k); c.quadraticCurveTo(x + d * 14 * k, y - 2 * k, x + d * 27 * k, y + 9 * k); c.lineTo(x + d * 19 * k, y + 9 * k); c.lineTo(x + d * 17 * k, y + 16 * k); c.quadraticCurveTo(x + d * 10 * k, y + 5 * k, x, y + 2 * k); }, edge);
      shape(c, '#e6343b', () => { c.moveTo(x, y - 4 * k); c.bezierCurveTo(x + d * 10 * k, y - 32 * k, x + d * 42 * k, y - 30 * k, x + d * 36 * k, y - 10 * k); c.bezierCurveTo(x + d * 32 * k, y + 2 * k, x + d * 14 * k, y + 1 * k, x, y - 4 * k); }, edge);
      shape(c, '#a5141c', () => { c.moveTo(x + d * 7 * k, y - 7 * k); c.bezierCurveTo(x + d * 14 * k, y - 22 * k, x + d * 32 * k, y - 21 * k, x + d * 29 * k, y - 11 * k); c.bezierCurveTo(x + d * 26 * k, y - 4 * k, x + d * 15 * k, y - 5 * k, x + d * 7 * k, y - 7 * k); }, null);
    }
    shape(c, '#f0444a', () => c.roundRect(x - 6.5 * k, y - 11 * k, 13 * k, 13 * k, 4 * k), edge);
  },
  icon(c, b, dark, i) {
    cap(c, b.x, b.y, b.w, dark ? TONES.dark : TONES.light, { up: 6, down: 7, step: 10, seed: 21 + i * 13 }); const y = b.y - 3;
    if (i % 3 === 0) { fir(c, b.x + b.w * .3, y, 38, rng(3), true); return; }
    if (i % 3 === 1) { gift(c, b.x + b.w * .42, y, 24, '#d8292f', '#ffd23f'); gift(c, b.x + b.w * .68, y, 16, '#2f7fd0', '#ffffff'); return; }
    const x = b.x + b.w * .7, eye = (u, v, q, col) => { c.fillStyle = col; c.beginPath(); c.arc(x + u, y + v, q, 0, T); c.fill(); };
    shape(c, '#ffffff', () => c.arc(x, y - 8, 9.5, 0, T), 'rgba(40,70,110,.45)'); shape(c, '#ffffff', () => c.arc(x, y - 22, 7, 0, T), 'rgba(40,70,110,.45)');
    c.fillStyle = '#d8292f'; c.beginPath(); c.roundRect(x - 7, y - 18, 14, 3.6, 1.8); c.rect(x + 2, y - 16, 3.4, 8); c.fill(); c.fillStyle = '#23262e'; c.fillRect(x - 8, y - 29, 16, 2.2); c.fillRect(x - 5, y - 37, 10, 9);
    eye(-2.4, -23.5, 1, '#23262e'); eye(2.4, -23.5, 1, '#23262e'); eye(0, -9.5, 1.1, '#23262e'); eye(0, -5, 1.1, '#23262e'); shape(c, '#ff8a24', () => { c.moveTo(x, y - 22.6); c.lineTo(x + 8, y - 20.8); c.lineTo(x, y - 19.8); }, null);
  },
};
