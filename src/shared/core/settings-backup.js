
export const SETTINGS_BACKUP_DEFAULTS = Object.freeze({ dir: '', scope: 'data', every: 'day', weekday: 1, time: '03:00', keepDays: 7, copyProjects: false, encryptProjects: false });

const DIR_MAX = 4096;
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isBool = (v) => typeof v === 'boolean';
const CHECKS = {
  dir: (v) => typeof v === 'string' && v.length <= DIR_MAX && !v.includes('\0'),
  scope: (v) => ['settings', 'data', 'full'].includes(v),
  every: (v) => ['off', 'day', 'week'].includes(v),
  weekday: (v) => isInt(v, 1, 7),
  time: (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  keepDays: (v) => isInt(v, 1, 3650),
  copyProjects: isBool,
  encryptProjects: isBool,
};

export const isSettingsBackupValue = (field, value) => Object.hasOwn(CHECKS, field) && CHECKS[field](value);

export const isBackupPassword = (s) => typeof s === 'string' && s.length >= 8 && s.length <= 64 && /^[ -~]+$/.test(s);

export function normalizeSettingsBackup(stored) {
  const out = { ...SETTINGS_BACKUP_DEFAULTS };
  if (!stored || typeof stored !== 'object') return out;
  for (const field of Object.keys(out)) if (isSettingsBackupValue(field, stored[field])) out[field] = stored[field];
  return out;
}

const MARK_APP = 'OpenKNX Suite';
const MARK_FORMAT = 1;
const isoDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v));
const MARK_FIELDS = {
  settings: { scope: CHECKS.scope, created: isoDate, dataFormat: (v) => isInt(v, 1, Number.MAX_SAFE_INTEGER) },
  project: { project: (v) => typeof v === 'string' && /^P-[0-9A-F]{4}$/.test(v), created: isoDate },
};
const isVersion = (v) => typeof v === 'string' && /^[!-~]{1,64}$/.test(v);

export const backupMark = ({ type, version, ...values }) => JSON.stringify({
  app: MARK_APP, type, format: MARK_FORMAT, ...Object.fromEntries(Object.keys(MARK_FIELDS[type]).map((field) => [field, values[field]])), ...(isVersion(version) && { version }),
});

export function parseBackupMark(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { return null; }
  if (!doc || doc.app !== MARK_APP || typeof doc.type !== 'string' || !isInt(doc.format, 1, Number.MAX_SAFE_INTEGER)) return null;
  if (doc.format > MARK_FORMAT) return doc;
  if (!Object.hasOwn(MARK_FIELDS, doc.type)) return null;
  const fields = Object.entries(MARK_FIELDS[doc.type]);
  if (!fields.every(([field, ok]) => ok(doc[field]))) return null;
  return { app: doc.app, type: doc.type, format: doc.format, ...Object.fromEntries(fields.map(([field]) => [field, doc[field]])), ...(isVersion(doc.version) && { version: doc.version }) };
}
