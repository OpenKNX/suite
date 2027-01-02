import { MCP_HEADER, scrubPaths } from '../../bridge/server-access.mjs';
import { VIRTUAL_ACTIONS } from './actions.mjs';
import { createRestConfirm } from '../../bridge/server-mcp.mjs';
import { lineContent, deviceWarns } from './tools-write.mjs';
import { changeGate } from '../../plant/change-gate.mjs';
import { ControlError } from '../control-error.mjs';
import { redactParamValues, serialScrubber } from './redact.mjs';

const full = (names) => Object.freeze(names.map((n) => `virtual_${n}`));
const route = (method, pattern, need, more = {}) => Object.freeze({ method, pattern, ...(Array.isArray(need) ? { actions: full(need) } : { anyOf: full(need.anyOf) }), ...more });
const read = (pattern, need) => route('GET', pattern, need);
const post = (pattern, need, fields, more = {}) => route('POST', pattern, need, { fields: Object.freeze(fields), ...more });
export const MCP_REST_ROUTES = Object.freeze([
  read(/^\/api\/about$/, { anyOf: VIRTUAL_ACTIONS.names.map((n) => n.slice('virtual_'.length)) }),
  read(/^\/api\/lines$/, ['line_list']), read(/^\/api\/tunnels$/, ['interface_list']), read(/^\/api\/knxip-log$/, ['knxip_log_get']), read(/^\/api\/coupling$/, ['plant_get']),
  read(/^\/api\/extern-ports$/, ['extern_port_update']),
  read(/^\/api\/devices\/[^/]+\/tables$/, ['device_tables_get']), read(/^\/api\/devices\/[^/]+\/params$/, ['device_params_get']),
  post(/^\/api\/couplers$/, ['coupler_create'], ['kind', 'ia', 'product', 'mask', 'medium', 'domain', 'style', 'couplerType', 'core', 'tunnelling', 'tunnels', 'comment']),
  route('DELETE', /^\/api\/lines\/[^/]+$/, ['line_delete'], { confirm: true }),
  post(/^\/api\/devices$/, ['device_create'], ['line', 'segment', 'ia', 'product', 'mask', 'preload', 'comment']),
  route('PUT', /^\/api\/devices\/[^/]+\/ia$/, ['device_update'], { fields: Object.freeze(['ia']) }),
  route('PUT', /^\/api\/devices\/[^/]+\/max-apdu$/, ['device_update'], { fields: Object.freeze(['maxApdu']) }),
  post(/^\/api\/devices\/[^/]+\/move$/, ['device_move'], ['line', 'segment', 'ia']),
  route('PUT', /^\/api\/devices\/[^/]+\/faults$/, ['faults_update'], { fields: Object.freeze(['faults']) }),
  route('DELETE', /^\/api\/devices\/[^/]+$/, ['device_delete'], { confirm: true }),
  route('PUT', /^\/api\/extern-ports\/[^/]+$/, ['extern_port_update'], { fields: Object.freeze(['port', 'active']) }),
  route('POST', /^\/api\/devices\/[^/]+\/prog$/, ['prog_mode_update']),
  post(/^\/api\/devices\/[^/]+\/power$/, ['device_power_update'], ['on']),
  route('POST', /^\/api\/devices\/[^/]+\/restart$/, ['device_restart']),
  route('POST', /^\/api\/devices\/[^/]+\/factory$/, ['device_reset'], { confirm: true }),
]);
export const routeOpen = (r, allowed) => (r.actions ? r.actions.every((n) => allowed.has(n)) : r.anyOf.some((n) => allowed.has(n)));
const FORBIDDEN_TEXT = 'Forbidden: route not available with an MCP token.';
const refusal = (text) => ({ error: { code: 'mcpForbidden', text, params: null, msg: text } });

export function checkMcpRequest(req, pathname, { policy, trusted = false }) {
  if (req.headers[MCP_HEADER] === undefined) return null;
  if (!trusted) { delete req.headers[MCP_HEADER]; return null; }
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const hit = MCP_REST_ROUTES.find((r) => r.method === method && r.pattern.test(pathname));
  if (hit) {
    const { enabled, allowed } = policy.current();
    if (enabled && routeOpen(hit, allowed)) { req.mcpFields = hit.fields ?? []; return null; }
    if (enabled) return { status: 403, body: refusal(`Forbidden: ${(hit.actions ?? []).filter((n) => !allowed.has(n)).map((n) => `"${n}"`).join(' and ') || 'an action that reads this'} is not allowed for the MCP token.`) };
  }
  return { status: 403, body: refusal(FORBIDDEN_TEXT) };
}

