
export const GRACE_MS = 10000;
const RETRY_MS = 1000;
const EARLY_MS = 2000;
const MAX_PAGES = 8;
const MAX_WINDOWS = 500;

export function createEditHandover({ isFree, now, graceMs = GRACE_MS }) {
  const pages = new Map();
  const rooms = new Map();
  let links = { blocked: () => false, vacant: () => {} };

  const later = (fn, ms = graceMs) => { const h = setTimeout(fn, ms); h.unref?.(); return h; };
  const room = (prj) => { if (!rooms.has(prj)) rooms.set(prj, { free: false, wins: new Map(), retry: null }); return rooms.get(prj); };
  const remove = (r, win) => { clearTimeout(r.wins.get(win)?.timer); r.wins.delete(win); };

  function noteWindow(win, page) {
    if (!win || !page) return;
    const seen = pages.get(win) ?? new Map();
    pages.delete(win);
    pages.set(win, seen);
    seen.set(page, now());
    if (seen.size > MAX_PAGES) seen.delete(seen.keys().next().value);
    if (pages.size > MAX_WINDOWS) pages.delete(pages.keys().next().value);
  }
  function returned(win, page, since) {
    const seen = [...(pages.get(win) ?? [])];
    return seen.slice(seen.findIndex(([p]) => p === page) + 1).some(([, at]) => at >= since - EARLY_MS);
  }

  function candidate(prj) {
    const r = rooms.get(prj);
    if (!r?.free || r.wins.size !== 1 || !isFree(prj)) return null;
    const [win, seat] = r.wins.entries().next().value;
    if (!seat.reader || seat.timer) return null;
    if (!links.blocked(prj)) return win;
    r.retry ??= later(() => { r.retry = null; check(prj); }, Math.min(graceMs, RETRY_MS));
    return null;
  }
  function check(prj) {
    try {
      const win = candidate(prj);
      if (win) links.vacant(prj, win);
    } catch (e) { console.warn(`Projekt ${prj}: automatische Übernahme der Bearbeitung nicht geprüft (${e?.message ?? e}).`); }
  }

  function leave(prj, win, page, { holder = false } = {}) {
    const r = holder ? room(prj) : rooms.get(prj);
    if (!r) return;
    if (holder) {
      r.free = isFree(prj);
      remove(r, win);
      r.wins.set(win, { page, reader: false, timer: null });
    }
    const seat = r.wins.get(win);
    if (!seat || (page && seat.page && seat.page !== page)) return;
    clearTimeout(seat.timer);
    const since = now();
    seat.timer = later(() => {
      seat.timer = null;
      if (returned(win, page, since)) seat.page = null; else r.wins.delete(win);
      check(prj);
    });
  }
  function join(prj, win, page) {
    const r = room(prj);
    remove(r, win);
    r.wins.set(win, { page, reader: true, timer: null });
    return candidate(prj) === win;
  }
  function acquired(prj, win) {
    const r = rooms.get(prj);
    if (!r) return;
    r.free = false;
    remove(r, win);
    for (const [w, seat] of [...r.wins]) if (!seat.reader) remove(r, w);
    if (!r.wins.size) drop(prj);
  }
  const hold = (prj) => { const r = rooms.get(prj); if (r) r.free = false; };
  function drop(prj) {
    const r = rooms.get(prj);
    if (!r) return;
    clearTimeout(r.retry);
    for (const win of [...r.wins.keys()]) remove(r, win);
    rooms.delete(prj);
  }
  return { noteWindow, leave, join, acquired, hold, drop, connect: (l) => { links = { ...links, ...l }; } };
}
