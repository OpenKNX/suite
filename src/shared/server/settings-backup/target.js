import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { retrySync } from '../rename-retry.mjs';

const windows = process.platform === 'win32';
const DENIED = new Set(['EACCES', 'EPERM', 'EROFS']);
const REMOVE_DELAYS_MS = [50, 100, 200, 400, 800, 1600];

const plain = (dir) => (windows ? dir.replace(/^[\\/]{2}\?[\\/]UNC[\\/]/i, '\\\\').replace(/^[\\/]{2}\?[\\/](?=[a-z]:)/i, '') : dir);
const isAddress = (dir) => /^[a-z][a-z0-9+.-]+:\/\//i.test(dir) || (windows && /^[\\/]{2}[.?]([\\/]|$)/.test(dir));
const isShare = (dir) => windows && /^[\\/]{2}/.test(dir);
const hasShareName = (dir) => /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(dir);
const isFull = (dir) => (windows ? isShare(dir) || /^[a-z]:[\\/]/i.test(dir) : path.isAbsolute(dir));

function realOf(dir, fsImpl) {
  try { return (fsImpl.realpathSync.native ?? fsImpl.realpathSync)(dir); } catch { return path.resolve(dir); }
}
const within = (parent, child) => {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

function statReason(dir, fsImpl) {
  try { return fsImpl.statSync(dir).isDirectory() ? null : 'missing'; } catch (e) {
    if (!DENIED.has(e?.code)) return 'missing';
    try { fsImpl.statSync(path.parse(dir).root); return 'notWritable'; } catch { return 'missing'; }
  }
}

function canWrite(dir, fsImpl, sleep) {
  const probe = path.join(dir, `.openknx-write-test-${crypto.randomBytes(6).toString('hex')}`);
  try { fsImpl.writeFileSync(probe, '', { flag: 'wx' }); } catch { return false; }
  try { retrySync(() => fsImpl.rmSync(probe, { force: true }), { delays: REMOVE_DELAYS_MS, sleep }); } catch { }
  return true;
}

export function checkTarget(dir, { dataDir, fsImpl = fs, sleep } = {}) {
  const no = (code) => ({ ok: false, code });
  if (typeof dir !== 'string' || !dir) return no('missing');
  const local = plain(dir);
  if (isAddress(local)) return no('network');
  if (isShare(local) && !hasShareName(local)) return no('missing');
  if (!isFull(local)) return no('notAbsolute');
  const reason = statReason(local, fsImpl);
  if (reason) return no(reason);
  const real = realOf(local, fsImpl);
  const data = realOf(plain(dataDir), fsImpl);
  if (within(data, real) || within(real, data)) return no('insideData');
  return canWrite(local, fsImpl, sleep) ? { ok: true } : no('notWritable');
}

export function stampOf(date) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}
