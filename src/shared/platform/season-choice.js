import { SEASONS, seasonFor } from '../core/season-date.js';

export const SEASON_KEY = 'openknx.season';
export const SEASON_HIDDEN_KEY = 'openknx.seasonHidden';
export const SEASON_PICKER_KEY = 'openknx.seasonPicker';
export const SEASON_EVENT = 'openknx:season';

const UNSAVED = '__seasonUnsaved';

function read(win, key) {
  if (win[UNSAVED] && key in win[UNSAVED]) return win[UNSAVED][key];
  try { return win.localStorage.getItem(key); } catch { return null; }
}
function write(win, key, value) {
  try { win.localStorage.setItem(key, value); delete win[UNSAVED]?.[key]; } catch { (win[UNSAVED] ??= {})[key] = value; }
  win.dispatchEvent(new win.Event(SEASON_EVENT));
}
const valid = (v) => (v === 'off' || SEASONS.includes(v) ? v : 'auto');

export const getSeasonPicker = (win = window) => read(win, SEASON_PICKER_KEY) === '1';
export function setSeasonPicker(on, win = window) {
  write(win, SEASON_PICKER_KEY, on ? '1' : '');
  if (!on) write(win, SEASON_KEY, 'auto');
}

export const getSeasonChoice = (win = window) => (getSeasonPicker(win) ? valid(read(win, SEASON_KEY)) : 'auto');
export const setSeasonChoice = (value, win = window) => write(win, SEASON_KEY, valid(value));

export const getHiddenSeasons = (win = window) => new Set(String(read(win, SEASON_HIDDEN_KEY) ?? '').split(',').filter((s) => SEASONS.includes(s)));
export function setSeasonHidden(season, hidden, win = window) {
  const all = getHiddenSeasons(win);
  if (hidden) all.add(season); else all.delete(season);
  write(win, SEASON_HIDDEN_KEY, SEASONS.filter((s) => all.has(s)).join(','));
}

export function shownSeason(date, win = window) {
  const choice = getSeasonChoice(win);
  if (choice !== 'auto') return choice === 'off' ? null : choice;
  const today = seasonFor(date);
  return today && !getHiddenSeasons(win).has(today) ? today : null;
}

export function watchSeasonChoice(onChange, { signal, win = window } = {}) {
  win.addEventListener(SEASON_EVENT, () => onChange(), { signal });
  win.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== SEASON_KEY && e.key !== SEASON_HIDDEN_KEY && e.key !== SEASON_PICKER_KEY) return;
    if (e.key === null) delete win[UNSAVED]; else delete win[UNSAVED]?.[e.key];
    onChange();
  }, { signal });
  win.addEventListener('pageshow', () => onChange(), { signal });
}

export function watchSeasonDay(onCheck, { signal, win = window } = {}) {
  const doc = win.document;
  let timer = 0;
  const stop = () => { win.clearInterval(timer); timer = 0; };
  const run = () => { if (doc.hidden) stop(); else timer ||= win.setInterval(onCheck, 60_000); };
  doc.addEventListener('visibilitychange', () => { run(); if (!doc.hidden) onCheck(); }, { signal });
  signal?.addEventListener('abort', stop);
  if (!signal?.aborted) run();
}
