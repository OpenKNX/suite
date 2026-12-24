import { handleSecureError, isSecureAccessCode } from '../../shared/ui/secure-access-prompt.js';
import { handleBackboneKeyError } from '../../shared/ui/backbone-key-prompt.js';

const MAX_ASKS = 3;
const retryable = (name) => name.startsWith('files') && name !== 'filesCancel';

export async function ensureRoutingKey(api, { host = null, unlock = handleBackboneKeyError, onUnlocked = () => {} } = {}) {
  const blocked = (s) => Array.isArray(s?.routingKeyMissing) && s.routingKeyMissing.includes(s?.active);
  const read = async () => { try { return await api.knxState(); } catch { return null; } };
  const before = await read();
  if (!blocked(before)) return 'ok';
  if (!before.routingKeyLocked) return 'missing';
  if (!(await unlock({ api, host }))) return 'cancelled';
  onUnlocked();
  return blocked(await read()) ? 'missing' : 'ok';
}

export function withSecureAccess(api, { host = null, handle = handleSecureError, onUnlocked = () => {} } = {}) {
  const wrapped = { ...api };
  for (const [name, fn] of Object.entries(api)) {
    if (typeof fn !== 'function' || !retryable(name)) continue;
    wrapped[name] = async (...args) => {
      let error;
      try { return await fn(...args); } catch (e) { if (!isSecureAccessCode(e?.code)) throw e; error = e; }
      for (let asked = 0; asked < MAX_ASKS; asked += 1) {
        let outcome = null;
        let last = error;
        const handled = await handle({
          api, code: error.code, host,
          onUnlocked: () => { asked -= 1; onUnlocked(); },
          retry: async () => { try { outcome = { value: await fn(...args) }; } catch (e) { if (!isSecureAccessCode(e?.code)) throw e; last = e; outcome = { again: true }; } },
        });
        if (outcome && 'value' in outcome) return outcome.value;
        if (!outcome?.again || !handled) throw last;
        error = last;
      }
      throw error;
    };
  }
  return wrapped;
}
