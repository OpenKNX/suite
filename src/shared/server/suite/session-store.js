import fs from 'node:fs';
import crypto from 'node:crypto';
import { writeFileAtomicDurable } from '../durable-write.js';
import { renameRetrySync } from '../rename-retry.mjs';

export const SESSION_FLUSH_MS = 60_000;
const FORMAT = 1;

const usable = (e) => typeof e?.id === 'string' && e.id !== '' && Number.isFinite(e.created) && Number.isFinite(e.last);
const entry = ({ id, created, last, keep }) => ({ id, created, last, ...(keep === true && { keep }) });

export function createSessionStore({ file, password, log = () => {}, flushMs = SESSION_FLUSH_MS, fsImpl = fs, rename = fsImpl.renameSync } = {}) {
  let pending = null;
  let timer = null;

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; flush(); }, flushMs);
    timer.unref?.();
  }
  function flush() {
    if (!pending) return true;
    clearTimeout(timer);
    timer = null;
    try {
      const sessions = pending().map(entry);
      writeFileAtomicDurable(file, JSON.stringify({ format: FORMAT, sessions }), { fsImpl, rename: renameRetrySync(rename), mode: 0o600 });
      pending = null;
      return true;
    } catch (e) {
      log(`Warning: gateway: cannot write the session file: ${e?.message ?? e}`);
      return false;
    }
  }

  return {
    id: (token) => crypto.createHmac('sha256', password).update(String(token)).digest('hex'),
    load() {
      try {
        const data = JSON.parse(fsImpl.readFileSync(file, 'utf8'));
        if (data?.format !== FORMAT || !Array.isArray(data.sessions)) throw new Error('unknown format');
        return data.sessions.filter(usable).map(entry);
      } catch (e) {
        if (e?.code !== 'ENOENT') log(`Warning: gateway: cannot read the session file, starting without sessions (${e?.code ?? 'damaged'}): ${file}`);
        return [];
      }
    },
    save(snapshot, { revoke = false } = {}) {
      pending = snapshot;
      if (flush()) return;
      if (revoke) {
        try { fsImpl.rmSync(file, { force: true }); } catch (e) { log(`Warning: gateway: cannot remove the session file: ${e?.message ?? e}`); }
      }
      schedule();
    },
    later(snapshot) { pending = snapshot; schedule(); },
    flush: () => { flush(); },
  };
}
