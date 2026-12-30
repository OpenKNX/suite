import { pageCsp } from './csp.js';

export const BASIC_HEADERS = Object.freeze({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
export const DEFAULT_CSP = pageCsp('default');
const CSP = 'Content-Security-Policy';
const PAGE_TYPE = /^(?:text\/html|application\/xhtml\+xml)\b/i;
const STATE = Symbol('openknxSecurityHeaders');

function named(headers) {
  if (!headers) return new Map();
  if (!Array.isArray(headers)) return new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const out = new Map();
  for (let i = 0; i + 1 < headers.length; i += 2) out.set(String(headers[i]).toLowerCase(), headers[i + 1]);
  return out;
}

function policyOf(csp, req) {
  try { return (typeof csp === 'function' ? csp(req) : csp) || DEFAULT_CSP; } catch { return DEFAULT_CSP; }
}

export function applySecurityHeaders(req, res, { csp = null } = {}) {
  if (typeof res?.setHeader !== 'function' || typeof res.writeHead !== 'function') return;
  if (res[STATE]) { if (csp) res[STATE].csp = csp; return; }
  const state = res[STATE] = { csp };
  if (!res.headersSent) for (const [k, v] of Object.entries(BASIC_HEADERS)) if (!res.hasHeader(k)) res.setHeader(k, v);
  const real = res.writeHead;
  res.writeHead = function writeHead(status, msg, headers) {
    if (typeof msg !== 'string') { headers = msg; msg = undefined; }
    if (Array.isArray(headers) && Array.isArray(headers[0])) headers = headers.flat();
    if (!res.headersSent) {
      const own = named(headers);
      const add = (k, v) => { if (!own.has(k.toLowerCase()) && !res.hasHeader(k)) res.setHeader(k, v); };
      for (const [k, v] of Object.entries(BASIC_HEADERS)) add(k, v);
      const type = String(own.get('content-type') ?? res.getHeader('content-type') ?? '');
      const page = PAGE_TYPE.test(type) || (status === 304 && /text\/html/i.test(String(req.headers?.accept ?? '')));
      if (page && !own.has('content-security-policy') && !res.hasHeader(CSP)) res.setHeader(CSP, policyOf(state.csp, req));
    }
    return msg === undefined ? real.call(res, status, headers) : real.call(res, status, msg, headers);
  };
}
