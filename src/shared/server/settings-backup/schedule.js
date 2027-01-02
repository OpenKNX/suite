
export const SETTINGS_ZIP = /^settings\/openknx-suite-settings-\d{14}(-\d+)?\.zip$/;

const AHEAD_MS = 60 * 60 * 1000;

export function dirKey(dir, windows = process.platform === 'win32') {
  const text = windows ? String(dir ?? '').replaceAll('/', '\\').toLowerCase() : String(dir ?? '');
  const short = text.replace(windows ? /\\+$/ : /\/+$/, '');
  if (!text || (short && !(windows && /^[a-z]:$/.test(short)))) return short;
  return `${short}${windows ? '\\' : '/'}`;
}
export const sameDir = (a, b) => dirKey(a) === dirKey(b);

export const active = (s) => Boolean(s.dir && s.passwordSet && s.every !== 'off');
const planOf = (s) => (s.every === 'week' ? `week ${s.weekday} ${s.time}` : `day ${s.time}`);
const msOf = (iso) => { const t = Date.parse(iso ?? ''); return Number.isNaN(t) ? null : t; };

export function lastTermin(s, at) {
  const [hour, minute] = s.time.split(':').map(Number);
  const now = new Date(at);
  const on = (daysBack) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, hour, minute);
  let back = s.every === 'week' ? ((now.getDay() || 7) - s.weekday + 7) % 7 : 0;
  if (on(back).getTime() > at) back += s.every === 'week' ? 7 : 1;
  return on(back).getTime();
}

const contentOf = ({ settings, copied, lastOk }) => ({ ...(settings && { settings }), ...(copied && { copied }), ...(lastOk && { lastOk }) });
function moveTo(state, dir) {
  const others = { ...state.others };
  const known = Object.keys(others).find((other) => sameDir(other, dir));
  const back = others[known] ?? {};
  delete others[known];
  const left = contentOf(state);
  if (state.dir && Object.keys(left).length) others[state.dir] = left;
  return { version: 1, dir, ...contentOf(back), ...(Object.keys(others).length && { others }) };
}

export function adoptState(state, s, at) {
  const base = s.dir && !sameDir(s.dir, state.dir) ? moveTo(state, s.dir) : state;
  const plan = active(s) ? planOf(s) : undefined;
  const marks = [msOf(base.since), msOf(base.handled)];
  const fits = plan === base.plan && (!plan || (marks[0] !== null && marks.every((t) => t === null || t <= at + AHEAD_MS)));
  if (fits) return base;
  const { version, dir, ...rest } = base;
  delete rest.plan;
  delete rest.since;
  delete rest.handled;
  return { version, dir, ...(plan && { plan, since: new Date(at).toISOString() }), ...rest };
}

export function dueTermin(state, s, at) {
  if (!active(s) || !sameDir(state.dir, s.dir) || state.plan !== planOf(s)) return null;
  const since = msOf(state.since);
  if (since === null) return null;
  const termin = lastTermin(s, at);
  return termin > Math.max(since, msOf(state.handled) ?? since) ? termin : null;
}

const dayOf = (ms) => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };

export function expiredEntries(list, keepDays, at) {
  const own = list.filter((e) => SETTINGS_ZIP.test(e.path) && msOf(e.at) !== null);
  const youngest = Math.max(...own.map((e) => msOf(e.at)));
  const keep = own.findLast((e) => msOf(e.at) === youngest);
  return own.filter((e) => e !== keep && dayOf(at) - dayOf(msOf(e.at)) > keepDays);
}
