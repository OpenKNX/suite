import { compileOnline } from '../core/online-search.js';
import { N_ } from '../core/i18n.js';
import { fmtBytes } from '../core/format.js';
import { t, locale } from './i18n.js';

export const OPENKNX_COLS_KEY = 'openknx.cols.openknxCatalog';
export const OPENKNX_COLUMNS = [
  { key: 'name', title: N_('Anwendung'), w: 170 },
  { key: 'version', title: N_('Version'), w: 130 },
  { key: 'date', title: N_('Datum'), w: 86 },
  { key: 'description', title: N_('Beschreibung'), w: 300 },
  { key: 'file', title: N_('Datei'), w: 190 },
];

export const versionText = (it) => `${it.version ?? it.tag ?? ''}${it.prerelease ? ` · ${t('Vorabversion')}` : ''}`;

export function dateText(it) {
  const d = it.publishedAt ? new Date(it.publishedAt) : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleDateString(locale()) : '';
}

export function sizeText(bytes) {
  const n = Number(bytes);
  return Number.isFinite(n) && n > 0 ? fmtBytes(n, locale()) : '';
}

export function cellText(it, key) {
  switch (key) {
    case 'name': return it.name ?? it.repository ?? '';
    case 'version': return versionText(it);
    case 'date': return dateText(it);
    case 'description': return it.description ?? '';
    case 'file': return it.asset?.name ?? '';
    default: return '';
  }
}

export function searchValue(it, key) {
  switch (key) {
    case 'hersteller': return 'OpenKNX';
    case 'name': return it.name || undefined;
    case 'bestellnr': return [it.asset?.name, it.version, it.tag].filter(Boolean);
    case 'applikation': return it.description ? [it.description] : undefined;
    default: return undefined;
  }
}

export function filterItems(items, query) {
  const q = typeof query === 'object' && query && typeof query.match === 'function' ? query : compileOnline(query ?? '');
  return q.empty ? items : items.filter((it) => q.match((k) => searchValue(it, k)));
}
