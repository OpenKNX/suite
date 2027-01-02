import { WINDOW_NAMES } from './routing.mjs';

export function bringToFront(win) {
  if (!win || win.isDestroyed?.()) return false;
  if (win.isMinimized?.()) win.restore();
  if (!win.isVisible?.()) return true;
  win.show();
  win.focus();
  return true;
}

export function windowLabels(entries, toolName) {
  const prefix = `${toolName} – `;
  const used = new Set();
  return entries.map(({ id, title }) => {
    const page = String(title ?? '').trim();
    const base = (page.startsWith(prefix) ? page.slice(prefix.length).trim() : page) || toolName;
    let label = base;
    for (let n = 2; used.has(label); n++) label = `${base} (${n})`;
    used.add(label);
    return { id, title: label };
  });
}

export const mainWindowContents = (manager) => WINDOW_NAMES.flatMap((name) => manager.all(name).map((w) => w.webContents));

const MULTIPLE = Object.freeze(['editor']);
export const CASCADE_STEP = 30;

export function cascadeBounds(bounds, area, step = CASCADE_STEP) {
  const axis = (pos, size, start, room) => {
    const len = Math.min(size, room);
    const end = start + room - len;
    const next = pos + step <= end ? pos + step : pos - step;
    return [Math.max(start, Math.min(next, end)), len];
  };
  const [x, width] = axis(bounds.x, bounds.width, area.x, area.width);
  const [y, height] = axis(bounds.y, bounds.height, area.y, area.height);
  return { x, y, width, height };
}

export function createWindowManager({ create, opened = () => {}, closed = () => {}, log = () => {} }) {
  const wins = new Map();
  const opening = new Set();
  const titles = new WeakMap();
  const live = (w) => Boolean(w) && !w.isDestroyed?.();
  const all = (name) => (wins.get(name) ?? []).filter(live);
  const get = (name) => all(name).at(-1) ?? null;
  const every = () => [...wins.keys()].flatMap(all);
  const drop = (name, win) => {
    const rest = (wins.get(name) ?? []).filter((w) => w !== win);
    if (rest.length) wins.set(name, rest); else wins.delete(name);
  };
  function add(name, options) {
    const win = options ? create(name, options) : create(name);
    log(`Fenster „${name}“ geöffnet`);
    wins.set(name, [...(wins.get(name) ?? []), win]);
    opening.add(win);
    win.on?.('focus', () => { if (wins.get(name)?.includes(win)) wins.set(name, [...wins.get(name).filter((w) => w !== win), win]); });
    win.once('closed', () => { opening.delete(win); drop(name, win); log(`Fenster „${name}“ geschlossen`); closed(name); });
    opened();
    return win;
  }
  function check(name) {
    if (!WINDOW_NAMES.includes(name)) throw new Error(`Unbekanntes Fenster: ${name}`);
  }
  function show(name) {
    check(name);
    const old = get(name);
    if (old) { bringToFront(old); log(`Fenster „${name}“ nach vorn geholt`); return old; }
    return add(name);
  }
  function openAnother(name) {
    check(name);
    if (!MULTIPLE.includes(name)) throw new Error(`Kein weiteres Fenster für: ${name}`);
    const beside = get(name);
    return beside ? add(name, { beside }) : add(name);
  }
  function list(name) {
    const open = new Set(all(name));
    return [...opening].filter((w) => open.has(w)).map((w) => ({ id: w.id, title: titles.get(w) ?? '' }));
  }
  function showById(name, id) {
    return bringToFront(all(name).find((w) => w.id === id));
  }
  return {
    show,
    openAnother,
    setPageTitle: (win, title) => { titles.set(win, title); },
    list,
    showById,
    open: (names) => names.map((n) => show(n)),
    get,
    all,
    openNames: () => [...wins.keys()].filter((n) => get(n)),
    snapshot: () => [...wins.keys()].flatMap((n) => all(n).map(() => n)),
    restore(names) {
      for (const name of new Set(names)) {
        const wanted = names.filter((n) => n === name).length;
        for (let have = all(name).length; have < wanted; have++) { if (have === 0) show(name); else openAnother(name); }
      }
    },
    count: () => every().length,
    closeAll: () => { for (const w of every()) if (live(w)) w.close(); },
  };
}
