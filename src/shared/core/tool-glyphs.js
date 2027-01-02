
export const ev = (v) => 2 * Math.round(v / 2);
const SCHWELLE_STARK = 30;
export const th = (S) => (S >= 66 ? 6 : S >= SCHWELLE_STARK ? 4 : 2);
export const thGross = (S) => (S >= 66 ? ev(S / 16) : th(S));
export const mx = (S, [x, y, w, h]) => [S - x - w, y, w, h];
export const my = (S, [x, y, w, h]) => [x, S - y - h, w, h];
export const mp = (S, r) => mx(S, my(S, r));
export const tr = ([x, y, w, h]) => [y, x, h, w];

export const GLYPHS = {
  editor: (S) => {
    const t = thGross(S), sp = Math.max(t + 2, ev(S * 0.26)), r = Math.max(1, ev(S / 32));
    const linien = [[0, 0, S, t], [0, S - t, S, t], [0, 0, t, S], [S - t, 0, t, S], [sp, 0, t, S]];
    const x = sp + t + r, w = S - t - r - x;
    for (const f of [0.3, 0.55]) linien.push([x, ev(S * f) - t / 2, w, t]);
    return { linien, flaechen: [] };
  },
  virtual: (S) => {
    const t = thGross(S), c = Math.max(2 * t, ev(S * 0.26)), m = Math.max(t, ev(S * 0.2));
    const r = [];
    const corner = [[0, 0, c, t], [0, 0, t, c]];
    corner.forEach((q) => r.push(q, mx(S, q), my(S, q), mp(S, q)));
    const mid = [(S - m) / 2, 0, m, t];
    r.push(mid, my(S, mid), tr(mid), mx(S, tr(mid)));
    const n = Math.max(2 * t, ev(S * 0.36));
    return { linien: r, flaechen: [[(S - n) / 2, (S - n) / 2, n, n]] };
  },
  devices: (S) => {
    const t = th(S), g = S < 20 ? 1 : Math.max(2, ev(S / 14));
    const w = Math.max(t + 2, 2 * Math.floor((S - 2 * g) / 6));
    const breite = 3 * w + 2 * g, x0 = Math.floor((S - breite) / 2);
    const stub = Math.max(t, ev(S / 9));
    const yOben = Math.floor((S - (2 * w + 2 * stub + t)) / 2), by = yOben + w + stub, yUnten = by + t + stub;
    const drei = [0, 1, 2].map((i) => x0 + i * (w + g));
    const z0 = Math.floor((drei[0] + drei[1]) / 2), zwei = [z0, S - w - z0];
    const linien = [[x0, by, breite, t]], flaechen = [];
    const kopf = (x, oben) => {
      const sx = x + w / 2 - t / 2;
      if (oben) { flaechen.push([x, yOben, w, w]); linien.push([sx, yOben + w, t, by - (yOben + w)]); }
      else { flaechen.push([x, yUnten, w, w]); linien.push([sx, by + t, t, yUnten - (by + t)]); }
    };
    drei.forEach((x) => kopf(x, false)); zwei.forEach((x) => kopf(x, true));
    return { linien, flaechen };
  },
  mcp: (S) => {
    const R = S < 30
      ? { S: 20, bx: 3, by: 6, bh: 13, ex: 7, ey: 11, ew: 2, eh: 3, sw: 2, sy: 4, kw: 4, ky: 1, kh: 3, ow: 2, oy: 10, oh: 5 }
      : { S: 48, bx: 6, by: 14, bh: 32, ex: 15, ey: 25, ew: 6, eh: 8, sw: 4, sy: 8, kw: 10, ky: 0, kh: 8, ow: 4, oy: 24, oh: 12 };
    const p = (v) => Math.round((v * S) / R.S), m = (v) => Math.max(1, p(v));
    const t = thGross(S), bx = p(R.bx), by = p(R.by), bh = p(R.bh), bw = S - 2 * bx;
    const sw = Math.max(2, ev((R.sw * S) / R.S)), kw = Math.max(2, ev((R.kw * S) / R.S)), sy = p(R.sy);
    const auge = [p(R.ex), p(R.ey), m(R.ew), m(R.eh)], ohr = [0, p(R.oy), m(R.ow), m(R.oh)];
    const linien = [[bx, by, bw, t], [bx, by + bh - t, bw, t], [bx, by, t, bh], [S - bx - t, by, t, bh], auge, mx(S, auge), [(S - sw) / 2, sy, sw, by - sy], ohr, mx(S, ohr)];
    return { linien, flaechen: [[(S - kw) / 2, p(R.ky), kw, m(R.kh)]] };
  },
};

export const rxFlaeche = ([, , w, h]) => Math.min(1, w / 2, h / 2);

const ring = (x, y) => [[x, y, 6, 2], [x, y + 4, 6, 2], [x, y, 2, 6], [x + 4, y, 2, 6]];
export const SUITE_GLYPH = [[0, 7, 16, 2], [11, 6, 2, 1], [3, 9, 2, 1], [9, 0, 6, 6], [1, 10, 6, 6], ...ring(1, 0), ...ring(9, 10)];
