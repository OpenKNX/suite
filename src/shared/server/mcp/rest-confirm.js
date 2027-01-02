import crypto from 'node:crypto';
import { MCP_TOKEN_ID_HEADER } from '../access/gateway.js';
import { createConfirms } from './confirm.js';

export const CONFIRM_HEADER = 'x-openknx-force';
const NEEDED = `Conflict: this request needs a confirmation. Show the action to the user, then repeat the same request with the value of force in the header ${CONFIRM_HEADER}.`;
const MISMATCH = `Conflict: the confirmation in the header ${CONFIRM_HEADER} does not match: it was already used or expired, or the request or the data changed since. Repeat the request without the header and check the action again.`;

const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
const plain = (body) => (body === undefined || body === null ? '' : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(stable(body)));
const digest = (v) => crypto.createHash('sha256').update(v).digest('hex');

export function createRestConfirm({ now } = {}) {
  const confirms = createConfirms(now ? { now } : {});
  return function check({ headers, method, url, body, state = null, action }) {
    const tokenId = String(headers[MCP_TOKEN_ID_HEADER] ?? '').split(' ')[0] || null;
    const key = JSON.stringify([method, url, digest(plain(body)), state]);
    const given = headers[CONFIRM_HEADER];
    if (given === undefined) {
      return { refused: { status: 409, body: { error: NEEDED, code: 'mcpConfirmRequired', action: String(typeof action === 'function' ? action() : action).slice(0, 1000), force: confirms.issue(key, tokenId) } } };
    }
    const back = confirms.take(given, key, tokenId);
    if (!back) return { refused: { status: 409, body: { error: MISMATCH, code: 'mcpConfirm' } } };
    let open = true;
    return { refused: null, settle(status) { if (open && status >= 400) back(); open = false; } };
  };
}
