import { importCatalogFiles } from './routes/catalog-import.js';
import { enT } from './mcp/common.js';
import { appOut } from './mcp/tools-katalog.js';

const entryOut = (e) => ({ product_id: e.id, file: e.file, applications: (e.apps ?? []).map(appOut), products: (e.products ?? []).map((p) => p.name).filter(Boolean).slice(0, 10) });

export function createGlobalCatalogAdd({ catalog, projects, probePool }) {
  return async (name, bytes, { beforeWrite } = {}) => {
    const file = { originalname: Buffer.from(name, 'utf8').toString('latin1'), buffer: Buffer.from(bytes) };
    const { results } = await importCatalogFiles({ catalog, projects, probePool, files: [file], overwrite: false, t: enT, beforeWrite });
    const r = results[0] ?? {};
    if (r.ok) {
      const warnings = (r.report?.warnings ?? []).map((w) => w.message);
      return { status: 'added', product_id: r.entry.id, applications: (r.entry.apps ?? []).map(appOut), ...(warnings.length && { warnings: warnings.slice(0, 20) }) };
    }
    const other = r.superseded?.entries?.[0] ?? r.conflict?.entries?.[0];
    if (!other) throw Object.assign(new Error(String(r.error ?? 'The file was not accepted.')), { failed: r.failed });
    const status = r.superseded ? 'superseded' : r.conflict.identical ? 'identical' : 'present';
    return { status, product_id: other.id, applications: (other.apps ?? []).map(appOut), ...(status !== 'identical' && { existing: entryOut(other) }) };
  };
}
