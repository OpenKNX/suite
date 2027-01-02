import { N_ } from '../../shared/core/i18n.js';
import { buildCatalog, firmwaresOf, normalizeAppId } from '../../shared/core/openknx-catalog-model.js';
import { ManagedError } from '../store/managed-store.mjs';
import { AssetError, parseDigest } from '../../shared/server/openknx-catalog/asset-cache.mjs';
import { listZip, firmwareFiles, readZipFile, ZipError } from '../../shared/server/openknx-catalog/zip-reader.mjs';
import { variantOf, withCatalogIds, labelOf, isSamd } from '../catalog/model/variant.mjs';
import { zipParts, impApp, importVersion } from '../catalog/model/zip-name.mjs';
import { readReleaseMeta } from '../catalog/release-meta.mjs';
import { filesWithArch, listedFiles } from '../catalog/firmware-files.mjs';
import { isUnsupportedArch } from '../flash/arch.mjs';
import { crossSite } from './flash.mjs';

const pause = () => new Promise((resolve) => setImmediate(resolve));

const STATUS = { busy: 409, 'remove-failed': 500, 'bad-url': 400, 'download-failed': 502, timeout: 504, 'too-large': 413, 'sha-mismatch': 409, aborted: 499 };

function* zipEntries(releases) {
  const apps = releases?.data && typeof releases.data === 'object' ? releases.data : {};
  for (const app of Object.values(apps)) for (const e of Array.isArray(app?.releases) ? app.releases : []) if (e && typeof e.url === 'string' && e.url.startsWith('https://')) yield e;
}
const zipName = (url) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? ''); } catch { return ''; } };

export function zipAssetsOf(releases) {
  return [...zipEntries(releases)].filter((e) => /\.zip$/i.test(zipName(e.url))).map((e) => ({ url: e.url, digest: parseDigest(e.digest) }));
}

export function findAsset(releases, url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return null;
  for (const e of zipEntries(releases)) if (e.url === url) return { name: zipName(url), size: null, digest: parseDigest(e.digest), binaries: firmwaresOf(e) };
  return null;
}

