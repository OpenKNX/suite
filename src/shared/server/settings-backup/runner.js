import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataLayout } from '../../repo/data-layout.mjs';
import { releaseLock } from './lock.js';
import { spawnNode } from './spawn.js';
import { readState } from './state.js';
import { active, adoptState, dueTermin, sameDir } from './schedule.js';

export const DEFAULT_WORKER = fileURLToPath(new URL('./worker.mjs', String(import.meta.url)));
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DENIED_MS = 5 * MINUTE;

export function createSettingsBackup({
  dataDir, store, version, workerFile = DEFAULT_WORKER, spawn = spawnNode, now = Date.now, mono = () => performance.now(), log = () => {},
  tickMs = MINUTE, graceMs = 5 * MINUTE, hangMs = 30 * MINUTE, lateMs = 30 * 1000, checkMs = 10 * 1000, limits = {},
}) {
  const shared = dataLayout(dataDir).shared;
  const steps = new Map();
  const listeners = new Set();
  const live = new Set();
  const checks = new Map();
  let timer = null;
  let unsubscribe = null;
  let lastTick = null;
  let quiet = null;
  let stopped = false;
  let first = true;
  let owed = false;
  let pending = null;
  let current = null;
  let forceOwed = false;
  let lastState = {};
  let handledHere = 0;
  const crashes = new Map();
  let held = null;
  let blocked = null;
  let lastLine = null;
  let lastStatus = null;

  const settingsNow = () => { try { return store.get(); } catch { return null; } };
  const stateNow = () => { try { return (lastState = readState(shared.settingsBackupState, { delays: [5, 10] })); } catch { return null; } };
  const refusalOf = (s) => (!s ? 'unreadable' : !s.dir ? 'folder' : !s.passwordSet ? 'password' : null);

  function say(line) {
    let secret = null;
    try { secret = store.secret(); } catch { }
    const text = secret ? line.replaceAll(secret, '***') : line;
    const at = mono();
    if (lastLine?.text === text && at - lastLine.at < HOUR) return;
    lastLine = { text, at };
    log(text);
  }

  const settledElsewhere = ({ failed, termin }, state) => !failed.step
    && (state.lastOk > failed.at || state.handled > failed.at || (termin !== null && Date.parse(state.handled) >= termin));

  function failures(s, state) {
    const fits = !s || sameDir(s.dir, state.dir);
    const noted = fits ? [state.failed, ...Object.entries(state.stepFailed ?? {}).map(([step, f]) => ({ ...f, step }))] : [];
    const unnoted = [...crashes.values()].filter((c) => sameDir(c.dir, (s ?? state).dir) && !(fits && settledElsewhere(c, state))).map((c) => c.failed);
    return [...noted, ...unnoted].filter((f) => f?.at);
  }
  const youngest = (list) => list.reduce((a, b) => (b.at > a.at ? b : a));
  function status() {
    const s = settingsNow();
    const state = stateNow() ?? lastState;
    const out = { running: Boolean(current?.running) };
    if ((!s || sameDir(s.dir, state.dir)) && state.lastOk) out.lastOk = state.lastOk;
    const all = failures(s, state);
    const own = !s || active(s) ? all.filter((f) => !f.step) : [];
    if (all.length) out.failed = youngest(own.length ? own : all);
    return out;
  }
  function stepFailure(id) {
    const own = failures(settingsNow(), stateNow() ?? lastState).filter((f) => f.step === id);
    return own.length ? youngest(own) : null;
  }
  function notify() {
    if (!listeners.size) return;
    const text = JSON.stringify(status());
    if (text === lastStatus) return;
    lastStatus = text;
    for (const fn of [...listeners]) { try { fn(JSON.parse(text)); } catch { } }
  }

  function launch(job, { onMessage = () => {}, onExit = () => {}, silenceMs, extraMs = 0, lock = false }) {
    return new Promise((resolve) => {
      const token = lock ? crypto.randomUUID() : undefined;
      let worker = null;
      let watch = null;
      let done = false;
      const finish = (result) => {
        if (done) return;
        done = true;
        clearTimeout(watch);
        live.delete(finish);
        worker?.kill();
        if (lock) releaseLock(shared.settingsBackupLock, token);
        resolve(result);
      };
      const arm = (ms, then) => { clearTimeout(watch); watch = setTimeout(then, ms); watch.unref(); };
      const silent = () => finish({ ok: false, code: 'unreachable', crashed: true, message: 'worker does not respond' });
      const alive = () => arm(silenceMs, () => { if (extraMs) arm(extraMs, silent); else silent(); });
      live.add(finish);
      try { worker = spawn(workerFile); } catch (e) { onExit(); finish({ ok: false, code: 'writeFailed', crashed: true, message: e.message }); return; }
      worker.on('message', (m) => {
        if (done) return;
        if (m.type === 'end') { finish(m.result); return; }
        alive();
        onMessage(m, (answer) => {
          if (done) return;
          try { worker.post({ id: m.id, answer }); } catch (e) { worker.post({ id: m.id, answer: { code: 'writeFailed', message: e.message } }); }
        });
      });
      worker.on('error', (e) => { onExit(); finish({ ok: false, code: 'writeFailed', crashed: true, message: String(e?.message ?? e) }); });
      worker.on('exit', (exit) => { onExit(); finish({ ok: false, code: 'writeFailed', crashed: true, message: `worker ended unexpectedly (exit code ${exit})` }); });
      alive();
      worker.post({ job: { ...job, dataDir, ...(lock && { token, limits }) } });
    });
  }

  function request({ force = false, withSteps = false }) {
    if (stopped) return Promise.resolve({ ok: false, code: 'stopped' });
    if (force && current?.force) return current.promise;
    pending ??= { force: false, steps: false, running: false, ...Promise.withResolvers() };
    pending.force ||= force;
    pending.steps ||= force || withSteps;
    const { promise } = pending;
    if (!current) void drain();
    return promise;
  }
  async function drain() {
    while (pending) {
      current = pending;
      pending = null;
      let result;
      try { result = stopped ? { ok: false, code: 'stopped' } : await execute(current); } catch (e) {
        say(`Restore point failed: ${e.message}`);
        result = { ok: false, code: 'writeFailed' };
      }
      const { resolve } = current;
      current = null;
      notify();
      resolve(result);
    }
  }

  const sinceOf = ({ dir, plan, since }) => ({ dir, plan, since });

  function dueNow(state, s, at) {
    const termin = dueTermin(state, s, at);
    if (handledHere > at + HOUR) handledHere = 0;
    if (termin === null || termin <= handledHere) return null;
    return quiet?.missed(termin) && mono() < quiet.until ? null : termin;
  }

  function noticeGap() {
    if (!timer) return;
    const at = now();
    if (lastTick !== null && at - lastTick > 2 * MINUTE + 2 * tickMs) quiet = { missed: (termin) => termin <= at, until: mono() + graceMs, steps: true };
    lastTick = at;
  }

  const remember = (dir, step, at, code, termin) => { crashes.set(step ?? '', { dir, termin, failed: { at: new Date(at).toISOString(), code, ...(step && { step }) } }); };

  function denied(req, { settings, termin, stepIds, file }) {
    if (!blocked || (termin !== null && blocked.termin !== termin)) blocked = { since: mono(), termin };
    if (mono() - blocked.since < DENIED_MS) {
      if (req.steps) owed = true;
      if (req.force) forceOwed = true;
      return { ok: false, code: 'busy' };
    }
    if (termin !== null) handledHere = termin;
    if (req.force) forceOwed = false;
    const step = termin === null && !req.force ? stepIds[0] : undefined;
    remember(settings.dir, step, now(), 'writeFailed', termin);
    say(`Restore point failed (writeFailed): no access to ${file}`);
    return { ok: false, code: 'writeFailed' };
  }

  async function execute(req) {
    noticeGap();
    const settings = settingsNow();
    if (!settings) {
      if (req.steps) owed = true;
      return { ok: false, code: 'unreadable' };
    }
    const refused = req.force ? refusalOf(settings) : null;
    if (refused) return { ok: false, code: refused };
    const readable = stateNow();
    const state = readable ?? lastState;
    const at = now();
    let adopted = adoptState(state, settings, at);
    const kept = adopted !== state && held !== null && adoptState(held, settings, at) === held;
    if (kept) adopted = held;
    const termin = req.force ? null : dueNow(adopted, settings, at);
    const zip = req.force || termin !== null;
    const later = req.steps && !req.force && quiet?.steps && mono() < quiet.until;
    if (later) owed = true;
    const stepIds = req.steps && !later && settings.dir ? [...steps.keys()] : [];
    if (!zip && !stepIds.length && (adopted === state || kept)) return { ok: true, paths: [] };
    if (!readable) {
      held = adopted;
      return zip || stepIds.length ? denied(req, { settings, termin, stepIds, file: path.basename(shared.settingsBackupState) }) : { ok: false, code: 'busy' };
    }
    req.running = zip || stepIds.length > 0;
    notify();

    let phase = zip ? null : stepIds[0] ?? null;
    const answers = {
      settings() {
        try { const s = stopped ? null : store.get(); return s && { settings: s, password: store.secret() }; } catch { return null; }
      },
      async plan({ step, settings: fresh, copied }) {
        try { return { orders: (await steps.get(step).plan({ settings: fresh, copied, force: req.force })) ?? [] }; } catch (e) {
          return { code: typeof e?.code === 'string' ? e.code : 'writeFailed', message: String(e?.message ?? e) };
        }
      },
    };
    const result = await launch({ kind: 'run', at, force: req.force, zip, steps: stepIds, first, settings, held: sinceOf(adopted), version }, {
      lock: true, silenceMs: hangMs, extraMs: lateMs,
      async onMessage(m, reply) {
        if (m.ask) reply(await answers[m.ask](m));
        else if (m.type === 'phase') phase = m.step;
        else if (m.type === 'state') notify();
        else if (m.type === 'saved') say(`Restore point saved: ${m.path}`);
        else if (m.type === 'failed') say(`Restore point failed (${m.step ? `${m.step}, ` : ''}${m.code}): ${m.message}`);
      },
    });
    if (stopped) return { ok: false, code: 'stopped' };
    if (result.denied) {
      if (adopted !== state) held = adopted;
      return zip || stepIds.length ? denied(req, { settings, termin, stepIds, file: result.denied }) : { ok: false, code: 'busy' };
    }
    blocked = null;
    if (result.code === 'busy' || result.code === 'stopped') {
      if (req.steps) owed = true;
      if (req.force && result.code === 'busy') forceOwed = true;
      return result;
    }
    if (termin !== null) handledHere = termin;
    if (req.force) forceOwed = false;
    if (!result.crashed) {
      first = false;
      held = null;
      if (zip) crashes.delete('');
      for (const id of stepIds) crashes.delete(id);
      stateNow();
      return result;
    }

    held = adopted;

    if (result.message) say(`Restore point failed (${result.code}): ${result.message}`);
    if (!zip && !stepIds.length) return { ok: false, code: result.code };
    const noted = await launch({ kind: 'note', held: sinceOf(adopted), at, settings, termin, force: req.force, step: phase, code: result.code }, { lock: true, silenceMs: checkMs });
    if (zip && phase) crashes.delete('');
    if (noted.ok) { held = null; crashes.delete(phase ?? ''); } else remember(settings.dir, phase, at, result.code, termin);
    return { ok: false, code: result.code };
  }

  function tick() {
    if (stopped) return;
    noticeGap();
    if (current) { notify(); return; }
    const withSteps = owed && mono() >= quiet.until;
    if (withSteps) owed = false;
    const force = forceOwed;
    forceOwed = false;
    void request({ force, withSteps });
  }

  return {
    run: ({ force = false } = {}) => request({ force }),
    poke: () => request({ withSteps: true }),
    refusal: () => refusalOf(settingsNow()),
    status,
    stepFailure,
    onStatus(fn) {
      if (!listeners.size) lastStatus = JSON.stringify(status());
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    addStep({ id, plan }) { steps.set(id, { plan }); },
    checkTarget(dir) {
      if (!checks.has(dir)) {
        let over = false;
        const onExit = () => { over = true; checks.delete(dir); };
        const check = launch({ kind: 'check', dir }, { silenceMs: checkMs, onExit }).then((r) => (r.crashed ? { ok: false, code: 'unreachable' } : r));
        if (over) return check;
        checks.set(dir, check);
      }
      return checks.get(dir);
    },
    start() {
      if (timer) return;
      stopped = false;
      const startedAt = now();
      lastTick = null;
      quiet = { missed: (termin) => termin < startedAt, until: mono() + graceMs };
      owed = true;
      first = true;
      timer = setInterval(tick, tickMs);
      timer.unref();
      unsubscribe = store.onChange?.(() => { void request({}); });
      tick();
    },
    stop() {
      stopped = true;
      clearInterval(timer);
      timer = null;
      unsubscribe?.();
      unsubscribe = null;
      forceOwed = false;
      for (const finish of [...live]) finish({ ok: false, code: 'stopped' });
    },
  };
}
