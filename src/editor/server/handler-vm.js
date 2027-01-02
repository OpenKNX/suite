import { CHILD_SOURCE, defaultSpawn } from './calc-vm.js';
import { MAX_REPLY } from './handler-child.js';
import { replyError } from '../../shared/core/calc/script-write.js';

export const HANDLER_MEMORY_MB = 256;
const START_MS = 10000;
const GUARD_MS = 5000;

const limited = (limit, message) => Object.assign(new Error(message), { limit });
const NOT_STARTED = 'The process for scripts of the application could not be started.';
const CRASHED = 'The script was stopped: it used too much memory or crashed.';

export function createHandlerVm({ startChild, timeout = 3000, memoryMb = HANDLER_MEMORY_MB, maxReply = MAX_REPLY } = {}) {
  const starter = startChild === undefined ? defaultSpawn(memoryMb) : startChild;
  const tooLong = () => limited('time', `The script was stopped: it ran longer than ${timeout / 1000} s.`);

  function open(script) {
    let child = null, ready = null, waiting = null, seq = 0, sent = false;
    const settle = (value) => { const w = waiting; waiting = null; if (w) { clearTimeout(w.timer); w.resolve(value); } };
    const close = () => {
      const c = child;
      child = null;
      try { c?.kill('SIGKILL'); } catch { }
      settle({ lost: true, error: limited('memory', CRASHED) });
    };
    const start = () => {
      const c = child = starter({ memoryMb });
      c.unref?.();
      c.channel?.unref?.();
      ready = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), START_MS);
        const done = (ok) => { clearTimeout(timer); resolve(ok); };
        c.on('message', (m) => { if (m?.ready) done(true); else if (waiting && m?.id === waiting.id) settle(m); });
        c.on('exit', () => { done(false); if (child === c) close(); });
        c.on('error', () => done(false));
      });
      c.send({ src: CHILD_SOURCE });
    };
    const ask = (msg) => new Promise((resolve) => {
      const id = ++seq;
      const timer = setTimeout(() => { settle({ lost: true, error: tooLong() }); close(); }, 2 * timeout + GUARD_MS);
      waiting = { id, resolve, timer };
      child.send({ ...msg, id, timeout });
    });
    const read = (text, type) => {
      try { const m = JSON.parse(text); return m && typeof m === 'object' && m.type === type ? m : null; } catch { return null; }
    };

    async function launch(request, fixed, fx) {
      if (!starter) return { lost: true, error: limited('start', NOT_STARTED) };
      if (!child) {
        if (sent) return { lost: true, error: limited('memory', CRASHED) };
        try { start(); } catch { close(); return { lost: true, error: limited('start', NOT_STARTED) }; }
      }
      if (!(await ready) || !child) { close(); return { lost: true, error: limited('start', NOT_STARTED) }; }
      if (!sent) { sent = true; child.send({ handler: { script, request: JSON.stringify(request), fixed: JSON.stringify(fixed) } }); }
      const answer = await ask({ fx: JSON.stringify(fx), maxReply });
      if (answer.lost) return answer;
      if (answer.tooLong) return { lost: true, error: limited('memory', CRASHED) };
      if (typeof answer.init !== 'string' || typeof answer.event !== 'string') return { lost: true, error: tooLong() };
      const loaded = read(answer.init, 'ready');
      const failed = loaded && replyError(loaded);
      if (!loaded || failed) return { lost: true, error: failed || limited('memory', CRASHED) };
      const m = read(answer.event, 'result');
      if (!m) return { lost: true, error: limited('memory', CRASHED) };
      return { output: m.output, error: replyError(m) };
    }
    return { launch, close };
  }
  return { open };
}
