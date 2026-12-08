import { zipParts } from '../catalog/model/zip-name.mjs';

export const GROUP_LISTED = 'group:listed';
export const GROUP_OTHER = 'group:other';
export const GROUP_FAVORITES = 'group:favorites';
export const GROUP_IMPORTED = 'group:imported';
export const GROUP_ICON = { [GROUP_LISTED]: 'view-grid-outline', [GROUP_OTHER]: 'archive-outline', [GROUP_FAVORITES]: 'star', [GROUP_IMPORTED]: 'tray-arrow-down' };
export const APP_ICON = 'package-variant-closed';
export const appIcon = (app) => (app.archived ? 'archive-outline' : APP_ICON);
export const repoKey = (repository) => `repo:${repository}`;
export const favKey = (repository) => `fav:${repository}`;

export const impApp = (imp) => zipParts(imp.name, imp.appName)?.app ?? imp.appName ?? String(imp.name ?? '').replace(/\.zip$/i, '');

export const importKey = (imp) => imp.sha256 ?? imp.id;
export const importVersion = (imp) => zipParts(imp.name)?.version ?? imp.version ?? null;

export function favoriteApps(model, favorites = []) {
  const set = new Set(favorites);
  return (model?.apps ?? []).filter((a) => set.has(a.repository));
}

export function groupApps(model, { favorites = [], imports = [], hit = () => true, hitImport = () => true } = {}) {
  const apps = model?.apps ?? [];
  return {
    imports: imports.filter(hitImport),
    favorites: favoriteApps(model, favorites).filter(hit),
    listed: apps.filter((a) => a.listed && hit(a)),
    other: apps.filter((a) => !a.listed && hit(a)),
  };
}
