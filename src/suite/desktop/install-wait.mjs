import fs from 'node:fs';
import path from 'node:path';
import { versionOfTag } from '../../shared/server/suite/update-check.js';

export const MARKER_MAX_AGE_MS = 10 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;
export const WAIT_CLOSE_MS = 4000;
export const INSTALLER_START_ARG = '--updated';

export function createInstallMarker(file, { log = () => {}, now = Date.now } = {}) {
  return {
    write({ tag, installer }) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${JSON.stringify({ tag, installer, at: now() })}\n`);
      } catch (e) { log(`Warning: update: install marker not written: ${e?.message ?? e}`); }
    },
    clear() {
      try { fs.rmSync(file, { force: true }); } catch (e) { log(`Warning: update: install marker not removed: ${e?.message ?? e}`); }
    },
  };
}

function inUse(installer, openSync) {
  try { fs.closeSync(openSync(installer, 'r+')); return false; } catch (e) { return ['EBUSY', 'EPERM', 'EACCES'].includes(e?.code); }
}

export function installStartDecision({ file, version, now = Date.now, openSync = fs.openSync, log = () => {} }) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return 'start'; text = ''; }
  let marker = null;
  try { marker = JSON.parse(text); } catch { }
  const reason = () => {
    if (typeof marker?.tag !== 'string' || typeof marker.installer !== 'string' || !Number.isFinite(marker.at)) return 'unreadable';
    if (versionOfTag(marker.tag) === version) return 'new version running';
    const age = now() - marker.at;
    if (age > MARKER_MAX_AGE_MS || age < -CLOCK_SKEW_MS) return 'too old';
    return inUse(marker.installer, openSync) ? null : 'installer finished';
  };
  const done = reason();
  if (done === null) return 'wait';
  log(`update: install marker removed (${done})`);
  createInstallMarker(file, { log }).clear();
  return 'start';
}

export function createInstallWait({ showMessage, exit, relaunch, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t), closeMs = WAIT_CLOSE_MS, log = () => {} }) {
  const abort = new AbortController();
  let timer = null;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimer(timer);
    abort.abort();
    exit();
  };
  return {
    start() {
      timer = setTimer(end, closeMs);
      Promise.resolve().then(() => showMessage(abort.signal)).then(end, (e) => { log(`Warning: update: message not shown: ${e?.message ?? e}`); end(); });
    },
    secondStart(args) {
      if (ended) return;
      if (args.includes('--quit')) { end(); return; }
      if (args.includes(INSTALLER_START_ARG)) { relaunch(); end(); }
    },
  };
}
