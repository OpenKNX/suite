
import crypto from 'node:crypto';
import { StoreError } from './base.js';
import { runBarrier } from './deferred.js';
import { onDropMemory } from './derive.js';
import { N_ } from '../../../../shared/core/i18n.js';
import { createEditHandover } from './edit-handover.js';

export const ORPHAN_MS = 3 * 60 * 1000;
export const WINDOW_RE = /^[A-Za-z0-9_.:-]{1,100}$/;
export const windowIdOf = (value) => (typeof value === 'string' && WINDOW_RE.test(value) ? value : null);

export function createEditLock(ctx) {
  const { editLocks } = ctx;
  const leases = ctx.leases ?? new Map();
  const now = () => ctx.editNow();
  const leaseSubs = new Set();
  const handover = createEditHandover({ isFree: (prj) => !editLocks.has(prj) && !leases.has(prj), now, ...(ctx.editGraceMs != null && { graceMs: ctx.editGraceMs }) });
  const boot = crypto.randomBytes(8).toString('hex');
  const revs = new Map();
  const bumpState = (prj) => { revs.set(prj, (revs.get(prj) ?? 0) + 1); };
  onDropMemory((prj) => bumpState(prj));
  const stateId = (prj) => crypto.createHash('sha256').update(JSON.stringify([boot, prj, revs.get(prj) ?? 0, ctx.readProjectShared(prj).modified ?? ''])).digest('base64url').slice(0, 16);
  const liveId = (prj) => { ctx.boxOf(prj); return crypto.createHash('sha256').update(JSON.stringify(['live', boot, prj, revs.get(prj) ?? 0])).digest('base64url').slice(0, 16); };

  const liveMark = (prj) => `${revs.get(prj) ?? 0}:${ctx.keys.has(prj) ? 1 : 0}`;

  const uiOpen = new Set();
  const isOpen = (prj) => uiOpen.has(prj);
  const closeOpen = (prj) => { if (uiOpen.delete(prj)) ctx.projectGone?.(prj); };
  const markOpen = (prj) => { if (ctx.exists(prj) && !ctx.isSealedDir(ctx.dirOf(prj))) uiOpen.add(prj); };
  const markUnlockedOpen = (prj) => { if (ctx.exists(prj) && !ctx.lockState(prj).locked) uiOpen.add(prj); };

  const leaseOf = (prj) => leases.get(prj) ?? null;
  const onLeaseEnd = (fn) => { leaseSubs.add(fn); return () => leaseSubs.delete(fn); };
  function leaseStart(prj, lease) {
    if (leases.has(prj)) throw leasedError(prj);
    lease.lender = editLocks.get(prj)?.win ?? null;
    lease.since = now();
    leases.set(prj, lease);
    handover.hold(prj);
    return lease;
  }
  function leaseStop(prj, why) {
    const lease = leases.get(prj);
    if (!lease) return null;
    leases.delete(prj);
    ctx.historyAssistantEnd?.(prj);
    for (const fn of [...leaseSubs]) { try { fn(prj, lease, why); } catch (e) { console.warn(`Projekt ${prj}: Ende der Leihe nicht vollständig verarbeitet (${e?.message ?? e}).`); } }
    return lease;
  }
  const LOCKED = N_('Das Projekt wird in einem anderen Fenster bearbeitet.');
  const leaseInfo = (lease) => ({ tokenName: lease.tokenName ?? null, reason: lease.reason ?? '', since: lease.since });
  function leasedError(prj) {
    const lease = leases.get(prj);
    return new StoreError(409, LOCKED, { code: 'editLocked', prj, assistant: leaseInfo(lease), since: lease.since, lastSeen: now(), idleMs: 0, orphaned: false });
  }
  const closedWins = new Map();
  const locked = (h, prj) => new StoreError(409, LOCKED, {
    code: 'editLocked', prj, since: h.since, lastSeen: h.seen, idleMs: Math.max(0, now() - h.seen), orphaned: now() - h.seen >= ORPHAN_MS,
  });
  const closedError = (prj) => new StoreError(409, 'Das Projekt wurde in einem anderen Fenster geschlossen.', { code: 'projectClosed', prj });
  const take = (prj, win, page) => {
    const t = now();
    const h = { win, page: page ?? null, since: t, seen: t };
    ctx.historyOwner?.(prj, win);
    editLocks.set(prj, h);
    return h;
  };

  const acquireEdit = (prj, win, opts = {}) => { const r = acquire(prj, win, opts); handover.acquired(prj, win); return r; };
  function acquire(prj, win, { takeover = false, page = null } = {}) {
    if (!win) throw new StoreError(400, 'Die Fensterkennung fehlt.', { code: 'windowRequired' });
    closedWins.get(prj)?.delete(win);
    uiOpen.add(prj);
    const lease = leases.get(prj);
    const leaseEnded = !!lease && takeover;
    if (leaseEnded) leaseStop(prj, lease.lender === win ? 'recalled' : 'takenOver');
    else if (lease && lease.lender !== win) throw leasedError(prj);
    const h = editLocks.get(prj);
    if (!h) return { holder: true, since: take(prj, win, page).since, takenFrom: null, leaseEnded };
    if (h.win === win) { h.seen = now(); if (page) h.page = page; return { holder: true, since: h.since, takenFrom: null, leaseEnded }; }
    if (!takeover) throw locked(h, prj);
    const from = h.win;
    return { holder: true, since: take(prj, win, page).since, takenFrom: from, leaseEnded };
  }
  function heartbeatEdit(prj, win, page = null) {
    if (!win) throw new StoreError(400, 'Die Fensterkennung fehlt.', { code: 'windowRequired' });
    if (closedWins.get(prj)?.has(win)) throw closedError(prj);
    const h = editLocks.get(prj);
    if (h && h.win !== win) { const e = locked(h, prj); e.extra.takenOver = true; throw e; }
    const r = acquireEdit(prj, win, { page });
    return { holder: true, since: r.since };
  }
  function joinEdit(prj, win, page = null) {
    if (!win) throw new StoreError(400, 'Die Fensterkennung fehlt.', { code: 'windowRequired' });
    if (editLocks.get(prj)?.win !== win && !handover.join(prj, win, page)) return { holder: false };
    return { holder: true, since: acquireEdit(prj, win, { page }).since };
  }
  function releaseEdit(prj, win, page = null, { close = false, gone = false } = {}) {
    const h = editLocks.get(prj);
    if (gone && win && h?.win !== win) handover.leave(prj, win, page);
    if (!h || !win || h.win !== win) return {};
    if (page && h.page && h.page !== page) return {};
    editLocks.delete(prj);
    if (gone && !close) handover.leave(prj, win, page, { holder: true });
    if (close) {
      handover.drop(prj);
      leaseStop(prj, 'closed');
      closeOpen(prj);
      ctx.historyDrop?.(prj);
      try { runBarrier(ctx.dirOf(prj)); } catch (e) { console.warn(`Projekt ${prj}: Zusammenschreiben beim Schließen fehlgeschlagen (${e?.message ?? e}) – das Protokoll bleibt erhalten.`); }
    }
    return {};
  }
  function noteClosed(prj, win) {
    if (!win) return;
    if (!closedWins.has(prj)) closedWins.set(prj, new Set());
    closedWins.get(prj).add(win);
  }
  const closedFor = (prj, win) => !!win && !!closedWins.get(prj)?.has(win);
  function dropEdit(prj) { leaseStop(prj, 'closed'); editLocks.delete(prj); handover.drop(prj); closeOpen(prj); ctx.historyDrop?.(prj); }
  function guardEdit(prj, win, { read = false } = {}) {
    const h = editLocks.get(prj);
    if (leases.has(prj) && !(read && win && h?.win === win)) throw leasedError(prj);
    if (!h) return;
    if (win && h.win === win) { h.seen = now(); return; }
    throw locked(h, prj);
  }
  const isHolderOrFree = (prj, win) => { const h = editLocks.get(prj); return !leases.has(prj) && (!h || (!!win && h.win === win)); };
  const editHolder = (prj) => { const h = editLocks.get(prj); return h ? { win: h.win, page: h.page, since: h.since, seen: h.seen } : null; };

  return { isOpen, markOpen, markUnlockedOpen, noteClosed, closedFor, closedError, acquireEdit, heartbeatEdit, joinEdit, noteWindow: handover.noteWindow, connectHandover: handover.connect, releaseEdit, dropEdit, guardEdit, isHolderOrFree, editHolder, leaseOf, leaseStart, leaseStop, onLeaseEnd, stateId, liveId, liveMark, bumpState };
}
