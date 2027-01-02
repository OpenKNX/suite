import fs from 'node:fs';
import path from 'node:path';

export function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

export function lockHeld(profile, { platform = process.platform, fsImpl = fs, isAlive = processAlive } = {}) {
  if (platform === 'win32') {
    const file = path.join(profile, 'lockfile');
    if (!fsImpl.existsSync(file)) return false;
    try { fsImpl.closeSync(fsImpl.openSync(file, 'r+')); return false; } catch (e) { return ['EBUSY', 'EPERM', 'EACCES'].includes(e?.code); }
  }
  try {
    const pid = Number(/-(\d+)$/.exec(fsImpl.readlinkSync(path.join(profile, 'SingletonLock')))?.[1]);
    return pid > 0 && isAlive(pid);
  } catch { return false; }
}
