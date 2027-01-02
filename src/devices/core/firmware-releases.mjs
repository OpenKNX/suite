import { safeUrl } from '../../shared/core/openknx-catalog-model.js';

export function defaultApp(model, firmware) {
  const hit = firmware ? model?.appOf(firmware) : null;
  return hit ? { app: hit.app, prerelease: hit.prerelease, label: hit.label } : null;
}

export function newestFirmware(model, dev, app) {
  if (!model || !app) return null;
  const hits = model.binariesFor(dev.id, app.key);
  return hits.find((h) => !h.asset.prerelease) ?? hits[0] ?? null;
}

export const zipAssets = (release) => (release?.assets ?? []).filter((a) => /\.zip$/i.test(a.name ?? '') && safeUrl(a.url)?.startsWith('https://'));
