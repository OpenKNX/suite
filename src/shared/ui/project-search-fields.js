import { CATALOG_SEARCH } from './catalog-search-fields.js';
import { N_ } from '../core/i18n.js';
import { projectSearchSpecs } from '../core/project-search-fields.js';
import { stampText } from '../core/project-rows.js';
import { compileQuery } from '../core/search-query.js';
import { FOLDER_KINDS } from '../core/search-folders.js';
import { t } from './i18n.js';

export { FOLDER_KINDS };

export { stampText };

const some = (v) => (v === '' || v === undefined || v === null ? undefined : v);

const textField = (key, label) => ({ key, kind: 'text', label, desc: label });
const NAMED_FIELDS = [textField('name', N_('Name')), textField('beschreibung', N_('Beschreibung')), textField('nummer', N_('Nummer'))];
const NAMED_OF = { name: 'name', beschreibung: 'description', nummer: 'number' };
const namedGet = (d, k) => some(d[NAMED_OF[k]]);
const ENTRY_FIELDS = [...CATALOG_SEARCH.products.fields, textField('version', N_('Version')), textField('verwendet', N_('Verwendet von')), textField('global', N_('Im globalen Katalog'))];
const entryGet = (d, k) => {
  switch (k) {
    case 'name': return some(d.name);
    case 'bestellnr': return some(d.order);
    case 'hersteller': return some(d.manufacturer);
    case 'applikation': return some(d.appName);
    case 'medium': return d.medium ? String(d.medium).split(',') : undefined;
    case 'datei': return some(d.file);
    case 'version': return some(d.version);
    case 'verwendet': return some(d.used);
    case 'global': return some(d.global);
    default: return undefined;
  }
};

export const SEARCH_SPECS = {
  ...projectSearchSpecs(t),
  spaces: { fields: NAMED_FIELDS, get: namedGet, feldsuche: false },
  entries: { fields: ENTRY_FIELDS, get: entryGet, feldsuche: true },
};
SEARCH_SPECS.areas = SEARCH_SPECS.lines;
const SEGMENT_FIELDS = [textField('name', N_('Name')), textField('beschreibung', N_('Beschreibung')), textField('medium', N_('Medientyp')), textField('domaene', N_('Domänenadresse'))];
const SEGMENT_OF = { name: 'name', beschreibung: 'description', medium: 'medium', domaene: 'domain' };
SEARCH_SPECS.segments = { fields: SEGMENT_FIELDS, get: (d, k) => some(d[SEGMENT_OF[k]]), feldsuche: false };
SEARCH_SPECS.funcs = SEARCH_SPECS.spaces;
SEARCH_SPECS.trades = SEARCH_SPECS.spaces;

export function folderSpec(kind) {
  return FOLDER_KINDS.includes(kind) ? SEARCH_SPECS[kind === 'gas' ? 'gas' : 'devices'] : undefined;
}

export function folderFilter(kind, query, gaStyle) {
  const spec = folderSpec(kind);
  if (!spec) return { ok: false, error: String(kind), errors: [{ term: String(kind), code: 'kind', message: String(kind) }], empty: false, match: () => false };
  const q = compileQuery(query, spec.fields, { gaStyle, named: true });
  if (q.errors.length) return { ok: false, error: q.errors[0].message, errors: q.errors, empty: false, match: () => false };
  return { ok: true, error: '', errors: [], empty: !!q.empty, match: q.empty ? () => true : (row) => q.match((key) => spec.get(row, key)) };
}

export const searchOptions = (kind, gaStyle) => ({ gaStyle, named: !!SEARCH_SPECS[kind].feldsuche });

export function queryFilter(kind, q) {
  if (q.empty) return null;
  const get = SEARCH_SPECS[kind].get;
  return (row) => q.match((key) => get(row, key));
}

export const rowFilter = (kind, text, gaStyle) => queryFilter(kind, compileQuery(text, SEARCH_SPECS[kind].fields, searchOptions(kind, gaStyle)));

const NAMED_COLUMNS = { name: 'name', description: 'beschreibung', number: 'nummer' };
export const SEARCH_COLUMNS = {
  lines: { address: 'pa', name: 'name', description: 'beschreibung', medium: 'medium', devices: 'geraete' },
  segments: { name: 'name', description: 'beschreibung', medium: 'medium', domain: 'domaene' },
  spaces: NAMED_COLUMNS,
  funcs: NAMED_COLUMNS,
  gas: { address: 'ga', name: 'name', description: 'beschreibung', central: 'zentral', dpt: 'dpt', length: 'laenge', count: 'anzahl', last: 'wert', func: 'funktion', part: 'teil' },
  assocs: { object: 'objekt', device: 'geraet', send: 'senden', dpt: 'dpt', product: 'produkt', app: 'applikation', size: 'laenge', priority: 'prio',
    gas: { field: 'ga', sep: ', ' }, description: 'beschreibung' },
  devices: { address: 'pa', room: 'teil', description: 'beschreibung', app: 'applikation', manufacturer: 'hersteller', serial: 'seriennr', order: 'bestellnr', product: 'produkt', name: 'name' },
  entries: { manufacturer: 'hersteller', name: 'name', order: 'bestellnr', medium: { field: 'medium', sep: ',' }, appName: 'applikation', version: 'version', used: 'verwendet', global: 'global' },
};

const THEME_KINDS = { adressen: ['gas', 'assocs'], projekt: ['lines', 'devices', 'spaces'], kataloge: ['entries'] };
export function historyThemeFields(theme, extra = []) {
  const seen = new Set();
  return [...(THEME_KINDS[theme] ?? []).flatMap((k) => SEARCH_SPECS[k].fields), ...extra].filter((f) => !seen.has(f.key) && seen.add(f.key));
}
