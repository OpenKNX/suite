import fs from 'node:fs';
import { writeFileAtomicDurable } from '../durable-write.js';
import { renameRetrySync } from '../rename-retry.mjs';
import { isBackupPassword, isSettingsBackupValue, normalizeSettingsBackup } from '../../core/settings-backup.js';

const MODE = 0o600;

export class SettingsBackupError extends Error {
  constructor(code, field) {
    super(`settings backup: ${code}`);
    this.name = 'SettingsBackupError';
    this.code = code;
    if (field !== undefined) this.field = field;
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const passwordOf = (doc) => (isBackupPassword(doc.password) ? doc.password : null);
const view = (doc) => ({ ...normalizeSettingsBackup(doc), passwordSet: passwordOf(doc) !== null });

export function createSettingsBackupStore({ file, bak, fsImpl = fs } = {}) {
  if (!file || !bak) throw new Error('createSettingsBackupStore: file or bak missing');
  const read = renameRetrySync((f) => fsImpl.readFileSync(f, 'utf8'));
  const rename = renameRetrySync((from, to) => fsImpl.renameSync(from, to));
  const listeners = new Set();
  const restrict = (f) => { try { fsImpl.chmodSync(f, MODE); } catch { } };

  function readDoc(f) {
    let text;
    try { text = read(f); } catch (e) {
      if (e?.code === 'ENOENT') return { doc: null };
      throw new SettingsBackupError('unreadable');
    }
    try {
      const doc = JSON.parse(text);
      return isObject(doc) ? { doc } : { broken: true };
    } catch { return { broken: true }; }
  }

  function load() {
    const main = readDoc(file);
    if (main.doc) return { doc: main.doc, broken: false };
    return { doc: readDoc(bak).doc ?? {}, broken: Boolean(main.broken) };
  }

  function keepDamaged() {
    for (let i = 1; ; i++) {
      const target = `${file}.damaged${i > 1 ? `-${i}` : ''}`;
      try { fsImpl.copyFileSync(file, target, fs.constants.COPYFILE_EXCL); } catch (e) {
        if (e?.code === 'EEXIST') continue;
        throw e;
      }
      restrict(target);
      return;
    }
  }

  function update(patch) {
    if (!isObject(patch)) throw new SettingsBackupError('invalid');
    const changes = Object.entries(patch).filter(([, v]) => v !== undefined);
    for (const [field, value] of changes) {
      const ok = field === 'password' ? value === null || value === '' || isBackupPassword(value) : isSettingsBackupValue(field, value);
      if (!ok) throw new SettingsBackupError('invalid', field);
    }
    const { doc, broken } = load();
    if (!changes.length) return view(doc);
    const next = { ...doc, ...Object.fromEntries(changes) };
    if (next.password === null || next.password === '') delete next.password;
    const sets = (field) => changes.some(([f]) => f === field);
    const turnsOn = (field) => changes.some(([f, v]) => f === field && v === true);
    const touches = (...fields) => changes.some(([field]) => fields.includes(field));
    const merged = view(next);
    if (touches('dir', 'copyProjects') && merged.copyProjects && !merged.dir) throw new SettingsBackupError('folder');
    if (merged.encryptProjects && !merged.passwordSet && (turnsOn('encryptProjects') || turnsOn('copyProjects') || (sets('password') && merged.copyProjects))) {
      throw new SettingsBackupError('password');
    }
    if (broken) keepDamaged();
    const text = JSON.stringify(next, null, 2);
    writeFileAtomicDurable(file, text, { fsImpl, rename, backup: broken ? null : bak, mode: MODE });
    if (sets('password')) {
      try { writeFileAtomicDurable(bak, text, { fsImpl, rename, mode: MODE }); } catch { }
    }
    restrict(bak);
    for (const fn of listeners) { try { fn(view(next)); } catch { } }
    return view(next);
  }

  return {
    get: () => view(load().doc),
    update,
    secret: () => passwordOf(load().doc),
    onChange(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}
