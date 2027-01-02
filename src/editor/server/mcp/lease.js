import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import { ToolError, LOCKED } from './ids.js';
import { windowKeyOf } from '../routes/projects-session.js';
import { ORPHAN_MS } from '../store/projects/edit-lock.js';

export const SAVE_WAIT_MS = 5000;
const ENDED_MAX = 100;
const POLL_MS = 50;

export const callContext = new AsyncLocalStorage();
const leaseScope = new AsyncLocalStorage();
export function guardWrites(projects) {
  return new Proxy(projects, {
    get(target, key) {
      const value = target[key];
      if (typeof value !== 'function') return value;
      return (...args) => { leaseScope.getStore()?.(); return value.apply(target, args); };
    },
  });
}
export const tokenOf = () => callContext.getStore()?.token ?? null;
export const assertAllowed = () => callContext.getStore()?.assertAllowed?.();
const newId = () => crypto.randomBytes(12).toString('base64url');

const WHY = {
  returned: 'it was returned', recalled: 'the user took the editing back', revoked: 'the token was revoked',
  takenOver: 'another window of the user took over', closed: 'the project was closed or locked', failed: 'it could not be started', switchedOff: 'MCP was switched off',
};
const STALE = 'The project changed since you read it. Read it again, decide again, then call editor_edit_begin with the new state.';
const BUSY = 'The project is busy (export, upgrade, application change or an online operation). Try again later.';
const SAVING = 'The window of the user is still saving; try again. If no window is open any more, its lock ends by itself within three minutes.';
const ARCHIVED = 'The project is archived and therefore read-only. To change it, first bring it back: editor_edit_begin with unarchive true, then editor_project_update with only archived false.';
const LEASED = 'The project is already being edited over MCP (one lease per project).';
const notStarted = (why) => `The lease was not started: ${WHY[why]}.`;

