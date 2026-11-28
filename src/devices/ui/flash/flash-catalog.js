import { collatorFor } from '../../../shared/ui/collator.js';
import { buildCatalog, safeUrl } from '../../../shared/core/openknx-catalog-model.js';
import { pickVariant, variantOf, variantMatches, normalizeVariant } from '../../catalog/model/variant.mjs';

export function catalogOf(state) {
  if (!state || (!state.applications && !state.releases)) return null;
  return buildCatalog({ applications: state.applications, releases: state.releases });
}

export function defaultApp(model, firmware) {
  const hit = firmware ? model?.appOf(firmware) : null;
  return hit ? { app: hit.app, prerelease: hit.prerelease } : null;
}

export const releasesOf = (app, includePrerelease = false) => (app?.releases ?? []).filter((r) => includePrerelease || !r.prerelease);

export const zipAssets = (release) => (release?.assets ?? []).filter((a) => /\.zip$/i.test(a.name ?? '') && safeUrl(a.url)?.startsWith('https://'));

const WANTED = {
  'rp-usb': ['uf2'], 'rp-drive': ['uf2'], knx: ['uf2'], 'esp-usb': ['factory'], ota: ['uf2', 'bin', 'gz'],
};
const variantKinds = (way) => (way?.id === 'esp-usb' ? ['factory', 'bin'] : wantedOf(way));
const wantedOf = (way) => (way?.id === 'ota' && way.chipKnown === 'esp' ? ['bin'] : WANTED[way?.id] ?? []);

const NUMERIC = collatorFor(undefined, { numeric: true });

export function fileChoices(files = [], way = null, deviceId = null) {
  const wanted = wantedOf(way);
  const rank = (f) => { const i = wanted.indexOf(f.kind); return i < 0 ? 99 : i; };
  let shown = files.filter((f) => rank(f) < 99);
  if (way?.id === 'ota') {
    const best = new Map();
    for (const f of shown) { const v = variantOf(f); if (!best.has(v) || rank(f) < best.get(v)) best.set(v, rank(f)); }
    shown = shown.filter((f) => rank(f) === best.get(variantOf(f)));
  }
  const count = new Map();
  for (const f of shown) count.set(f.base, (count.get(f.base) ?? 0) + 1);
  const list = shown.map((f) => ({ name: f.name, label: count.get(f.base) > 1 ? `${f.base} (${variantOf(f)})` : f.base, kind: f.kind, size: f.size, fits: true, variant: variantOf(f) }))
    .sort((a, b) => NUMERIC.compare(a.label, b.label));
  const variant = pickVariant(files.filter((f) => variantKinds(way).includes(f.kind)), deviceId);
  const pool = list.filter((f) => f.fits && (variant.variant === null ? variant.state === 'single' : f.variant === variant.variant));
  const best = [...pool].sort((a, b) => rank(a) - rank(b))[0];
  return { list, preferred: best?.name ?? null, variant };
}

export function variantWarning(files = [], way = null, deviceId = null, fileName = '') {
  if (normalizeVariant(deviceId).length < 3) return null;
  const chosen = files.find((f) => f.name === fileName);
  if (!chosen) return null;
  const variants = new Set(files.filter((f) => variantKinds(way).includes(f.kind)).map(variantOf));
  if (variants.size < 2) return null;
  return variantMatches(chosen, deviceId, [...variants]) ? null : { variant: variantOf(chosen), deviceId };
}
