import fs from 'node:fs';
import { writeFileAtomicDurable } from '../durable-write.js';
import { renameRetrySync } from '../rename-retry.mjs';
import { passwordVerifier } from '../access/password-hash.js';
import { ALL_CARDS, cardSelection } from './network-listener.js';

const FORMAT = 1;
const OFF = { enabled: false, selected: ALL_CARDS, password: null };

function parse(text) {
  const { format, network, ...others } = JSON.parse(text);
  if (format !== FORMAT) throw new Error('damaged');
  if (network === undefined) return { value: OFF, others };
  const { enabled, selected: names, password } = network;
  if (typeof enabled !== 'boolean' || (enabled && password === null)) throw new Error('damaged');
  const selected = cardSelection(names, enabled);
  if (selected === null) throw new Error('damaged');
  if (password !== null) passwordVerifier(password);
  return { value: { enabled, selected, password }, others };
}
const copy = (value) => ({ ...value, selected: Array.isArray(value.selected) ? [...value.selected] : value.selected });

export function createNetworkSettings({ file, log = () => {}, fsImpl = fs, rename = fsImpl.renameSync } = {}) {
  const move = renameRetrySync(rename);
  const readOnce = (f) => fsImpl.readFileSync(f, 'utf8');
  const read = renameRetrySync(readOnce);
  let stored = OFF;
  let others = {};
  let current = OFF;
  let unread = false;
  let keep = false;
  let problem = null;

  function setAside(mv = move) {
    try { mv(file, `${file}.damaged`); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    keep = false;
  }

  function load({ once = false } = {}) {
    let text = null;
    try { text = (once ? readOnce : read)(file); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    unread = false;
    if (text === null) { if (fsImpl.existsSync(`${file}.damaged`)) problem = 'settings-damaged'; return; }
    try { ({ value: stored, others } = parse(text)); } catch {
      keep = true;
      problem = 'settings-damaged';
      try { setAside(once ? rename : move); } catch { }
      log(`Warning: network access: damaged settings, network access stays off${keep ? '' : `, kept as ${file}.damaged`}: ${file}`);
    }
  }

  try { load(); current = stored; } catch (e) {
    unread = true;
    problem = 'settings-damaged';
    log(`Warning: network access: cannot read the settings, starting without network access (${e?.code ?? 'failed'}): ${file}`);
  }

  return {
    get: () => copy(current),
    known() {
      if (unread) try { load({ once: true }); } catch { }
      return { ...copy(stored), enabled: current.enabled };
    },
    storedPassword() { if (unread) load(); return stored.password; },
    problem: () => problem,
    save({ enabled, selected, password }) {
      if (unread) load();
      if (keep) setAside();
      writeFileAtomicDurable(file, JSON.stringify({ format: FORMAT, ...others, network: { enabled, selected, password } }), { fsImpl, rename: move, mode: 0o600 });
      stored = copy({ enabled, selected, password });
      current = stored;
      problem = null;
    },
  };
}
