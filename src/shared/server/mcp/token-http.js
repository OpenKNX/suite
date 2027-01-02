import { N_, format } from '../../core/i18n.js';
import { MCP_HEADER } from '../access/gateway.js';
import { McpTokenError, MCP_TOKEN_MAX, MCP_TOKEN_NAME_MAX } from './token-store.js';
import { McpAccessError } from './access-store.js';

const INTERNAL = N_('Interner Fehler: {detail}');
const FAILURES = {
  nameMissing: [400, N_('Bitte einen Namen für das Token angeben.')],
  nameTooLong: [400, N_('Der Name darf höchstens {max} Zeichen lang sein.'), { max: MCP_TOKEN_NAME_MAX }],
  nameInvalid: [400, N_('Der Name darf keine Steuerzeichen enthalten.')],
  nameTaken: [400, N_('Es gibt schon ein Token mit diesem Namen.')],
  tooMany: [409, N_('Es sind höchstens {max} Tokens möglich. Bitte zuerst eines widerrufen.'), { max: MCP_TOKEN_MAX }],
  notFound: [404, N_('Dieses Token gibt es nicht mehr.')],
};
const ACCESS_FAILURES = {
  invalid: [400, N_('Die Angaben zu den MCP-Freigaben sind ungültig.')],
  unsaved: [409, N_('Die MCP-Freigaben können hier nicht gespeichert werden.')],
};
const FORBIDDEN = 'Forbidden: the MCP token cannot manage settings or the MCP token; use the user interface.';
export const MCP_TOKEN_PATH = '/api/mcp-token';
export const MCP_TOKEN_ID_PATH = `${MCP_TOKEN_PATH}/:id`;
export const MCP_ACCESS_PATH = '/api/mcp-access';
export const MCP_TOKEN_HEADERS = { 'Cache-Control': 'no-store' };

export const MCP_TOKEN_ROUTES = [
  { method: 'GET', path: MCP_TOKEN_PATH, status: 200, run: (store) => store.list() },
  { method: 'POST', path: MCP_TOKEN_PATH, status: 201, run: (store, { body } = {}) => store.create(body?.name) },
  { method: 'PATCH', path: MCP_TOKEN_ID_PATH, status: 200, run: (store, { id, body } = {}) => store.rename(id, body?.name) },
  { method: 'DELETE', path: MCP_TOKEN_ID_PATH, status: 200, run: (store, { id } = {}) => store.revoke(id) },
  { method: 'GET', path: MCP_ACCESS_PATH, status: 200, run: (store) => accessOf(store).view() },
  { method: 'PATCH', path: MCP_ACCESS_PATH, status: 200, run: (store, { body } = {}) => accessOf(store).patch(body) },
];

const accessOf = (store) => { if (!store.access) throw new McpTokenError('notFound'); return store.access; };

function matchPath(pathname) {
  if (pathname === MCP_ACCESS_PATH) return { path: MCP_ACCESS_PATH, params: {} };
  if (pathname === MCP_TOKEN_PATH) return { path: MCP_TOKEN_PATH, params: {} };
  const rest = String(pathname).startsWith(`${MCP_TOKEN_PATH}/`) ? pathname.slice(MCP_TOKEN_PATH.length + 1) : '';
  return rest && !rest.includes('/') ? { path: MCP_TOKEN_ID_PATH, params: { id: rest } } : null;
}

export function findMcpTokenRoute(method, pathname) {
  const m = matchPath(pathname);
  const route = m && MCP_TOKEN_ROUTES.find((r) => r.method === method && r.path === m.path);
  return route ? { route, params: m.params } : null;
}

export const mcpTokenPathKnown = (pathname) => matchPath(pathname) !== null;

export function mcpTokenRefusal(headers = {}) {
  if (headers[MCP_HEADER] === undefined) return null;
  return { status: 403, body: { error: FORBIDDEN, code: 'mcpForbidden' } };
}

export function mcpTokenFailure(e, t = null) {
  const known = e instanceof McpTokenError ? FAILURES[e.code] : e instanceof McpAccessError ? ACCESS_FAILURES[e.code] : null;
  const [status, text, params] = known ?? [500, INTERNAL, { detail: String(e?.message ?? e) }];
  const body = t ? { error: t(text, params) } : { error: format(text, params), text, ...(params && { params }) };
  return { status, body: known ? { ...body, code: e.code } : body };
}
