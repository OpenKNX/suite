import { ApiError } from '../platform/api-client.js';

const BEAT_MS = 20000;

const isEditLocked = (e) => e instanceof ApiError ? e.status === 409 && e.data?.code === 'editLocked' : e?.status === 409 && e?.data?.code === 'editLocked';

const isProjectClosed = (e) => e?.status === 409 && e?.data?.code === 'projectClosed';

export function createEditSession({ api, choose, onClosed = null, openDevice = null, onSaveRequest = null, onResync = null, onVacant = null, intervalMs = BEAT_MS, doc = globalThis.document, win = globalThis, setTimer = (f, ms) => setInterval(f, ms), clearTimer = (h) => clearInterval(h) }) {
  const es = api?.projects?.editSession;
  const state = new Map();
  const opening = new Map();
  const voided = new Map();
  const dropping = new Map();
  const choosers = new Map();
  const assist = new Map();
  const assistSeq = new Map();
  const taking = new Set();
  const subs = new Set();
  let timer = null;
  let ownKey = null;

  const fire = (prj, mode, ...rest) => { for (const f of [...subs]) { try { f(prj, mode, ...rest); } catch { } } };
  const holders = () => [...state].filter(([, s]) => s.mode === 'holder').map(([id]) => id);
  const syncTimer = () => {
    if (holders().length && !timer) timer = setTimer(() => { beat(); }, intervalMs);
    else if (!holders().length && timer) { clearTimer(timer); timer = null; }
  };
  const set = (prj, mode, boot) => {
    const was = state.get(prj)?.mode;
    state.set(prj, { mode, boot: boot ?? state.get(prj)?.boot ?? null });
    syncTimer();
    if (mode === 'readonly' && was !== 'readonly') join(prj);
  };

  const joining = new Map();
  async function join(prj) {
    if (!es?.reader) return;
    if (joining.has(prj)) { joining.get(prj).again = true; return; }
    const run = { again: false };
    joining.set(prj, run);
    try {
      let r;
      do {
        run.again = false;
        await api.identity?.ready;
        if (state.get(prj)?.mode !== 'readonly') return;
        r = await es.reader(prj);
        if (r?.key) ownKey = r.key;
      } while (!r?.holder && run.again);
      if (!r?.holder) return;
      if (state.get(prj)?.mode === 'readonly') { try { await onVacant?.(prj); } catch { } }
      if (!state.has(prj)) { await dropLate(prj); return; }
      if (state.get(prj).mode !== 'readonly') return;
      set(prj, 'holder', r.boot);
      dropAssist(prj);
      fire(prj, 'holder', 'vacant');
      await beatOne(prj);
    } catch { } finally {
      joining.delete(prj);
    }
  }

  function lose(prj, reason) {
    const s = state.get(prj);
    if (!s || s.mode !== 'holder') return;
    set(prj, 'readonly');
    fire(prj, 'readonly', reason);
  }

  const seqOf = (prj) => assistSeq.get(prj) ?? 0;
  const bumpAssist = (prj) => assistSeq.set(prj, seqOf(prj) + 1);
  const dropAssist = (prj) => { bumpAssist(prj); return assist.delete(prj); };
  function setAssistant(prj, info) {
    const next = { tokenName: info?.tokenName ?? null };
    const old = assist.get(prj);
    assist.set(prj, next);
    bumpAssist(prj);
    if (!old || old.tokenName !== next.tokenName) fire(prj, state.get(prj)?.mode, 'leaseStarted');
  }
  function endAssistant(prj, { why = null, changed } = {}) {
    if (dropAssist(prj)) fire(prj, state.get(prj)?.mode, 'leaseEnded', { why, changed });
  }
  function noteReply(prj, r, seq) {
    if (r?.assistant) setAssistant(prj, r.assistant);
    else if (seq === seqOf(prj)) endAssistant(prj);
  }

  const voidOpen = (prj) => { voided.set(prj, (voided.get(prj) ?? 0) + 1); opening.delete(prj); choosers.delete(prj); };
  async function dropLate(prj) {
    if (opening.has(prj) || state.get(prj)?.mode === 'holder') return;
    const run = Promise.resolve(es.release(prj, { keepalive: false, close: false })).catch(() => { });
    dropping.set(prj, run);
    await run;
    if (dropping.get(prj) === run) dropping.delete(prj);
  }

  async function acquire(prj, { cancelIsReadonly = false, live = null } = {}) {
    const valid = () => !live || live();
    if (!es) return 'holder';
    await api.identity?.ready;
    if (dropping.has(prj)) await dropping.get(prj);
    let takeover = false;
    for (;;) {
      if (!valid()) return 'cancel';
      const seq = seqOf(prj);
      try {
        const r = await es.acquire(prj, { takeover });
        if (r?.key) ownKey = r.key;
        if (!valid()) { await dropLate(prj); return 'cancel'; }
        set(prj, 'holder', r?.boot);
        noteReply(prj, r, seq);
        return 'holder';
      } catch (e) {
        if (!valid()) return 'cancel';
        if (!isEditLocked(e)) throw e;
        if (live) choosers.set(prj, live);
        let pick;
        try { pick = await choose({ prj, since: e.data.since, lastSeen: e.data.lastSeen, idleMs: e.data.idleMs, orphaned: !!e.data.orphaned }); } finally { if (live && choosers.get(prj) === live) choosers.delete(prj); }
        if (!valid()) return 'cancel';
        if (pick === 'takeover') { takeover = true; continue; }
        if (pick === 'readonly' || cancelIsReadonly) {
          set(prj, 'readonly');
          if (e.data.assistant && seqOf(prj) === seq) setAssistant(prj, e.data.assistant);
          return 'readonly';
        }
        return 'cancel';
      }
    }
  }

  function open(prj) {
    if (state.has(prj)) return Promise.resolve(state.get(prj).mode);
    if (opening.has(prj)) return opening.get(prj);
    const seq = voided.get(prj) ?? 0;
    const run = acquire(prj, { live: () => (voided.get(prj) ?? 0) === seq }).finally(() => { if (opening.get(prj) === run) opening.delete(prj); });
    opening.set(prj, run);
    return run;
  }

  async function beatOne(prj) {
    try {
      let device = null;
      try { device = openDevice?.(prj) ?? null; } catch { }
      const seq = seqOf(prj);
      const r = await (device ? es.heartbeat(prj, { device }) : es.heartbeat(prj));
      if (r?.key) ownKey = r.key;
      const s = state.get(prj);
      if (!s || s.mode !== 'holder') return;
      if (r?.boot != null && s.boot != null && r.boot !== s.boot) {
        state.delete(prj);
        let got;
        try { got = await acquire(prj, { cancelIsReadonly: true }); } catch (e) {
          if (e?.status === 423) { set(prj, 'holder', null); return; }
          throw e;
        }
        if (got === 'readonly') fire(prj, 'readonly', 'bootChanged');
        return;
      }
      if (r?.boot != null && s.boot == null) s.boot = r.boot;
      noteReply(prj, r, seq);
    } catch (e) {
      if (e?.data?.assistant) { if (state.has(prj)) setAssistant(prj, e.data.assistant); return; }
      if (isProjectClosed(e)) { state.delete(prj); dropAssist(prj); syncTimer(); onClosed?.(prj); return; }
      if (isEditLocked(e)) lose(prj, 'takenOver');
    }
  }

  async function takeOver(prj) {
    if (!es) return false;
    await api.identity?.ready;
    taking.add(prj);
    try {
      const r = await es.acquire(prj, { takeover: true });
      if (r?.key) ownKey = r.key;
      set(prj, 'holder', r?.boot);
      dropAssist(prj);
      fire(prj, 'holder', 'takenOver');
      return true;
    } catch (e) {
      if (isEditLocked(e)) return false;
      throw e;
    } finally {
      taking.delete(prj);
    }
  }
  function beat() {
    return Promise.all(holders().map(beatOne));
  }

  async function checkAssistant(prj) {
    if (!es?.status) return;
    const seq = seqOf(prj);
    let r;
    try { r = await es.status(prj); } catch { return; }
    if (state.has(prj)) noteReply(prj, r, seq);
  }
  function resync() {
    return Promise.all([...state].map(async ([prj, s]) => {
      if (s.mode !== 'holder') { await Promise.all([checkAssistant(prj), join(prj)]); return; }
      await beatOne(prj);
      if (!assist.has(prj) && state.get(prj)?.mode === 'holder') { try { await onResync?.(prj); } catch { } }
    }));
  }

  async function handleLease(data = {}) {
    const { prj } = data;
    if (!es || typeof prj !== 'string') return;
    const holder = state.get(prj)?.mode === 'holder';
    const mine = typeof data.from === 'string' && (!ownKey || data.from === ownKey);
    if (data.state === 'requested') {
      if (!holder || !mine || !data.request) return;
      try { await onSaveRequest?.(prj); } catch { }
      try { await es.ready?.(prj, data.request); } catch { }
    } else if (data.state === 'started') {
      if (state.has(prj) || opening.has(prj)) setAssistant(prj, data);
    } else if (data.state === 'ended') {
      if (data.why === 'closed' || taking.has(prj)) { dropAssist(prj); return; }
      if (data.why === 'takenOver' && holder && mine) lose(prj, 'takenOver');
      if (!assist.has(prj) && data.changed && holder && mine && data.why !== 'takenOver' && data.why !== 'recalled') { bumpAssist(prj); fire(prj, 'holder', 'leaseEnded', { why: data.why ?? null, changed: true }); return; }
      endAssistant(prj, { why: data.why ?? null, changed: data.changed });
    }
  }

  function release(prj, { keepalive = false, close = false } = {}) {
    const s = state.get(prj);
    state.delete(prj);
    dropAssist(prj);
    voidOpen(prj);
    syncTimer();
    if (!es || s?.mode !== 'holder') return Promise.resolve();
    return Promise.resolve(es.release(prj, { keepalive, close })).catch(() => { });
  }

  function leave(prj) {
    const holder = state.get(prj)?.mode === 'holder';
    const run = release(prj, { keepalive: true });
    if (!es || holder) return run;
    return Promise.resolve(es.release(prj, { keepalive: true, close: false })).catch(() => { });
  }

  const offIdentity = api?.identity?.onChange?.(async () => {
    ownKey = null;
    for (const [prj, s] of state) if (s.mode === 'readonly') join(prj);
    for (const prj of holders()) {
      state.delete(prj);
      let got;
      try { got = await acquire(prj, { cancelIsReadonly: true }); } catch (e) {
        if (e?.status === 423) set(prj, 'holder', null);
        continue;
      }
      if (got === 'readonly') fire(prj, 'readonly', 'chosen');
    }
  });

  const onVisible = () => { if (!doc || doc.visibilityState !== 'hidden') beat(); };
  doc?.addEventListener?.('visibilitychange', onVisible);
  doc?.addEventListener?.('resume', onVisible);
  win?.addEventListener?.('online', onVisible);

  return {
    open,
    readOnly: (prj) => state.get(prj)?.mode === 'readonly' || (state.has(prj) && assist.has(prj)),
    assistant: (prj) => assist.get(prj) ?? null,
    noteAssistant: (prj, info) => { if (state.has(prj)) setAssistant(prj, info); },
    handleLease,
    resync,
    isHolder: (prj) => state.get(prj)?.mode === 'holder',
    known: (prj) => state.has(prj),
    choosing: (prj) => choosers.has(prj),
    holderIds: holders,
    announce: (prj) => (state.get(prj)?.mode === 'readonly' ? join(prj) : Promise.resolve()),
    release,
    leave,
    openIds: () => [...state.keys()],
    forget(prj) { state.delete(prj); dropAssist(prj); voidOpen(prj); syncTimer(); },
    lost: (prj, reason = 'takenOver') => lose(prj, reason),
    beat,
    handleEvent({ type, data } = {}) {
      if (type !== 'editLock' || typeof data?.prj !== 'string') return Promise.resolve();
      if (data.reason === 'vacant') return state.get(data.prj)?.mode === 'readonly' && (!ownKey || data.to === ownKey) ? join(data.prj) : Promise.resolve();
      if (typeof data.from === 'string' && ownKey && data.from !== ownKey) return Promise.resolve();
      return state.get(data.prj)?.mode === 'holder' ? beatOne(data.prj) : Promise.resolve();
    },
    takeOver,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    destroy() {
      if (timer) clearTimer(timer);
      timer = null;
      try { offIdentity?.(); } catch { }
      doc?.removeEventListener?.('visibilitychange', onVisible);
      doc?.removeEventListener?.('resume', onVisible);
      win?.removeEventListener?.('online', onVisible);
    },
  };
}
