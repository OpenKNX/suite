import fs from 'node:fs';
import path from 'node:path';

export function createSettingsStore({ file, bakFile = null, fsImpl = fs, rename = (a, b) => fs.renameSync(a, b) } = {}) {
  function read() {
    try {
      const j = JSON.parse(fsImpl.readFileSync(file, 'utf8'));
      return j && typeof j === 'object' && !Array.isArray(j) ? { ok: true, data: j } : { ok: false, data: null };
    } catch (e) {
      return e?.code === 'ENOENT' ? { ok: true, data: {} } : { ok: false, data: null };
    }
  }

  function merge(patch) {
    const current = read();
    if (!current.ok) return false;
    const next = { ...current.data };
    for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete next[k]; else next[k] = v; }
    fsImpl.mkdirSync(path.dirname(file), { recursive: true });
    if (bakFile && fsImpl.existsSync(file)) fsImpl.copyFileSync(file, bakFile);
    fsImpl.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
    rename(`${file}.tmp`, file);
    return true;
  }

  return { read, merge };
}
