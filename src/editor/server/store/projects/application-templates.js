import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from '../../../../shared/core/adm-zip-namen.js';
import { appLang, helpOfRefs } from '../../../../shared/core/knxprod.js';
import { dataLayout } from '../../../../shared/repo/data-layout.mjs';
import { late } from './ctx.js';
import { createModelDiskCache } from './model-disk-cache.js';
import { globalTemplateHash } from './template-job.js';

export const SMALL_FILE_BYTES = 100 * 1024;
const HEADS_MAX = 64;
const STAMP = 'global';
const LEFT_MS = 60 * 60_000;

export function createApplicationTemplates(ctx) {
  const { catalog, cache, modelDisk: disk, liftRunner, aheadEpochs } = ctx;
  const { inAheadChain, templateAhead, appFilesOf, publicIndex, dirOf } = late(ctx, 'inAheadChain', 'templateAhead', 'appFilesOf', 'publicIndex', 'dirOf');
  const TEMP = path.join(dataLayout(ctx.dataDir).editor.work, 'templates');
  const heads = new Map();
  const loading = new Map();

  function sweep() {
    let names = [];
    try { names = fs.readdirSync(TEMP); } catch { return; }
    for (const n of names) {
      const dir = path.join(TEMP, n);
      try { if (Date.now() - fs.statSync(dir).mtimeMs > LEFT_MS) fs.rmSync(dir, { recursive: true, force: true }); } catch { }
    }
  }
  if (!ctx.guest) sweep();

  async function withStore(fn) {
    if (disk.enabled && !disk.stopped) return fn(disk);
    sweep();
    const dir = path.join(TEMP, crypto.randomBytes(8).toString('hex'));
    try { return await fn(createModelDiskCache({ dir, versions: { ...disk.versions, parser: 'temp' }, maxBytes: Number.MAX_SAFE_INTEGER, pruneAfterMs: 0 })); } finally {
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {});
    }
  }
  const store = async (to, job) => (await liftRunner.run({ kind: 'template', ...job, cache: { dir: to.dir, versions: to.versions, maxBytes: to.maxBytes } })).stored;

  function once(key, fn) {
    let run = loading.get(key);
    if (!run) {
      run = fn().catch((e) => { console.warn(`Vorlage nicht vorab geladen (${e?.message ?? e}).`); return null; }).finally(() => loading.delete(key));
      loading.set(key, run);
    }
    return run;
  }

  const projectTemplate = (prj, pid, appId, lang) => once(JSON.stringify([prj, pid, appId, lang ?? '']), async () => {
    const ahead = (from) => templateAhead(prj, pid, appId, lang, { evenIfHeld: true, ...(from && { disk: from }) });
    const there = await ahead();
    if (there) return there;
    const files = appFilesOf(prj, pid, appId);
    const e = publicIndex(prj).find((x) => x.id === pid);
    if (!e || files?.length !== 1 || !(files[0].size > SMALL_FILE_BYTES)) return null;
    const item = { id: e.id, files: e.files, manufacturerId: e.manufacturerId, makers: e.makers, noHardware: e.noHardware, apps: (e.apps ?? []).map((a) => ({ id: a.id })) };
    const epoch = aheadEpochs.get(prj) ?? 0;
    return withStore(async (to) => {
      const stored = await store(to, { product: { dir: dirOf(prj), item }, appId, lang, model: to === disk });
      return stored && (aheadEpochs.get(prj) ?? 0) === epoch ? ahead(to) : null;
    });
  });

  function headOf(hash, size, from = disk) {
    let head = heads.get(hash);
    if (!head) {
      head = from.readHead(hash, { size });
      if (!head) return null;
      heads.set(hash, head);
      if (heads.size > HEADS_MAX) heads.delete(heads.keys().next().value);
    }
    return head;
  }
  async function readGlobal({ id, size }, appId, lang, from) {
    const hash = globalTemplateHash(id, appId);
    const head = headOf(hash, size, from);
    if (!head) return null;
    const l = appLang(head, lang);
    const key = `~global/${id}#T${appId}/${l}`;
    const held = cache.getAt(key, STAMP)?.model;
    if (held) return held;
    if (!from.hasTemplate(hash, appId, l)) return null;
    return inAheadChain(async () => {
      cache.reserve(head.bytes);
      const model = await from.readTemplateAsync(hash, appId, l, { size });
      if (model) cache.set(key, { model, stamp: STAMP }, head.bytes);
      return model;
    });
  }
  async function globalTemplate(id, appId, lang) {
    const entry = catalog?.getEntry?.(id);
    if (!entry || !(entry.size > SMALL_FILE_BYTES) || catalog.hasTemplate(id, appId, lang)) return null;
    return once(JSON.stringify([id, appId, lang ?? '']), async () => {
      const there = await readGlobal(entry, appId, lang, disk);
      const file = there ? null : catalog.fileOf(id);
      if (!file) return there;
      return withStore(async (to) => (await store(to, { file, id, size: entry.size, appId, lang }) ? readGlobal(entry, appId, lang, to) : null));
    });
  }

  function globalHelp(id, appId, helpLang) {
    const entry = catalog?.getEntry?.(id);
    if (!entry || !(entry.size > SMALL_FILE_BYTES)) return undefined;
    const head = headOf(globalTemplateHash(id, appId), entry.size);
    const file = head && catalog.getFile(id);
    return file ? helpOfRefs(new AdmZip(file), head)[helpLang] : undefined;
  }

  return { projectTemplate, globalTemplate, globalHelp };
}
