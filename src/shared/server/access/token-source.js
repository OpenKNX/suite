import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newToken, isLoopbackHost } from './local-token.js';

export const TOKEN_ENV = 'OPENKNX_TOKEN';
export const TOKEN_FORM = /^[A-Za-z0-9_-]{16,128}$/;
export const DEV_TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function resolveBrowserToken({ app, port, host, password = '', dev = false, env = process.env, persist = false, dir = os.tmpdir(), now = Date.now, maxAgeMs = DEV_TOKEN_MAX_AGE_MS } = {}) {
  if (password) return null;
  if (!isLoopbackHost(host)) return null;
  if (dev === true) return null;
  const fromEnv = env[TOKEN_ENV];
  if (typeof fromEnv === 'string' && fromEnv !== '') {
    if (!TOKEN_FORM.test(fromEnv)) throw new Error(`${TOKEN_ENV} muss 16 bis 128 Zeichen lang sein und darf nur A–Z, a–z, 0–9, _ und - enthalten`);
    return fromEnv;
  }
  const portNo = Number(port);
  if ((persist || env.WATCH_REPORT_DEPENDENCIES === '1') && Number.isInteger(portNo) && portNo > 0) return persistedToken({ file: path.join(dir, `openknx-token-${app}-${portNo}.json`), now, maxAgeMs });
  return newToken();
}

export function persistedToken({ file, now, maxAgeMs, posix = process.platform !== 'win32', uid = process.getuid?.(), lstat = fs.lstatSync }) {
  let unsafe = false;
  try {
    if (posix) {
      const st = lstat(file);
      if (!st.isFile() || st.uid !== uid || (st.mode & 0o077) !== 0) { unsafe = true; throw new Error('unsicher'); }
    }
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof saved?.token === 'string' && TOKEN_FORM.test(saved.token) && Number.isFinite(saved.at) && now() - saved.at < maxAgeMs && now() - saved.at >= 0) return saved.token;
  } catch { }
  const token = newToken();
  try {
    if (unsafe) fs.unlinkSync(file);
    fs.writeFileSync(file, JSON.stringify({ token, at: now() }), { mode: 0o600, ...(unsafe && { flag: 'wx' }) });
  } catch { }
  return token;
}