export function createCatalogAssets({ source, cache, imports = null, send = () => {}, json, access = null }) {
  const archMemo = new Map();
  const importArchMemo = new Map();
  const archsOf = (buffer, firmwares = []) => listedFiles(buffer, firmwares).map((f) => f.arch ?? null);
  async function cachedArchs(url, digest) {
    const firmwares = findAsset(source?.state().releases, url)?.binaries ?? [];
    const key = JSON.stringify(firmwares);
    if (archMemo.get(url)?.key === key) return archMemo.get(url).archs;
    await pause();
    const hit = cache?.peek({ url, sha256: digest });
    if (!hit) return null;
    let archs = null;
    try { archs = archsOf(hit.buffer, firmwares); } catch { archs = null; }
    archMemo.set(url, { key, archs });
    return archs;
  }
  async function importArchs() {
    const out = {};
    for (const e of imports?.list?.() ?? []) {
      if (!e?.hasFirmware || !e.sha256) continue;
      if (!importArchMemo.has(e.sha256)) {
        await pause();
        let archs = null;
        try { const { buffer } = imports.resolve(e.sha256); archs = archsOf(buffer, readReleaseMeta(buffer).firmwares); } catch { archs = null; }
        if (archs) importArchMemo.set(e.sha256, archs);
        else continue;
      }
      out[e.sha256] = importArchMemo.get(e.sha256);
    }
    return out;
  }
  const running = new Map();
  const lookup = (url) => {
    const a = findAsset(source?.state().releases, url);
    if (!a) throw new ManagedError(404, 'unknownAsset', N_('Diese Adresse steht nicht im Katalog'));
    return a;
  };

  async function load(url, sha256Param) {
    const a = lookup(url);
    if (sha256Param && a.digest && parseDigest(sha256Param) !== a.digest) throw new ManagedError(409, 'sha-mismatch', N_('Die Prüfsumme passt nicht zum Katalog'));
    if (!cache) throw new ManagedError(503, 'noCache', N_('Der Zwischenspeicher für Assets ist nicht verfügbar'));
    archMemo.delete(url);
    try {
      const r = await cache.load({ url, size: a.size, sha256: a.digest, onProgress: (p) => { running.set(url, { url, phase: p.phase, done: p.done, total: p.total }); send('assetload', { url, ...p }); } });
      running.delete(url);
      send('assetload', { url, phase: 'done', done: r.size, total: r.size });
      return { ...r, name: a.name, binaries: a.binaries };
    } catch (e) {
      running.delete(url);
      send('assetload', { url, phase: 'error', error: e?.code ?? 'internal', ...(e instanceof AssetError ? { text: e.text, params: e.params } : {}) });
      if (e instanceof AssetError) throw new ManagedError(STATUS[e.code] ?? 502, e.code, e.text, e.params);
      throw e;
    }
  }

  const zipError = (e) => { throw e instanceof ZipError ? new ManagedError(422, 'badZip', N_('Das Zip lässt sich nicht lesen ({reason})'), { reason: e.code }) : e; };

  const GROUP = { uf2: ['uf2'], bin: ['bin', 'factory'], factory: ['bin', 'factory'], gz: ['gz'] };

  function fileOfZip(zip, file, binaries = []) {
    try {
      const entry = listZip(zip).find((x) => x.name === file);
      if (!entry || !firmwareFiles([entry]).length) throw new ManagedError(404, 'noFile', N_('Diese Datei steht nicht im Zip'));
      const all = withCatalogIds(filesWithArch(zip, binaries), binaries);
      const chosen = all.find((f) => f.name === file);
      const group = all.filter((f) => GROUP[chosen.kind].includes(f.kind) && (f === chosen || !isSamd(f.arch)));
      const variants = [...new Set(group.map(variantOf))];
      return { buffer: readZipFile(zip, entry), chosen, variant: variantOf(chosen), variants, files: group };
    } catch (e) { return zipError(e); }
  }

  function importOf(id) {
    if (!imports) throw new ManagedError(404, 'unknownImport', N_('Dieser Import ist nicht vorhanden'));
    return imports.resolve(id);
  }

  function importFiles(buffer) {
    const { firmwares } = readReleaseMeta(buffer);
    return withCatalogIds(listedFiles(buffer, firmwares), firmwares).map((f) => ({ ...f, label: labelOf(f, firmwares) }));
  }

  function peekCached(url, sha256) {
    const a = lookup(url);
    if (!cache) throw new ManagedError(503, 'noCache', N_('Der Zwischenspeicher für Assets ist nicht verfügbar'));
    const pinned = parseDigest(sha256);
    if (pinned && a.digest && pinned !== a.digest) throw new ManagedError(409, 'assetChanged', N_('Der Katalog nennt inzwischen eine andere Prüfsumme – bitte das Paket neu laden'));
    const r = cache.peek({ url, sha256: pinned ?? a.digest });
    if (!r) {
      if (a.digest && cache.status?.({ url, sha256: pinned ?? a.digest }) === 'mismatch') throw new ManagedError(409, 'sha-mismatch', N_('Die Prüfsumme (SHA-256) der Datei stimmt nicht mit dem Katalog überein – bitte das Paket neu laden'));
      throw new ManagedError(409, 'assetNotLoaded', N_('Das Paket ist nicht (mehr) geladen – bitte erneut laden'));
    }
    return { a, r };
  }

  const cachedZip = (url) => peekCached(url, null).r.buffer;

  function cachedFiles(url) {
    try {
      const { a, r } = peekCached(url, null);
      return withCatalogIds(listedFiles(r.buffer, a.binaries), a.binaries).map((f) => ({ name: f.base, dir: f.dir, kind: f.kind, size: f.size, arch: f.arch ?? null, device_id: f.deviceId ?? null }));
    } catch { return null; }
  }

  async function firmwareArchs(urls, appId, exceptImport = null) {
    const releases = source?.state().releases;
    const assets = urls.map((url) => ({ url, digest: findAsset(releases, url)?.digest ?? null }));
    if (!cache || !assets.every((a) => cache.cached({ url: a.url, sha256: a.digest }))) return null;
    const lists = [];
    for (const a of assets) lists.push(await cachedArchs(a.url, a.digest));
    const own = (imports?.list?.() ?? []).filter((i) => i.hasFirmware && i.sha256 !== exceptImport && (i.appIds ?? []).some((id) => normalizeAppId(id) === normalizeAppId(appId)));
    if (own.length) { const all = await importArchs(); for (const i of own) lists.push(all[i.sha256] ?? null); }
    return lists;
  }

  async function loadFiles(url) {
    const r = await load(url, null);
    try { return { sha256: r.sha256, files: withCatalogIds(listedFiles(r.buffer, r.binaries), r.binaries).map((f) => ({ name: f.name, base: f.base, kind: f.kind, arch: f.arch ?? null, deviceId: f.deviceId ?? null })) }; } catch (e) { return zipError(e); }
  }

  const firmwareImports = () => (imports?.list?.() ?? []).filter((e) => e?.hasFirmware && e.sha256).sort((a, b) => (b.importedAt ?? 0) - (a.importedAt ?? 0));
  function importedFiles(id) {
    try { return importFiles(importOf(id).buffer).map((f) => ({ name: f.base, dir: f.dir, kind: f.kind, size: f.size, arch: f.arch ?? null, device_id: f.deviceId ?? null })); } catch { return null; }
  }
  function loadImport(id) {
    const { entry, buffer } = importOf(id);
    try { return { entry, sha256: entry.sha256, files: importFiles(buffer).map((f) => ({ name: f.name, base: f.base, kind: f.kind, arch: f.arch ?? null, deviceId: f.deviceId ?? null })) }; } catch (e) { return zipError(e); }
  }

  const refuse = (info) => { throw new ManagedError(409, 'unsupportedChip', N_('Die Firmware ist für einen {chip}. Das unterstützt der Gerätemanager nicht.'), { chip: info.chosen.arch }); };
  async function catalogFile(request) {
    const info = await readFile(request);
    if (isUnsupportedArch(info.chosen.arch)) refuse(info);
    return info;
  }

  function exportRefOf({ url = null, import: importId = null } = {}) {
    if (importId) {
      const e = (imports?.list?.() ?? []).find((x) => x.sha256 === String(importId).toLowerCase());
      if (!e) return null;
      return { ref: { import: e.sha256 }, fileName: e.name, app: impApp(e), version: importVersion(e), variant: zipParts(e.name, e.appName)?.variant ?? null, appIds: e.appIds ?? [] };
    }
    if (!url) return null;
    const state = source?.state() ?? {};
    for (const app of buildCatalog({ applications: state.applications, devices: state.devices, releases: state.releases }).apps) {
      for (const r of app.releases) {
        const a = r.assets.find((x) => x.url === url && /\.zip$/i.test(x.name));
        if (!a) continue;
        const p = zipParts(a.name, app.repository);
        return { ref: { key: app.key, tag: r.tag, asset: a.name }, fileName: a.name, app: app.label ?? app.key, version: p?.version ?? r.version ?? r.tag, variant: p?.variant ?? null, appIds: app.appIds.map((x) => x.appId) };
      }
    }
    return null;
  }

  async function readFile({ url, sha256, file, import: importId = null }) {
    if (importId) { const { buffer } = importOf(importId); const { firmwares } = readReleaseMeta(buffer); return fileOfZip(buffer, file, firmwares); }
    const { a, r } = peekCached(url, sha256);
    return fileOfZip(r.buffer, file, a.binaries);
  }

  function route(req, res, url, fail) {
    const p = url.pathname;
    if (p !== '/api/catalog/asset' && p !== '/api/catalog/asset-state' && p !== '/api/catalog/asset-file' && p !== '/api/catalog/asset-states') return false;
    const run = async () => {
      if (req.method === 'DELETE' && p === '/api/catalog/asset') {
        if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
        const a = lookup(url.searchParams.get('url') ?? '');
        if (!cache) throw new ManagedError(503, 'noCache', N_('Der Zwischenspeicher für Assets ist nicht verfügbar'));
        try {
          archMemo.delete(url.searchParams.get('url'));
          const removed = await cache.remove({ url: url.searchParams.get('url'), sha256: a.digest });
          if (removed) send('assetload', { url: url.searchParams.get('url'), phase: 'removed', done: 0, total: 0 });
          return json(res, 200, { removed });
        } catch (e) { if (e instanceof AssetError) throw new ManagedError(STATUS[e.code] ?? 500, e.code, e.text, e.params); throw e; }
      }
      if (req.method !== 'GET') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const target = url.searchParams.get('url') ?? '';
      const importId = url.searchParams.get('import');
      if (importId && p === '/api/catalog/asset-state') throw new ManagedError(400, 'badRequest', N_('Für Importe gibt es keinen Ladezustand'));
      if (importId && p === '/api/catalog/asset') {
        const { entry, buffer } = importOf(importId);
        try { return json(res, 200, { url: null, import: entry.id, name: entry.name, sha256: entry.sha256, verified: true, size: buffer.length, cached: true, files: importFiles(buffer) }); } catch (e) { return zipError(e); }
      }
      if (p === '/api/catalog/asset-file') {
        const info = await readFile({ url: target, sha256: url.searchParams.get('sha256'), file: url.searchParams.get('file') ?? '', import: importId });
        if (isSamd(info.chosen.arch)) refuse(info);
        const data = info.buffer;
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
        return res.end(data);
      }
      if (p === '/api/catalog/asset-states') {
        const hits = zipAssetsOf(source?.state().releases).filter((a) => cache?.cached({ url: a.url, sha256: a.digest }));
        const cached = [...new Set(hits.map((a) => a.url))];
        if (url.searchParams.get('archs') !== '1') return json(res, 200, { cached });
        const archs = {};
        for (const a of hits) { const list = await cachedArchs(a.url, a.digest); if (list) archs[a.url] = list; }
        return json(res, 200, { cached, archs, importArchs: await importArchs() });
      }
      if (p === '/api/catalog/asset-state') {
        const a = lookup(target);
        return json(res, 200, { cached: Boolean(cache?.cached({ url: target, sha256: a.digest })) });
      }
      if (url.searchParams.get('cachedOnly') === '1') {
        const { a, r: hit } = peekCached(target, url.searchParams.get('sha256'));
        try { return json(res, 200, { url: target, name: a.name, sha256: hit.sha256, verified: a.digest !== null, size: hit.buffer.length, cached: true, files: withCatalogIds(listedFiles(hit.buffer, a.binaries), a.binaries) }); } catch (e) { return zipError(e); }
      }
      const r = await load(target, url.searchParams.get('sha256'));
      try {
        const files = withCatalogIds(listedFiles(r.buffer, r.binaries), r.binaries);
        return json(res, 200, { url: target, name: r.name, sha256: r.sha256, verified: r.verified, size: r.size, cached: r.cached, files });
      } catch (e) { return zipError(e); }
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  return { route, cachedFiles, firmwareArchs, loadFiles, firmwareImports, importedFiles, loadImport, catalogFile, exportRefOf, cachedZip, load, snapshot: () => [...running.values()].map((e) => ({ ...e })), close() {} };
}
