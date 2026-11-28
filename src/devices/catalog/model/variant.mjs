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
  const m = /^firmware\/([^/]+)/i.exec(dir);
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

export function pickVariant(files = [], deviceId = null) {
  const variants = [...new Set(files.map(variantOf))];
  if (variants.length <= 1) return { state: 'single', variants, variant: variants[0] ?? null };
  const known = normalizeVariant(deviceId).length >= 3;
  if (!known) return { state: 'unknown', variants, variant: null };
  const hits = bestVariants(variants, deviceId);
  return hits.length === 1 ? { state: 'matched', variants, variant: hits[0] } : { state: 'unmatched', variants, variant: null };
}