export function createEditLease({ projects, send = () => {}, writesRunning = () => 0, busy = () => false, tokens = null, saveWaitMs = SAVE_WAIT_MS }) {
  const active = new Map();
  const ended = new Map();
  const pending = new Map();

  const keyOf = (win) => (win ? windowKeyOf(win) : null);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const changedSince = (prj, lease) => {
    try { return projects.stateId(prj) !== lease.startState; } catch { return true; }
  };

  projects.onLeaseEnd((prj, lease, why) => {
    if (!active.delete(lease.id)) return;
    ended.set(lease.id, { why, tokenId: lease.tokenId });
    lease.stop.abort();
    while (ended.size > ENDED_MAX) ended.delete(ended.keys().next().value);
    send('mcpLease', { prj, state: 'ended', from: keyOf(lease.lender), why, changed: changedSince(prj, lease) });
  });
  function endWhere(match, why) {
    for (const p of pending.values()) if (match(p.tokenId)) { p.cancelled = why; p.done(); }
    for (const l of [...active.values()]) if (match(l.tokenId)) projects.leaseStop(l.prj, why);
  }
  tokens?.onRevoke?.((id) => endWhere((of) => of === id, 'revoked'));
  tokens?.access?.onChange(({ active: on }) => { if (!on) endWhere(() => true, 'switchedOff'); });

  projects.onProjectLock?.((prj) => { const p = pending.get(prj); if (p) { p.cancelled = 'closed'; p.done(); } });
  const touch = (prj) => projects.touchActivity?.(prj);

  const isArchived = (prj) => projects.readProjectShared(prj).archived === true;
  const checkArchived = (prj, unarchive) => { if (!unarchive && isArchived(prj)) throw Object.assign(new ToolError(ARCHIVED), { code: 'mcpArchived' }); };

  const alive = (holder) => !!holder && Date.now() - holder.seen < ORPHAN_MS;
  async function askWindow(prj, holder, wait, info) {
    if (!alive(holder)) return;
    wait.win = holder.win;
    wait.request = newId();
    let timer = null;
    const answered = new Promise((resolve) => { wait.done = resolve; timer = setTimeout(resolve, saveWaitMs); });
    send('mcpLease', { prj, state: 'requested', request: wait.request, from: keyOf(holder.win), ...info });
    await answered;
    clearTimeout(timer);
  }

  async function begin({ prj, reason, basedOn, exclusive = false, unarchive = false }) {
    const token = tokenOf();
    const info = { tokenName: token?.name ?? null, reason };
    for (let p = pending.get(prj); p && !exclusive && !p.exclusive && p.tokenId === (token?.id ?? null); p = pending.get(prj)) {
      await p.finished;
      if (p.cancelled) throw new ToolError(notStarted(p.cancelled));
      assertAllowed();
    }
    const running = projects.leaseOf(prj);
    const own = running && running.tokenId === (token?.id ?? null) && !running.exclusive && !exclusive;
    if (pending.has(prj) || (running && !own)) throw new ToolError(LEASED);
    if (basedOn !== undefined && basedOn !== projects.stateId(prj)) throw new ToolError(STALE);
    if (busy(prj)) throw new ToolError(BUSY);
    checkArchived(prj, unarchive);
    if (own) { touch(prj); return { leaseId: running.id, state: projects.stateId(prj) }; }
    const wait = { request: null, win: null, saved: null, done: () => {}, tokenId: token?.id ?? null, cancelled: null, exclusive };
    let finish;
    wait.finished = new Promise((resolve) => { finish = resolve; });
    pending.set(prj, wait);
    let asked = false;
    try {
      const holder = projects.editHolder(prj);
      asked = !!holder;
      await askWindow(prj, holder, wait, info);
      for (let waited = 0; !wait.cancelled && writesRunning(prj) > 0; waited += POLL_MS) {
        if (waited >= saveWaitMs) throw new ToolError(SAVING);
        await sleep(POLL_MS);
      }
      if (wait.cancelled) throw new ToolError(notStarted(wait.cancelled));
      if (!projects.exists(prj)) throw new ToolError('The project is not available any more.');
      if (projects.lockState(prj).locked) throw new ToolError(LOCKED);
      const now = projects.editHolder(prj);
      if (alive(now) && wait.saved !== now.win) throw new ToolError(SAVING);
      if (busy(prj)) throw new ToolError(BUSY);
      checkArchived(prj, unarchive);
      if (basedOn !== undefined && basedOn !== projects.stateId(prj)) throw new ToolError(STALE);
      projects.checkpoint(prj, 'assistant');
      const lease = { id: newId(), prj, tokenId: wait.tokenId, exclusive, stop: new AbortController(), ...info };
      projects.leaseStart(prj, lease);
      lease.startState = projects.stateId(prj);
      active.set(lease.id, lease);
      touch(prj);
      send('mcpLease', { prj, state: 'started', from: keyOf(lease.lender), ...info, since: lease.since });
      return { leaseId: lease.id, state: lease.startState };
    } catch (e) {
      if (asked) send('mcpLease', { prj, state: 'ended', from: keyOf(wait.win), why: wait.cancelled ?? 'failed', changed: false });
      throw e;
    } finally {
      pending.delete(prj);
      finish();
    }
  }

  function leaseFor(leaseId) {
    const lease = active.get(leaseId);
    const mine = (id) => id === (tokenOf()?.id ?? null);
    if (lease && mine(lease.tokenId)) return lease;
    const old = ended.get(leaseId);
    if (old && mine(old.tokenId)) throw new ToolError(`The lease is over: ${WHY[old.why]}. Read the project again and call editor_edit_begin.`);
    throw new ToolError('Unknown lease_id. Call editor_edit_begin first.');
  }

  function end(leaseId) {
    const old = ended.get(leaseId);
    if (old?.why === 'returned' && old.tokenId === (tokenOf()?.id ?? null)) return { state: null };
    const lease = leaseFor(leaseId);
    const state = projects.stateId(lease.prj);
    projects.leaseStop(lease.prj, 'returned');
    return { state };
  }

  function usable(leaseId, unarchive = false) {
    const lease = leaseFor(leaseId);
    const { prj } = lease;
    if (projects.lockState(prj).locked) throw new ToolError(LOCKED);
    if (busy(prj)) throw Object.assign(new ToolError(BUSY), { code: 'mcpBusy' });
    checkArchived(prj, unarchive);
    const valid = () => { if (!active.has(leaseId)) leaseFor(leaseId); };
    return { lease, prj, valid };
  }

  function underLease(leaseId, fn) {
    const { lease, prj, valid } = usable(leaseId);
    touch(prj);
    return leaseScope.run(valid, () => fn(prj, { lender: lease.lender }));
  }

  function withLease(leaseId, label, fn, { unarchive = false } = {}) {
    const { lease, prj, valid } = usable(leaseId, unarchive);
    const failed = (e) => { valid(); throw e; };
    touch(prj);
    return leaseScope.run(valid, () => {
      let out;
      try { out = projects.historyAssistant(prj, { owner: lease.lender, op: `mcp-${leaseId}-${newId()}`, label }, () => fn(prj, { signal: lease.stop.signal })); } catch (e) { return failed(e); }
      return typeof out?.then === 'function' ? out.then((r) => { touch(prj); return r; }, failed) : out;
    });
  }

  function ready(prj, win, request) {
    const wait = pending.get(prj);
    if (!wait?.request || wait.request !== request || wait.win !== win) return false;
    wait.saved = win;
    wait.done();
    return true;
  }

  return { begin, end, withLease, underLease, projectOf: (leaseId) => leaseFor(leaseId).prj, ready, any: () => active.size > 0 };
}
