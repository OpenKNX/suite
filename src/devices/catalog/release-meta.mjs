import { listZip, readZipFile, safeName } from '../../shared/server/openknx-catalog/zip-reader.mjs';
import { releaseRoot } from '../../shared/server/openknx-catalog/release-root.mjs';
import { decode } from '../../shared/core/xml.js';
import { isReleaseLabel, normalizeAppId, safeUrl } from '../../shared/core/openknx-catalog-model.js';

const JSON_NAME = 'data/openknx-release.json';
const CONTENT_NAME = 'data/content.xml';
export const MAX_META_BYTES = 1024 * 1024;
export const MAX_FIRMWARES = 500;
const SHORT = 200;
const LONG = 4000;
const PATH = 500;
const URL_MAX = 2000;

const NONE = () => ({ source: null, version: null, appId: null, type: null, beta: null, prerelease: null, built: null, application: null, firmwares: [] });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = (v, max = SHORT) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max).trim() || null : null);

const displayName = (v) => { const name = clean(v); return name && name.toLowerCase() !== 'firmware' ? name : null; };

function decodeText(buf) {
  const le = buf[0] === 0xff && buf[1] === 0xfe;
  if (!le && !(buf[0] === 0xfe && buf[1] === 0xff)) return buf.toString('utf8').replace(/^\uFEFF/, '');
  const body = Buffer.from(buf.subarray(2, 2 + ((buf.length - 2) & ~1)));
  return (le ? body : body.swap16()).toString('utf16le');
}

const httpsUrl = (v) => {
  if (typeof v !== 'string' || v.length > URL_MAX) return null;
  const u = safeUrl(v);
  return u?.startsWith('https:') ? u : null;
};

function docsUrl(value, repo) {
  const text = clean(value, URL_MAX);
  if (!text) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return httpsUrl(text);
  const base = /^(https:\/\/github\.com\/[^/?#]+\/[^/?#]+?)(?:\.git)?\/?$/.exec(repo ?? '')?.[1];
  const parts = text.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').split('/');
  if (!base || parts.some((p) => p === '' || p === '.' || p === '..')) return null;
  try { return httpsUrl(`${base}/blob/HEAD/${parts.map(encodeURIComponent).join('/')}`); } catch { return null; }
}

function applicationOf(a) {
  if (!isObject(a)) return null;
  const repo = httpsUrl(a.repo);
  const raw = isObject(a.links) ? a.links : {};
  const links = {};
  for (const [key, url] of [['wiki', httpsUrl(raw.wiki)], ['forum', httpsUrl(raw.forum)], ['docs', docsUrl(raw.docs, repo)]]) if (url) links[key] = url;
  return {
    repo, name: clean(a.name), productName: clean(a.productName), publisher: clean(a.publisher), description: clean(a.description, LONG),
    category: clean(a.category), status: clean(a.status), maintainer: clean(a.maintainer), links,
  };
}

function zipPath(value, base = '') {
  if (typeof value !== 'string' || !value.trim() || value.length > PATH) return null;
  const rel = value.trim().replace(/\\/g, '/');
  if (rel.startsWith('/') || /^[A-Za-z]:/.test(rel)) return null;
  const out = [];
  for (const part of `${base}${rel}`.split('/')) {
    if (part === '' || part === '.') continue;
    if (part !== '..') out.push(part);
    else if (!out.length) return null;
    else out.pop();
  }
  return out.length ? safeName(out.join('/')) : null;
}

function jsonMeta(data) {
  if (!isObject(data) || data.OpenKnxContentType !== 'OpenKNX/Release' || !Array.isArray(data.firmwares)) return null;
  const firmwares = [];
  for (const f of data.firmwares.slice(0, MAX_FIRMWARES)) {
    const firmware = isObject(f) ? zipPath(f.firmware) : null;
    if (!firmware) continue;
    firmwares.push({
      name: displayName(f.deviceName) ?? displayName(f.name), deviceId: clean(f.deviceId), processor: clean(f.processor), firmware, ota: zipPath(f.ota),
      upload: (Array.isArray(f.upload) ? f.upload.slice(0, 10) : []).map((u) => clean(u, 20)).filter(Boolean),
    });
  }
  const appId = typeof data.appId === 'string' && data.appId.length <= 10 ? normalizeAppId(data.appId) : null;
  const type = clean(data.type, 40);
  const beta = data.beta === true;
  const built = clean(data.built, 40);
  return {
    source: 'json', version: clean(data.version, 40), appId: /^\$[0-9A-F]{4}$/.test(appId ?? '') ? appId : null,
    type, beta, prerelease: beta || !isReleaseLabel(type ?? 'release'),
    built: built && !Number.isNaN(Date.parse(built)) ? built : null, application: applicationOf(data.application), firmwares,
  };
}

function withoutComments(text) {
  let out = '';
  let from = 0;
  for (let at = text.indexOf('<!--'); at >= 0; at = text.indexOf('<!--', from)) {
    out += text.slice(from, at);
    const end = text.indexOf('-->', at + 4);
    if (end < 0) return out;
    from = end + 3;
  }
  return out + text.slice(from);
}

const PRODUCT_RE = /<Product(?=\s)(?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>/g;
const attrOf = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? decode(m[1] ?? m[2]) : null; };

function contentMeta(text) {
  const firmwares = [];
  for (const [tag] of withoutComments(text).matchAll(PRODUCT_RE)) {
    const firmware = zipPath(attrOf(tag, 'Firmware'), 'data/');
    if (!firmware) continue;
    firmwares.push({ name: displayName(clean(attrOf(tag, 'Name'))?.replace(/^firmware[-_]/i, '')), deviceId: null, processor: clean(attrOf(tag, 'Processor')), firmware, ota: null, upload: [] });
    if (firmwares.length >= MAX_FIRMWARES) break;
  }
  return firmwares.length ? { ...NONE(), source: 'content', firmwares } : null;
}

export function readReleaseMeta(zip) {
  let entries;
  try { entries = listZip(zip); } catch { return NONE(); }
  const root = releaseRoot(entries);
  const below = (meta) => (root ? { ...meta, firmwares: meta.firmwares.map((f) => ({ ...f, firmware: `${root}${f.firmware}`, ota: f.ota && `${root}${f.ota}` })) } : meta);
  const textOf = (name) => {
    const entry = entries.find((e) => e.name.toLowerCase() === `${root}${name}`.toLowerCase());
    if (!entry) return null;
    try { return decodeText(readZipFile(zip, entry, { maxFileBytes: MAX_META_BYTES })); } catch { return null; }
  };
  const json = textOf(JSON_NAME);
  if (json !== null) {
    try { const meta = jsonMeta(JSON.parse(json)); if (meta) return below(meta); } catch { }
  }
  const content = textOf(CONTENT_NAME);
  if (content !== null) {
    try { const meta = contentMeta(content); if (meta) return below(meta); } catch { }
  }
  return NONE();
}
