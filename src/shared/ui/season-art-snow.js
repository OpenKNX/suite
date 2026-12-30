import { TONES, rng, smooth, fill, cap, T } from './season-draw.js';

function ground(c, w, y, tone, { height, step, seed }) {
  const r = rng(seed), pts = [];
  for (let x = -step; x <= w + step; x += step) pts.push([x, y - height * (.45 + r() * .55)]);
  c.beginPath(); c.moveTo(-step, y); smooth(c, pts); c.lineTo(w + step, y); c.closePath();
  fill(c, y - height, y, tone);
}

export const snow = {
  flakes: 1, speed: 1, tones: true,
  draw(c, f, k, dark) { c.fillStyle = dark ? TONES.dark[0] : '#fff'; c.beginPath(); c.arc(0, 0, f.s, 0, T); c.fill(); },
  alpha: (dark) => (dark ? .3 : .45),
  floor(c, w, y, k, dark) { ground(c, w, y, dark ? TONES.dark : TONES.light, { height: k ? 11 : 16, step: k ? 38 : 70, seed: k ? 8 : 5 }); },
  logo(c, b, dark) { const s = b.w / 84; cap(c, b.x, b.y, b.w, dark ? TONES.dark : TONES.light, s < .5 ? { up: 5, down: 4, step: 5, seed: 4, over: 1.5 } : { up: 9, down: 10, step: 11, seed: 3 }); },
  icon(c, b, dark, i) { cap(c, b.x, b.y, b.w, dark ? TONES.dark : TONES.light, { up: 8, down: 8, step: 10, seed: 21 + i * 13 }); },
};
