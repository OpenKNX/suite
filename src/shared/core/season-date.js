
export const SEASONS = Object.freeze(['snow', 'valentine', 'carnival', 'easter', 'autumn', 'halloween', 'nicholas', 'christmas', 'newyear']);

const dayOf = (y, month, date) => Date.UTC(y, month - 1, date) / 864e5;

function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), q = h + l - 7 * m + 114;
  return dayOf(y, Math.floor(q / 31), (q % 31) + 1);
}

export function seasonFor(date) {
  const y = date.getFullYear(), day = (month, d) => dayOf(y, month, d), n = day(date.getMonth() + 1, date.getDate()), within = (from, to) => n >= from && n <= to;
  const easter = easterSunday(y);
  if (n >= day(12, 30) || n === day(1, 1)) return 'newyear';
  if (n === day(12, 6)) return 'nicholas';
  if (within(day(12, 24), day(12, 26))) return 'christmas';
  if (n === day(2, 14)) return 'valentine';
  if (within(easter - 52, easter - 47)) return 'carnival';
  if (within(easter - 7, easter + 1)) return 'easter';
  if (within(day(10, 25), day(10, 31))) return 'halloween';
  if (within(day(9, 22), day(10, 24))) return 'autumn';
  return within(day(1, 2), easter - 53) ? 'snow' : null;
}
