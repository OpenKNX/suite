import fs from 'node:fs';
import os from 'node:os';
import { retrySync } from '../rename-retry.mjs';

const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const read = (file) => { try { return retrySync(() => fs.readFileSync(file, 'utf8')); } catch (e) { if (e?.code === 'ENOENT') return null; throw e; } };
const parse = (text) => { try { return JSON.parse(text) ?? {}; } catch { return {}; } };

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code !== 'ESRCH'; }
}

function orphaned(file, doc, { now, staleMs }) {
  if (typeof doc.at !== 'number') {
    try { return Date.now() - fs.statSync(file).mtimeMs > staleMs; } catch { return false; }
  }
  if (Math.abs(now() - doc.at) > staleMs) return true;
  return doc.host === os.hostname() && (doc.pid === process.pid || !alive(doc.pid));
}

export function releaseLock(file, token) {
  try { if (parse(fs.readFileSync(file, 'utf8')).token === token) fs.rmSync(file, { force: true }); } catch { }
}

export function takeLock(file, options) {
  try { return take(file, options); } catch (e) {
    if (BUSY.has(e?.code)) throw Object.assign(new Error(`settings backup lock: ${e.code}`, { cause: e }), { code: 'denied' });
    throw e;
  }
}

function take(file, { token, now, staleMs }) {
  const text = () => JSON.stringify({ pid: process.pid, host: os.hostname(), token, at: now() });
  const mine = () => parse(read(file)).token === token;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      retrySync(() => fs.writeFileSync(file, text(), { flag: 'wx', mode: 0o600 }));
      return {
        refresh() {
          try {
            if (!mine()) return false;
            fs.writeFileSync(file, text());
          } catch { }
          return true;
        },
        release() { try { if (mine()) retrySync(() => fs.rmSync(file, { force: true })); } catch { } },
      };
    } catch (e) { if (e?.code !== 'EEXIST') throw e; }
    const held = read(file);
    if (held === null) continue;
    if (!orphaned(file, parse(held), { now, staleMs })) return null;
    const aside = `${file}.${token}`;
    try { retrySync(() => fs.renameSync(file, aside)); } catch (e) { if (e?.code === 'ENOENT') continue; throw e; }
    const same = read(aside) === held;
    if (!same) try { fs.linkSync(aside, file); } catch { }
    retrySync(() => fs.rmSync(aside, { force: true }));
    if (!same) return null;
  }
  return null;
}