export function mcpFieldRefusal(req, body) {
  if (req.headers[MCP_HEADER] === undefined || !body || typeof body !== 'object') return null;
  const extra = Object.keys(body).find((k) => !(req.mcpFields ?? []).includes(k));
  return typeof extra === 'string' ? refusal(`Forbidden: the field ${JSON.stringify(extra)} is not available with an MCP token.`) : null;
}

export function mcpWriteResponse(out) {
  const d = out?.body?.device ?? out?.device;
  const body = { ok: true, ...(d && { device: { id: d.id, ia: d.iaText } }) };
  return out?.status ? { status: out.status, body } : body;
}

export const mcpDeviceKey = (ref, control) => control.devices().find((d) => d.id === ref || d.iaText === ref || d.key === ref)?.key ?? ref;

const PARAM_FIELDS = ['key', 'state', 'loaded', 'deviceApp', 'productApp', 'product', 'appUnchecked', 'lang', 'read', 'unreadable', 'overwritten', 'code', 'codeParams'];

const scrubDeep = (v) => {
  if (typeof v === 'string') return scrubPaths(v);
  if (Array.isArray(v)) return v.map(scrubDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrubDeep(x)]));
  return v;
};

export function mcpResponse(pathname, out, control) {
  const scrub = serialScrubber(control);
  if (/^\/api\/devices\/[^/]+\/params$/.test(pathname)) {
    const safe = Object.fromEntries(PARAM_FIELDS.filter((k) => out[k] !== undefined).map((k) => [k, out[k]]));
    if (out.values) {
      let model = null;
      try { model = JSON.parse(control.deviceModel(out.key).body).model; } catch { model = null; }
      safe.values = redactParamValues(out.values, model);
    }
    return scrub(safe);
  }
  return scrub(scrubDeep(out));
}

export const mcpNeedsConfirm = (req, pathname) => req.headers[MCP_HEADER] !== undefined && MCP_REST_ROUTES.some((r) => r.method === req.method && r.pattern.test(pathname) && r.confirm === true);

function describeAction(req, url, control) {
  const [, kind, ref, op] = url.pathname.slice(1).split('/').map(decodeURIComponent);
  if (kind === 'devices') {
    const d = control.devices().find((x) => x.key === mcpDeviceKey(ref, control));
    const name = d ? `${d.iaText} ${JSON.stringify(String(d.productName ?? '').slice(0, 120))}` : JSON.stringify(ref.slice(0, 80));
    return op === 'factory' ? `Reset the virtual device ${name} to its factory state; everything programmed is lost.` : `Remove the virtual device ${name} with everything programmed into it.`;
  }
  return `Remove the line or segment ${JSON.stringify(ref.slice(0, 80))} of the virtual plant${url.searchParams.has('recursive') ? ' with all couplers and devices in it' : ''}.`;
}

function needsForce(url, control) {
  const [, kind, ref, op] = url.pathname.slice(1).split('/').map(decodeURIComponent);
  if (kind !== 'devices') { try { return !lineContent(control, ref).empty; } catch { return false; } }
  const d = control.devices().find((x) => x.key === mcpDeviceKey(ref, control));
  return Boolean(d) && deviceWarns(control, d, op === 'factory' ? 'reset' : 'remove');
}

export function createMcpRestConfirm(control) {
  const confirm = createRestConfirm();
  const stateOf = () => JSON.stringify([
    control.devices().map((d) => [d.key, d.iaText, d.bus ?? d.lines ?? null, control.contentStamp(d.key)]),
    control.lines({ stats: false }).map((l) => l.id), control.externPorts().externPorts.map((x) => [x.bus, x.port, x.active]),
  ]);
  return async function run(req, res, url, body, execute) {
    if (!needsForce(url, control)) return { out: await execute() };
    const state = stateOf();
    const r = confirm({ headers: req.headers, method: req.method, url: req.url, body, state, action: () => serialScrubber(control)(describeAction(req, url, control)) });
    if (r.refused) {
      const { status, body: b } = r.refused;
      return { refused: { status, body: { ...b, error: { code: b.code, text: b.error, params: null, msg: b.error } } } };
    }
    res.once('finish', () => r.settle(res.statusCode));
    let first = true;
    const check = () => { if (first) { first = false; if (stateOf() !== state) throw new ControlError('mcpConfirm', 'Conflict: the plant changed since the confirmation. Repeat the request without the header X-OpenKNX-Force.', null, 409); } };
    return { out: await changeGate.run(check, execute) };
  };
}
