import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomicDurable } from '../../shared/server/durable-write.js';
import { sleepSync, renameRetrySync } from '../../shared/server/rename-retry.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';
import { normalizeVariant } from '../catalog/model/variant.mjs';

export const FILE_NAME = 'hardware.json';
export const BACKUP_NAME = 'hardware.bak.json';
export const ASIDE_NAME = 'hardware.defekt.json';
export const FORMAT = 1;
const MAX_ID = 120;

const cleanId = (v) => (typeof v === 'string' && v.trim().length <= MAX_ID && normalizeVariant(v) ? v.trim() : null);

function parse(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { corrupt: true }; }
  if (!data || typeof data !== 'object' || !Number.isInteger(data.format) || data.format < 1) return { corrupt: true };
  const isMap = data.devices !== null && typeof data.devices === 'object' && !Array.isArray(data.devices);
  if (!isMap && data.format <= FORMAT) return { corrupt: true };
  const entries = new Map();
  for (const [key, value] of Object.entries(isMap ? data.devices : {})) {
    const serial = normalizeKnxSerial(key);
    const id = cleanId(value);
    if (serial && id) entries.set(serial, id);
  }
  return data.format > FORMAT ? { future: data.format, entries } : { entries };
}

export function createHardwareStore({ dir, fsImpl = fs, rename = null, sleep = sleepSync, log = () => {} } = {}) {
  if (!dir) throw new TypeError('createHardwareStore: dir fehlt');
  const file = path.join(dir, FILE_NAME);
  const backup = path.join(dir, BACKUP_NAME);
  const move = rename ?? renameRetrySync((from, to) => fsImpl.renameSync(from, to), sleep);
  let entries = new Map();
  let locked = false;
  let backedUp = false;
  const listeners = new Set();

  const read = (f) => {
    let text;
    try { text = fsImpl.readFileSync(f, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { absent: true } : { error: e }; }
    return parse(text);
  };
  const setAside = (from) => {
    for (let i = 0; ; i++) {
      const to = path.join(dir, i ? ASIDE_NAME.replace('.json', `-${i + 1}.json`) : ASIDE_NAME);
      if (fsImpl.existsSync(to)) continue;
      move(from, to);
      log(`${from} is damaged – set aside as ${to}`);
      return;
    }
  };
  function write() {
    const saveBackup = !backedUp && fsImpl.existsSync(file);
    writeFileAtomicDurable(file, JSON.stringify({ format: FORMAT, devices: Object.fromEntries(entries) }, null, 2), { fsImpl, rename: move, backup: saveBackup ? backup : null });
    if (saveBackup) backedUp = true;
  }
  const lock = (from, reason) => { locked = true; log(`${from} cannot be used (${reason}) – left untouched, hardware IDs are kept until restart only`); };

  function load() {
    const first = read(file);
    if (first.entries) {
      entries = first.entries;
      if (first.future) lock(file, `newer format ${first.future}`);
      return;
    }
    if (first.error) { lock(file, first.error.message ?? String(first.error)); return; }
    if (first.corrupt) {
      try { setAside(file); } catch (e) { lock(file, e?.message ?? String(e)); return; }
    }
    const bak = read(backup);
    if (bak.entries && !bak.future) {
      entries = bak.entries;
      log(`Hardware IDs restored from the backup ${backup}`);
      try { write(); } catch (e) { log(`Hardware IDs could not be written: ${e?.message ?? e}`); }
      return;
    }
    if (bak.future || bak.error) lock(backup, bak.error?.message ?? `newer format ${bak.future}`);
    else if (bak.corrupt) {
      try { setAside(backup); } catch (e) { lock(backup, e?.message ?? String(e)); }
    }
  }
  load();

  function note(serial, deviceId) {
    const key = normalizeKnxSerial(serial);
    const id = cleanId(deviceId);
    if (!key || !id) return false;
    const old = entries.get(key);
    if (old !== undefined && normalizeVariant(old) === normalizeVariant(id)) return false;
    entries.set(key, id);
    if (!locked) {
      try { write(); } catch (e) {
        if (old === undefined) entries.delete(key); else entries.set(key, old);
        log(`Hardware IDs could not be written: ${e?.message ?? e}`);
        return false;
      }
    }
    for (const fn of [...listeners]) fn({ serial: key, deviceId: id });
    return true;
  }

  return {
    file, backup,
    list: () => [...entries].map(([serial, deviceId]) => ({ serial, deviceId })),
    get: (serial) => entries.get(normalizeKnxSerial(serial)) ?? null,
    note,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
