import AdmZip from 'adm-zip';
import { ConvertError } from '../../../shared/knx-convert/src/index.js';
import { readKnxprod } from '../../../shared/core/knxprod.js';
import { readMeta, metaFields } from '../../../shared/core/meta.js';
import { entryPath } from '../../../shared/core/zip-path.js';
import { format } from '../../../shared/core/i18n.js';
import { checkKnxprodFile } from '../knxproj/check.js';
import { checkZipLimits } from '../zip-limits.js';
import { checkProductBlocked } from './product-blocked.js';

function lean(buffer, zip) {
  const names = zip.getEntries().filter((e) => !e.isDirectory && /_A-.*\.xml$/i.test(entryPath(e).split('/').pop())).map((e) => entryPath(e).split('/').pop().replace(/\.xml$/i, ''));
  const whole = () => metaFields(readMeta(zip), readKnxprod(buffer));
  if (!names.length || new Set(names.map((n) => n.toLowerCase())).size !== names.length) return whole();
  const meta = readMeta(zip);
  const apps = [];
  for (const id of names) {
    const got = readKnxprod(buffer, { appId: id });
    if (!got.some((a) => a.id === id)) return whole();
    apps.push(...metaFields(meta, got).apps);
  }
  return { ...metaFields(meta, []), apps };
}

export function prepareCatalogFile(buffer) {
  checkProductBlocked(buffer, (text, params) => Object.assign(new Error(format(text, params)), { text, params, code: 'PRODUCT_BLOCKED' }));
  checkZipLimits(buffer);
  const check = checkKnxprodFile(buffer);
  const all = lean(buffer, new AdmZip(buffer));
  return { check, all };
}

export function errorToPlain(e) {
  const plain = { name: e?.name ?? 'Error', message: String(e?.message ?? e), props: {} };
  for (const [k, v] of Object.entries(e ?? {})) {
    if (k === 'cause' || k === 'stack') continue;
    try { plain.props[k] = structuredClone(v); } catch { }
  }
  return plain;
}
export function plainToError(o) {
  if (o.name === 'ConvertError') return new ConvertError(o.props.code, o.message, o.props.details ?? {});
  return Object.assign(new Error(o.message), o.props);
}
