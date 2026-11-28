import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { buildCatalog } from '../../shared/core/openknx-catalog-model.js';
import { buildKnxprodFromRelease, knxprodNameOf, ReleaseError } from '../../shared/server/openknx-catalog/release-knxprod.js';
import { ZipError } from '../../shared/server/openknx-catalog/zip-reader.mjs';
import { createKnxprodSigner } from '../../shared/server/openknx-catalog/knxprod-sign.mjs';

const isZip = (a) => /\.zip$/i.test(a.name) && a.url;

export function createCatalogKnxprod({ source, assets, imports = null, masterOf = null, signer = createKnxprodSigner(), json, readJson }) {
  function find({ repository, tag, asset }) {
    const state = source?.state() ?? {};
    const model = buildCatalog({ applications: state.applications, releases: state.releases });
    const file = model.apps.find((x) => x.repository === repository)?.releases.find((r) => r.tag === tag)?.assets.filter(isZip).find((a) => a.name === asset);
    if (!file) throw new ManagedError(404, 'unknownRelease', N_('Das Release wurde im OpenKNX-Katalog nicht gefunden.'));
    return file;
  }

  async function sourceOf(body) {
    if (body?.import !== undefined && body?.import !== null) {
      if (!imports) throw new ManagedError(404, 'unknownImport', N_('Dieser Import ist nicht vorhanden'));
      const { entry, buffer } = imports.resolve(String(body.import));
      return { name: entry.name, buffer };
    }
    const file = find({ repository: String(body?.repository ?? ''), tag: String(body?.tag ?? ''), asset: String(body?.asset ?? '') });
    const loaded = await assets.load(file.url, null);
    return { name: file.name, buffer: loaded.buffer };
  }

  async function build(res, body) {
    const file = await sourceOf(body);
    const loaded = file;
    let built;
    try {
      built = await buildKnxprodFromRelease(loaded.buffer, { master: async (schema) => (await masterOf?.(schema))?.data ?? null });
    } catch (e) {
      if (e instanceof ReleaseError) throw new ManagedError(422, e.code, e.text, e.params);
      if (e instanceof ZipError) throw new ManagedError(422, 'badZip', N_('Das Zip lässt sich nicht lesen ({reason})'), { reason: e.code });
      throw e;
    }
    const name = knxprodNameOf(file.name);
    const headers = {
      'Content-Type': 'application/octet-stream', 'Content-Length': built.bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    };
    if (built.warnings?.length) headers['X-OpenKNX-Warnings'] = Buffer.from(JSON.stringify(built.warnings.map((w) => ({ text: w.text, params: w.params ?? null }))), 'utf8').toString('base64url');
    res.writeHead(200, headers);
    res.end(Buffer.from(built.bytes));
  }

  async function zip(res, body) {
    const file = await sourceOf(body);
    const bytes = Buffer.from(file.buffer);
    res.writeHead(200, {
      'Content-Type': 'application/zip', 'Content-Length': bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `attachment; filename="${file.name.replace(/[^ -~]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    });
    res.end(bytes);
  }

  function route(req, res, url, fail) {
    const p = url.pathname;
    if (p !== '/api/catalog/knxprod' && p !== '/api/catalog/knxprod-sign' && p !== '/api/catalog/zip') return false;
    const run = async () => {
      if (req.method !== (p === '/api/catalog/knxprod-sign' ? 'GET' : 'POST')) throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (p === '/api/catalog/knxprod-sign') return json(res, 200, await signer.status());
      if (p === '/api/catalog/zip') return zip(res, await readJson(req));
      return build(res, await readJson(req));
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  return { route };
}
