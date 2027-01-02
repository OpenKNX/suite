import fs from 'node:fs';
import path from 'node:path';
import { writeZipSteps } from '../../core/zip-write.js';
import { nodeCodec } from '../zip-codec.js';
import { fsyncDir, fsyncFd } from '../durable-write.js';
import { retrySync } from '../rename-retry.mjs';

const CODES = {
  ENOSPC: 'diskFull', EDQUOT: 'diskFull',
  EACCES: 'notWritable', EPERM: 'notWritable', EROFS: 'notWritable',
  ENOENT: 'unreachable', ENOTDIR: 'unreachable', ENODEV: 'unreachable', ENXIO: 'unreachable', ENOTCONN: 'unreachable', ETIMEDOUT: 'unreachable', EHOSTUNREACH: 'unreachable', ENETUNREACH: 'unreachable',
};
const MAX_NUMBER = 1000;
const LOCK_DELAYS_MS = [50, 100, 200, 400, 800, 1600, 2000, 2000, 3000];

const failure = (code, cause) => Object.assign(new Error(`settings backup zip: ${code}`, cause ? { cause } : undefined), { code });

function passwordBytes(password) {
  if (password === null) return null;
  if (typeof password !== 'string' || !/^[\x20-\x7e]+$/.test(password)) throw failure('writeFailed');
  return Buffer.from(password, 'latin1');
}

const isOwnName = (s) => /^[A-Za-z0-9._-]+$/.test(s) && s !== '.' && s !== '..';

export function readContent({ path: file, size, mtimeMs }, fsImpl) {
  let fd;
  try {
    fd = fsImpl.openSync(file, 'r');
    const before = fsImpl.fstatSync(fd);
    const same = (st) => st.isFile() && st.size === (size ?? before.size) && st.mtimeMs === (mtimeMs ?? before.mtimeMs);
    if (!same(before)) throw failure('contentBusy');
    const data = fsImpl.readFileSync(fd);
    if (data.length !== before.size || !same(fsImpl.fstatSync(fd))) throw failure('contentBusy');
    return data;
  } catch (e) {
    if (e?.code === 'contentBusy') throw e;
    throw failure(e?.code === 'ERR_FS_FILE_TOO_LARGE' ? 'writeFailed' : 'contentBusy', e);
  } finally {
    if (fd !== undefined) fsImpl.closeSync(fd);
  }
}

const zipEntry = (entry, fsImpl) => ({
  name: entry.name,
  raw: () => {
    const plain = entry.path === undefined ? entry.data : readContent(entry, fsImpl);
    return { method: entry.store ? 0 : 8, crc: nodeCodec.crc32(plain), size: plain.length, data: entry.store ? plain : nodeCodec.deflateRaw(plain) };
  },
});

function makeFolders(dir, parts, fsImpl) {
  let folder = dir;
  for (const part of parts) {
    folder = path.join(folder, part);
    try { fsImpl.mkdirSync(folder); } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  }
  return folder;
}

const numbered = (name, n) => (n === 1 ? name : `${name.slice(0, -4)}-${n}.zip`);

function openTmp(folder, name, fsImpl) {
  for (let n = 1; n <= MAX_NUMBER; n++) {
    const tmp = path.join(folder, `${numbered(name, n)}.tmp`);
    if (fsImpl.existsSync(path.join(folder, numbered(name, n)))) continue;
    try { return { n, tmp, fd: fsImpl.openSync(tmp, 'wx') }; } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  }
  throw failure('writeFailed');
}

export async function writeZipFile(dir, sub, name, entries, { password, comment = null, fsImpl = fs, sleep } = {}) {
  const zipPassword = passwordBytes(password);
  const parts = String(sub).split('/');
  if (!parts.every(isOwnName) || !isOwnName(name) || !name.endsWith('.zip')) throw failure('writeFailed');
  const reachable = () => { try { return fsImpl.statSync(dir).isDirectory(); } catch (e) { return CODES[e?.code] === 'notWritable'; } };
  const locked = (fn) => retrySync(fn, { delays: LOCK_DELAYS_MS, sleep });
  let tmp;
  let fd;
  try {
    if (!fsImpl.statSync(dir).isDirectory()) throw failure('unreachable');
    const folder = makeFolders(dir, parts, fsImpl);
    let n;
    ({ n, tmp, fd } = openTmp(folder, name, fsImpl));
    const onPart = (part) => { for (let at = 0; at < part.length;) at += fsImpl.writeSync(fd, part, at, part.length - at); };
    const steps = writeZipSteps(entries.map((e) => zipEntry(e, fsImpl)), { password: zipPassword, codec: nodeCodec, date: new Date(), zip64: true, comment, onPart });
    while (!steps.next().done);
    fsyncFd(fd, { fsImpl });
    fsImpl.closeSync(fd);
    fd = undefined;
    while (fsImpl.existsSync(path.join(folder, numbered(name, n)))) n++;
    locked(() => fsImpl.renameSync(tmp, path.join(folder, numbered(name, n))));
    fsyncDir(folder, { fsImpl });
    return `${sub}/${numbered(name, n)}`;
  } catch (e) {
    if (fd !== undefined) try { fsImpl.closeSync(fd); } catch { }
    if (tmp !== undefined) try { locked(() => fsImpl.rmSync(tmp, { force: true })); } catch { }
    if (e?.code === 'contentBusy') throw e;
    if (!reachable()) throw failure('unreachable', e);
    throw failure(CODES[e?.code] ?? 'writeFailed', e);
  }
}
