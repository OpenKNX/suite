import crypto from 'node:crypto';
import fs from 'node:fs';
import { appLang, assetRefs, localize, readKnxprod, withAssets, withoutAssets } from '../../../../shared/core/knxprod.js';
import { appXmlSizes, templateBytes } from './model-cache.js';
import { createModelDiskCache } from './model-disk-cache.js';
import { productsAt } from './product-store.js';

const sha1 = (x) => crypto.createHash('sha1').update(x).digest('hex');
export const globalTemplateHash = (id, appId) => sha1(`global|${id}|${appId}`);
export const projectTemplateHash = (appHash, assets) => sha1(`${appHash}|${assets.hash()}`);
export const appHeadOf = (a) => ({ id: a.id, defaultLanguage: a.defaultLanguage, languages: a.languages ? [...a.languages] : undefined, refs: assetRefs(a) });

function fromCatalog({ file, id, size, appId }) {
  const buffer = fs.readFileSync(file);
  const raw = readKnxprod(buffer, { appId }).find((a) => a.id === appId);
  if (!raw) return null;
  const xml = appXmlSizes(buffer);
  const hash = globalTemplateHash(id, appId);
  return { raw, head: { ...appHeadOf(raw), bytes: templateBytes(xml, appId, xml.byApp?.size) }, headHash: hash, hash, size, same: () => true };
}
function fromProject({ product: { dir, item }, appId, model }) {
  const at = productsAt(dir, { entryOf: () => item, box: () => null });
  const state = at.state(item.id);
  const files = state && at.appFilesOf(item.id, appId);
  if (files?.length !== 1) return null;
  const [file] = files;
  const apps = [];
  for (const z of at.appZips(item.id, files)) readKnxprod(z.buffer, { assets: false, entries: new Set(z.names), each: (app) => apps.push(withoutAssets(app)) });
  const app = apps.find((a) => a.id === appId);
  if (!app) return null;
  const [raw] = withAssets(at.view(item.id), [app]);
  const headHash = at.appHash(item.id, file);
  return {
    raw, head: { apps: apps.map(appHeadOf) }, headHash, hash: projectTemplateHash(headHash, at.assetsOf(item.id, assetRefs(app))), size: file.size,
    ...(model && { model: apps }), same: () => at.state(item.id) === state,
  };
}

export async function templateJob(job) {
  const src = job.product ? fromProject(job) : fromCatalog(job);
  if (!src) return { stored: false };
  const lang = appLang(src.raw, job.lang);
  const template = localize(src.raw, lang);
  if (!src.same()) return { stored: false };
  const disk = createModelDiskCache({ ...job.cache, pruneAfterMs: 0 });
  const size = { size: src.size };
  disk.storeHead(src.headHash, src.head, size);
  disk.storeTemplate(src.hash, job.appId, lang, template, size);
  if (src.model) disk.store(src.headHash, src.model, size);
  await disk.settle();
  return { stored: disk.hasTemplate(src.hash, job.appId, lang) };
}
