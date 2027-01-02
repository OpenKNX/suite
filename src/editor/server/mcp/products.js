import { hardwareProducts, chosenProduct, sameAppId } from '../../../shared/core/meta.js';
import { ToolError } from './ids.js';
import { enT } from './common.js';

const CANDIDATES_MAX = 20;
const text = (description, max) => ({ type: 'string', maxLength: max, description });
export const PRODUCT_PROPS = {
  order_number: text('Order number of the product.', 100),
  product_id: text('product_id from editor_catalog_list or editor_global_catalog_list.', 200),
  application: text('Application program id or name, if the product has several.', 200),
};
const lower = (s) => String(s ?? '').trim().toLowerCase();

export function addToProjectCatalog(ctx, prj, request) {
  return ctx.guarded(() => {
    try {
      return ctx.projects.addToCatalog(prj, { ...request, replace: false, t: enT });
    } catch (e) {
      if (e?.extra?.conflict) throw new ToolError(`The project catalog already has a different file of this application version (product_id ${e.extra.conflict.entries?.[0]?.id ?? 'unknown'}); it is not replaced over MCP. Use that product_id or replace it in the editor.`, { untrusted: true });
      throw e;
    }
  });
}

export function intoProject(ctx, prj, hit, undos = null) {
  if (hit.source === 'project') return { entry: hit.entry, appId: hit.appId, item: hit.item };
  const { entry, undo } = addToProjectCatalog(ctx, prj, { pid: hit.entry.id, ...(hit.appId && { appId: hit.appId }), ...(hit.item && { item: hit.item }), ...(undos && { undoable: true }) });
  if (undo) undos.push(undo);
  const appId = hit.appId ? entry.apps.find((a) => sameAppId(a.id, hit.appId))?.id ?? null : null;
  const item = hit.item ? chosenProduct(entry, { appId, item: hit.item, order: hit.orderNumber })?.item?.id ?? null : null;
  if (hit.appId && !appId) throw new ToolError('The product was added to the project catalog, but the application is not in it; no device was added.', { failed: true });
  return { entry, appId, item };
}

export function createProductFinder({ projects, catalog = null }) {
  function hardwareOf(source, prj, entry, appId) {
    try {
      if (source === 'project') return projects.catalogHardware(prj, entry.id, appId);
      const parsed = catalog.getProduct(entry.id);
      return parsed ? hardwareProducts(parsed.zip, appId) : [];
    } catch { return []; }
  }

  function rowsOf(entry) {
    const rows = [
      ...(entry.items ?? []).map((i) => ({ entry, appId: i.appId ?? null, item: i.id, productRef: null, orderNumber: i.product?.orderNumber ?? '', text: i.product?.text || i.name || '' })),
      ...(entry.hardwareItems ?? []).map((h) => ({ entry, appId: h.appId ?? null, item: null, productRef: h.productRefId, orderNumber: h.orderNumber ?? h.product?.orderNumber ?? '', text: h.text ?? h.product?.text ?? '' })),
    ];
    const listed = new Set(rows.map((r) => r.appId));
    for (const a of entry.apps ?? []) if (!listed.has(a.id)) rows.push({ entry, appId: a.id, item: null, productRef: null, orderNumber: '', text: a.name ?? '' });
    return rows;
  }

  const appOf = (row) => row.entry.apps?.find((a) => a.id === row.appId) ?? null;
  const describe = (row) => `product_id ${row.entry.id}, application ${row.appId ?? 'none'} ${JSON.stringify(appOf(row)?.name ?? '')}, order_number ${JSON.stringify(row.orderNumber)} ${JSON.stringify(row.text)}`;

  function matches(source, prj, entries, { product_id: id, order_number: order, application }) {
    let rows = entries.filter((e) => id === undefined || e.id === id.trim()).flatMap(rowsOf);
    if (application !== undefined) {
      const want = lower(application);
      rows = rows.filter((r) => lower(r.appId) === want || lower(appOf(r)?.name) === want);
    }
    if (order !== undefined) {
      const want = lower(order);
      let hits = rows.filter((r) => lower(r.orderNumber) === want);
      if (!hits.length) {
        for (const r of rows) {
          if (!r.appId) continue;
          const hw = hardwareOf(source, prj, r.entry, r.appId).find((h) => lower(h.orderNumber) === want);
          if (hw) hits.push({ entry: r.entry, appId: r.appId, item: null, productRef: hw.productRefId, orderNumber: hw.orderNumber, text: hw.text });
        }
      }
      rows = hits;
    }
    return [...new Map(rows.map((r) => [`${r.entry.id}|${r.appId}|${r.item ?? r.productRef ?? ''}`, r])).values()];
  }

  return function find(prj, args, fits = null, { global: globalOnly = false } = {}) {
    if (args.product_id === undefined && args.order_number === undefined) throw new ToolError('Give order_number or product_id (see editor_global_catalog_list or editor_catalog_list).');
    let source = globalOnly ? 'global' : 'project';
    const wrong = [];
    const allowed = (rows) => (fits ? rows.filter((r) => fits(r.entry, appOf(r)) || (wrong.push(r), false)) : rows);
    let hits = globalOnly ? allowed(catalog ? matches('global', prj, catalog.listProducts(), args) : []) : allowed(matches('project', prj, projects.listCatalog(prj), args));
    if (!hits.length && catalog && !globalOnly) { source = 'global'; hits = allowed(matches('global', prj, catalog.listProducts(), args)); }
    if (!hits.length && wrong.length) throw new ToolError(fits.reason);
    if (!hits.length) throw new ToolError('No product with these details in the project catalog or the global catalog. Use editor_global_catalog_list, or editor_online_catalog_search and editor_online_catalog_download to get it from an online source.');
    if (hits.length === 1 && !hits[0].item && !hits[0].productRef && hits[0].appId) {
      const hw = hardwareOf(source, prj, hits[0].entry, hits[0].appId);
      if (new Set(hw.map((h) => h.orderNumber)).size > 1) hits = hw.map((h) => ({ ...hits[0], productRef: h.productRefId, orderNumber: h.orderNumber, text: h.text }));
    }
    if (hits.length > 1) throw new ToolError(`Several products match; narrow down with order_number, product_id or application: ${hits.slice(0, CANDIDATES_MAX).map(describe).join('; ')}${hits.length > CANDIDATES_MAX ? '; …' : ''}.`, { untrusted: true });
    return { source, ...hits[0] };
  };
}
