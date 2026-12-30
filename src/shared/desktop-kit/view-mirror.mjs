
export const VIEW_CHANNELS = Object.freeze({ load: 'openknx:view-load', save: 'openknx:view-save' });
export const THEME_KEY = 'openknx.theme';
export const SEASON_KEY = 'openknx.season';
export const SEASON_HIDDEN_KEY = 'openknx.seasonHidden';
export const SEASON_PICKER_KEY = 'openknx.seasonPicker';
export const THEME_CHANNELS = Object.freeze({ load: 'openknx:theme-load', save: 'openknx:theme-save' });
export const MIRROR_INTERVAL_MS = 1000;

export function snapshotStorage(storage) {
  const out = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    const v = storage.getItem(k);
    if (k !== null && v !== null) out[k] = v;
  }
  return out;
}

const fingerprint = (entries) => JSON.stringify(Object.keys(entries).sort().map((k) => [k, entries[k]]));

export function createViewMirror({ storage, load, send, listen, every, interval = MIRROR_INTERVAL_MS, keys = null }) {
  let last = '';
  const pick = (all) => (keys ? Object.fromEntries(Object.entries(all).filter(([k]) => keys.includes(k))) : all);
  const check = () => {
    let now;
    try { now = pick(snapshotStorage(storage)); } catch { return false; }
    const f = fingerprint(now);
    if (f === last) return false;
    last = f;
    send(now);
    return true;
  };
  const start = () => {
    let entries = null;
    try { entries = load(); } catch { }
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return false;
    if (!keys) { try { storage.clear(); } catch { } }
    for (const [k, v] of Object.entries(pick(entries))) {
      try { storage.setItem(k, v); } catch { }
    }
    last = fingerprint(keys ? pick(entries) : snapshotStorage(storage));
    every(check, interval);
    listen('pagehide', check);
    listen('visibilitychange', check);
    if (keys) {
      listen('openknx:theme', check);
      listen('openknx:season', check);
      check();
    }
    return true;
  };
  return { start, check };
}
