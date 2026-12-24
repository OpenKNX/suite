export const isSamd = (text) => /^samd/i.test(String(text ?? ''));

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export function withoutSamd(releases) {
  if (!isObject(releases?.data)) return releases;
  const entry = (e) => (isObject(e) && Array.isArray(e.firmwares) ? { ...e, firmwares: e.firmwares.filter((f) => !isSamd(f?.processor)) } : e);
  const app = (a) => (isObject(a) && Array.isArray(a.releases) ? { ...a, releases: a.releases.map(entry) } : a);
  return { ...releases, data: Object.fromEntries(Object.entries(releases.data).map(([key, a]) => [key, app(a)])) };
}

export const normalizeVariant = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const lastSegment = (dir) => String(dir ?? '').split('/').filter(Boolean).pop() ?? '';

export function variantOf(file) {
  const base = String(file?.base ?? String(file?.name ?? '').split('/').pop() ?? '');
  const dir = file?.dir ?? (String(file?.name ?? '').includes('/') ? String(file.name).slice(0, String(file.name).lastIndexOf('/')) : '');
  const stripped = base.replace(/\.(?:factory\.bin|bin\.gz|bin|uf2)$/i, '').replace(/^firmware[-_ ]?/i, '');
  return stripped || lastSegment(dir) || 'firmware';
}

export function variantLabel(file) {
  const base = String(file?.base ?? String(file?.name ?? '').split('/').pop() ?? '');
  const dir = String(file?.dir ?? (String(file?.name ?? '').includes('/') ? String(file.name).slice(0, String(file.name).lastIndexOf('/')) : ''));
  const m = /^(?:[^/]+\/)?firmware\/([^/]+)/i.exec(dir);
  if (m) return m[1];
  return base.replace(/\.(?:factory\.bin|bin\.gz|bin|uf2)$/i, '').replace(/^firmware[-_ ]?/i, '');
}

const tokens = (s) => String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

function matchScore(variantName, deviceId) {
  const n = normalizeVariant(deviceId);
  if (n.length < 3) return null;
  const t = tokens(variantName);
  for (let i = 0; i < t.length; i += 1) if (t.slice(i).join('') === n) return { extra: i };
  return null;
}

export function bestVariants(variants, deviceId) {
  const hits = variants.map((v) => [v, matchScore(v, deviceId)]).filter(([, s]) => s);
  if (!hits.length) return [];
  const min = Math.min(...hits.map(([, s]) => s.extra));
  return hits.filter(([, s]) => s.extra === min).map(([v]) => v);
}

export function variantMatches(fileOrName, deviceId, variants = null) {
  const name = typeof fileOrName === 'string' ? fileOrName : variantOf(fileOrName);
  if (variants) { const best = bestVariants(variants, deviceId); return best.length === 1 && best[0] === name; }
  return matchScore(name, deviceId) !== null;
}

export function foreignId(file, deviceId) {
  const own = normalizeVariant(file?.deviceId);
  const device = normalizeVariant(deviceId);
  return Boolean(own && device) && own !== device;
}

export function pickVariant(files = [], deviceId = null) {
  const variants = [...new Set(files.map(variantOf))];
  if (variants.length <= 1) {
    if (files.length && files.every((f) => foreignId(f, deviceId))) return { state: 'unmatched', variants, variant: null };
    return { state: 'single', variants, variant: variants[0] ?? null };
  }
  const known = normalizeVariant(deviceId).length >= 3;
  if (!known) return { state: 'unknown', variants, variant: null };
  const hits = bestVariantsOf(files, deviceId);
  return hits.length === 1 ? { state: 'matched', variants, variant: hits[0] } : { state: 'unmatched', variants, variant: null };
}

const pathFits = (name, path) => typeof path === 'string' && path !== '' && (name === path || name.endsWith(`/${path}`));

export function catalogDeviceIdOf(file, binaries = []) {
  const name = String(file?.name ?? '');
  const list = Array.isArray(binaries) ? binaries.filter((b) => b && typeof b === 'object') : [];
  const exact = list.find((b) => pathFits(name, b.firmware) || pathFits(name, b.ota));
  if (exact) return typeof exact.deviceId === 'string' && exact.deviceId ? exact.deviceId : null;
  const v = normalizeVariant(variantOf(file));
  const same = list.find((b) => [b.firmware, b.ota].some((p) => typeof p === 'string' && p && normalizeVariant(variantOf({ name: p })) === v));
  return same && typeof same.deviceId === 'string' && same.deviceId ? same.deviceId : null;
}

export const withCatalogIds = (files = [], binaries = []) => files.map((f) => ({ ...f, deviceId: catalogDeviceIdOf(f, binaries) }));

function sharedValue(file, firmwares, field) {
  const name = String(file?.name ?? '');
  const list = Array.isArray(firmwares) ? firmwares.filter((b) => b && typeof b === 'object') : [];
  let hits = list.filter((b) => b.firmware === name || b.ota === name);
  if (!hits.length) {
    const v = normalizeVariant(variantOf(file));
    hits = list.filter((b) => [b.firmware, b.ota].some((p) => p && normalizeVariant(variantOf({ name: p })) === v));
  }
  const values = [...new Set(hits.map((b) => b[field]).filter(Boolean))];
  return values.length === 1 ? values[0] : null;
}
export const labelOf = (file, firmwares = []) => sharedValue(file, firmwares, 'name');
export const processorOf = (file, firmwares = []) => sharedValue(file, firmwares, 'processor');

export function shownNames(groups = []) {
  const labels = groups.map((g) => g.files.map((f) => f.label).find(Boolean) ?? null);
  const shown = groups.map((g, i) => labels[i] ?? g.name);
  return shown.map((text, i) => (labels[i] && groups[i].name && groups[i].name !== text && shown.filter((x) => x === text).length > 1 ? `${text} (${groups[i].name})` : text));
}

export function bestVariantsOf(files = [], deviceId = null) {
  const n = normalizeVariant(deviceId);
  if (n.length < 3) return [];
  const tagged = new Map();
  const names = [];
  for (const f of files) {
    const v = variantOf(f);
    if (!names.includes(v)) names.push(v);
    if (typeof f?.deviceId === 'string' && f.deviceId) { if (!tagged.has(v)) tagged.set(v, new Set()); tagged.get(v).add(normalizeVariant(f.deviceId)); }
  }
  const byCatalog = names.filter((v) => tagged.get(v)?.has(n));
  if (byCatalog.length) return byCatalog;
  return bestVariants(names.filter((v) => !tagged.has(v)), deviceId);
}

export function fileMatches(file, deviceId, files = []) {
  const best = bestVariantsOf(files, deviceId);
  return best.length === 1 && best[0] === variantOf(file);
}
