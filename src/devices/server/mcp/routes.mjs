import { N_ } from '../../../shared/core/i18n.js';
import { DEVICES_MCP_GRANTABLE_LEVELS as GRANTABLE, normalizeDevicesLevels } from '../../core/mcp-levels.mjs';
import { MCP_TOKEN_PATH, MCP_TOKEN_ID_PATH, MCP_ACCESS_PATH, MCP_TOKEN_ROUTES, findMcpTokenRoute, mcpTokenPathKnown, mcpTokenRefusal, mcpTokenFailure } from '../../../shared/server/mcp/token-http.js';
import { ManagedError } from '../../store/managed-store.mjs';

const KEYS = ['mcpAllowed', 'mcpLevels'];
const invalid = () => new ManagedError(400, 'invalid', N_('Ungültiger Wert.'));

export function createMcpRoutes({ store, tokenStore = null, json, readJson, failure, crossSite = () => false, onChange = () => {} }) {
  const stored = () => {
    const r = store?.read();
    if (!r?.ok) return {};
    const out = Object.fromEntries(KEYS.filter((k) => r.data[k] !== undefined && r.data[k] !== null).map((k) => [k, r.data[k]]));
    if (out.mcpLevels !== undefined) {
      const levels = GRANTABLE.filter((x) => normalizeDevicesLevels(out.mcpLevels).has(x));
      if (levels.length) out.mcpLevels = levels; else delete out.mcpLevels;
    }
    return out;
  };

  function patchOf(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
    const patch = {};
    for (const [k, v] of Object.entries(body)) {
      if (k === 'mcpAllowed' && (v === null || typeof v === 'boolean')) patch[k] = v === null ? undefined : v;
      else if (k === 'mcpLevels' && (v === null || (Array.isArray(v) && v.every((x) => GRANTABLE.includes(x)) && new Set(v).size === v.length))) patch[k] = v?.length ? GRANTABLE.filter((x) => v.includes(x)) : undefined;
      else throw invalid();
    }
    return patch;
  }

  async function settings(req, res) {
    if (req.method === 'GET') return json(res, 200, stored());
    if (req.method !== 'PATCH') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
    if (crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
    const patch = patchOf(await readJson(req));
    if (!store?.merge(patch)) throw new ManagedError(409, 'settingsUnreadable', N_('Die Einstellungen sind nicht lesbar; es wird nichts gespeichert.'));
    onChange();
    return json(res, 200, stored());
  }

  async function token(req, res, path) {
    const hit = findMcpTokenRoute(req.method, path);
    if (!hit) {
      res.setHeader('Allow', MCP_TOKEN_ROUTES.filter((r) => r.path === (path === MCP_TOKEN_PATH || path === MCP_ACCESS_PATH ? path : MCP_TOKEN_ID_PATH)).map((r) => r.method).join(', '));
      throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
    }
    if (req.method !== 'GET' && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
    const body = req.method === 'POST' || req.method === 'PATCH' ? await readJson(req) : undefined;
    try {
      return json(res, hit.route.status, hit.route.run(tokenStore, { id: hit.params.id, body }));
    } catch (e) {
      const f = mcpTokenFailure(e);
      return failure(res, f.status, f.body.code ?? 'internal', f.body.text, f.body.params ?? null, f.body.error);
    }
  }

  return function route(req, res, path, fail) {
    const isToken = Boolean(tokenStore) && mcpTokenPathKnown(path);
    if (path !== '/api/settings' && !isToken) return false;
    const refused = mcpTokenRefusal(req.headers);
    if (refused) { req.resume(); json(res, refused.status, refused.body); return true; }
    const run = async () => {
      if (isToken) return token(req, res, path);
      return settings(req, res);
    };
    run().catch((e) => { req.resume(); fail(res, e); });
    return true;
  };
}
