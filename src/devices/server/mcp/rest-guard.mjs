import { Readable } from 'node:stream';
import { MCP_HEADER, MCP_TOKEN_ID_HEADER } from '../../../shared/server/access/gateway.js';
import { createRestConfirm } from '../../../shared/server/mcp/rest-confirm.js';
import { DEVICES_ACTIONS } from './actions.mjs';

const full = (names) => Object.freeze(names.map((n) => `devices_${n}`));
const route = (method, path, need, more = {}) => Object.freeze({ method, path, ...(Array.isArray(need) ? { actions: full(need) } : { anyOf: full(need.anyOf) }), ...more });
const MANAGED_ENTRY = /^\/api\/managed\/(?!adopt$)[^/]+$/;
const IMPORT_ENTRY = /^\/api\/catalog\/import\/[^/]+$/;
const CATALOG_READS = ['catalog_devices_list', 'catalog_devices_get', 'catalog_applications_list', 'catalog_applications_get'];
const hitOf = (method, path) => MCP_REST_ROUTES.find((r) => r.method === method && (r.pattern ? r.pattern.test(path) : r.path === path));
export const MCP_REST_ROUTES = Object.freeze([
  route('GET', '/api/about', { anyOf: DEVICES_ACTIONS.names.map((n) => n.slice('devices_'.length)) }),
  route('GET', '/api/managed', ['manual_list']),
  route('GET', '/api/catalog', { anyOf: ['firmware_candidate_list', ...CATALOG_READS] }),
  route('GET', '/api/catalog/asset-states', ['firmware_candidate_list']),
  route('GET', '/api/catalog/imports', { anyOf: ['firmware_candidate_list','catalog_imports_list', 'catalog_imports_get'] }),
  route('POST', '/api/catalog/import', ['catalog_imports_create']),
  route('DELETE', '/api/catalog/import/:id', ['catalog_imports_delete'], { pattern: IMPORT_ENTRY, confirm: true }),
  route('POST', '/api/ping', ['device_ping']),
  route('POST', '/api/files/list', ['file_list']),
  route('POST', '/api/files/info', ['file_get']),
  route('POST', '/api/files/exists', ['file_get']),
  route('POST', '/api/files/upload', ['file_upload'], { maxBytes: 256 * 1024 }),
  route('POST', '/api/files/delete', ['file_delete'], { confirm: true }),
  route('POST', '/api/managed/adopt', ['manual_adopt']),
  route('POST', '/api/managed', ['manual_create']),
  route('PATCH', '/api/managed/:id', ['manual_update'], { pattern: MANAGED_ENTRY }),
  route('DELETE', '/api/managed/:id', ['manual_delete'], { pattern: MANAGED_ENTRY, confirm: 'note' }),
  route('POST', '/api/loader/start', ['device_loader_start']),
  route('POST', '/api/loader/stop', ['device_loader_stop']),
]);
export const routeOpen = (r, allowed) => (r.actions ? r.actions.every((n) => allowed.has(n)) : r.anyOf.some((n) => allowed.has(n)));
const refused = (error) => ({ status: 403, body: { error, code: 'mcpForbidden' } });
const FORBIDDEN = 'Forbidden: route not available with an MCP token.';

export function checkMcpRequest(req, pathname, { policy, trusted = false }) {
  if (req.headers[MCP_HEADER] === undefined) return null;
  if (!trusted) { delete req.headers[MCP_HEADER]; delete req.headers[MCP_TOKEN_ID_HEADER]; return null; }
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const hit = hitOf(method, pathname);
  if (!hit) return refused(FORBIDDEN);
  const { enabled, allowed } = policy.current();
  if (!enabled) return refused(FORBIDDEN);
  if (!routeOpen(hit, allowed)) return refused(`Forbidden: ${(hit.actions ?? []).filter((n) => !allowed.has(n)).map((n) => `"${n}"`).join(' and ') || 'an action that reads this'} is not allowed for the MCP token.`);
  if (hit.maxBytes !== undefined && !(Number(req.headers['content-length']) <= hit.maxBytes)) return refused(`Forbidden: at most ${hit.maxBytes} bytes (with Content-Length) with an MCP token.`);
  return null;
}

const BODY_MAX = 64 * 1024;
function readAll(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); });
    req.on('end', () => resolve(size > limit ? null : Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const shown = (v) => JSON.stringify(String(v ?? '').slice(0, 200));
function describeFile(buffer) {
  let body = null;
  try { body = JSON.parse(buffer.toString('utf8')); } catch { }
  return `Delete the file ${shown(body?.path)} on the device ${shown(body?.target)}. This cannot be undone.`;
}

export function createMcpRestConfirm({ entryOf = () => null } = {}) {
  const confirm = createRestConfirm();
  return function confirmed(req, res, url) {
    if (req.headers[MCP_HEADER] === undefined) return null;
    const hit = hitOf(req.method, url.pathname);
    if (!hit?.confirm) return null;
    let entry = null;
    if (hit.confirm === 'note') {
      entry = entryOf(decodeURIComponent(url.pathname.split('/').pop()));
      if (!entry?.note) return null;
    }
    return readAll(req, BODY_MAX).then((buffer) => {
      if (buffer === null) return { refused: { status: 413, body: { error: 'Payload too large.', code: 'mcpForbidden' } } };
      const action = () => (entry ? `Delete the saved entry ${shown(entry.name)}; its note is deleted with it.` : hit.pattern === IMPORT_ENTRY ? `Delete the imported zip ${shown(url.pathname.split('/').pop())} from the catalog.` : describeFile(buffer));
      const r = confirm({ headers: req.headers, method: req.method, url: req.url, body: buffer, state: entry ? String(entry.modified ?? '') : null, action });
      if (r.refused) return r;
      res.once('finish', () => r.settle(res.statusCode));
      return { req: Object.assign(Readable.from(buffer.length ? [buffer] : []), { method: req.method, url: req.url, headers: req.headers, socket: req.socket }) };
    });
  };
}
