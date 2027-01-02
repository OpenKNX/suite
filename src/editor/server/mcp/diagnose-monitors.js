import crypto from 'node:crypto';
import { ToolError } from '../../../shared/server/mcp/protocol.js';

export const CAPACITY = 10000;
export const IDLE_MS = 15 * 60_000;
export const MAX = Object.freeze({ group: 4, busmon: 2 });
const SWEEP_MS = 60_000;

export function createDiagnoseMonitors({ createBus, usable, now = () => Date.now(), idleMs = IDLE_MS, max = MAX, setInterval: every = globalThis.setInterval, clearInterval: stopEvery = globalThis.clearInterval }) {
  const items = new Map();
  let timer = null;
  const disarm = () => { if (timer && !items.size) { stopEvery(timer); timer = null; } };
  const shut = (e) => {
    items.delete(e.id);
    try { e.inst.dispose('stop'); e.inst.clear(); } catch { }
    disarm();
  };
  const sweep = () => { for (const e of [...items.values()]) if (now() - e.used >= idleMs) shut(e); };

  function projectOf(e) {
    if (!e.project || e.projectGone) return null;
    if (usable(e.project)) return e.project;
    drop(e);
    return null;
  }
  function drop(e) {
    e.projectGone = true;
    try { e.inst.setProject(null); } catch { }
  }

  function add(kind, key, token, project = null) {
    sweep();
    const same = [...items.values()].filter((e) => e.kind === kind);
    if (same.length >= max[kind]) for (const e of same) if (!e.inst.active()) shut(e);
    if ([...items.values()].filter((e) => e.kind === kind).length >= max[kind]) throw new ToolError(`Too many monitors: at most ${max[kind]} of this kind can run over MCP at the same time. Stop one of yours first.`);
    const entry = { id: `mcp-${crypto.randomBytes(4).toString('hex')}`, kind, key, tokenId: token?.id ?? null, tokenName: token?.name ?? '', started: new Date(now()).toISOString(), project, projectGone: false, used: now() };
    entry.inst = createBus({ mode: kind, key, project: project?.id ?? null, capacity: CAPACITY });
    items.set(entry.id, entry);
    if (!timer) { timer = every(sweep, SWEEP_MS); timer?.unref?.(); }
    return entry;
  }

  return {
    add,
    get: (id) => items.get(id) ?? null,
    list: (kind) => [...items.values()].filter((e) => e.kind === kind),
    has: (entry) => items.get(entry.id) === entry,
    remove: shut,
    stopWhere: (pred) => { for (const e of [...items.values()]) if (pred(e)) shut(e); },
    dropProject: (prj) => { for (const e of items.values()) if (e.project?.id === prj) drop(e); },
    projectOf,
    touch: (e) => { e.used = now(); },
    buses: () => [...items.values()].map((e) => e.inst),
    busmonKeys: () => [...items.values()].filter((e) => e.kind === 'busmon' && e.inst.active()).map((e) => e.key),
    sweep,
    closeAll() {
      const waits = [];
      for (const e of [...items.values()]) { shut(e); waits.push(Promise.resolve(e.inst.settled?.()).catch(() => {})); }
      return Promise.all(waits);
    },
  };
}
