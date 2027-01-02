import crypto from 'node:crypto';
import { ToolError } from './protocol.js';

export const CONFIRM_MAX = 200;
export const CONFIRM_MS = 10 * 60 * 1000;
export const FORCE_PROP = { type: 'string', minLength: 1, maxLength: 64, description: 'Only after an answer of the same call that held a warning and force: repeat the call with that value.' };
export const FORCE_NOTE = 'Nothing was done. Show the warning to the user; only if the user agrees call again with the same arguments and force.';
export const FORCE_MISMATCH = 'The force value does not match: it was already used or expired, was issued for another call or token, or was never issued. Call again without force and check the warning.';

export function createConfirms({ now = () => Date.now(), ttlMs = CONFIRM_MS } = {}) {
  const open = new Map();
  const clean = () => { for (const [id, e] of open) if (e.until <= now()) open.delete(id); };
  return {
    issue(key, tokenId = null, scope = null) {
      clean();
      const id = crypto.randomBytes(24).toString('base64url');
      open.set(id, { key, tokenId, scope, until: now() + ttlMs });
      while (open.size > CONFIRM_MAX) open.delete(open.keys().next().value);
      return id;
    },
    take(id, key, tokenId = null) {
      clean();
      const entry = open.get(id);
      if (!entry || entry.key !== key || entry.tokenId !== tokenId) return null;
      open.delete(id);
      return () => { open.set(id, entry); };
    },
    stale(id, tokenId = null, scope = null) {
      clean();
      const entry = open.get(id);
      if (!entry || entry.tokenId !== tokenId || entry.scope !== scope) return false;
      open.delete(id);
      return true;
    },
  };
}

export function createForce(options) {
  const confirms = createConfirms(options);
  return function force({ tool, given, key, tokenId = null, preview = null, note = FORCE_NOTE }) {
    if (given !== undefined) {
      const back = confirms.take(given, key, tokenId);
      if (back) return { back };
      if (!confirms.stale(given, tokenId, tool)) throw new ToolError(FORCE_MISMATCH);
    }
    if (!preview) return { back: () => {} };
    return { answer: { preview_only: true, ...preview, force: confirms.issue(key, tokenId, tool), note: [preview.note, note].filter(Boolean).join(' ') } };
  };
}
