import { defaultSpawn } from './calc-vm.js';
import { ONLINE_HOST_SOURCE, MAX_MESSAGE } from './online-child.js';
import { HANDLER_MEMORY_MB } from './handler-vm.js';

export const COMPUTE_MS = 60000;
const START_MS = 10000;
const GUARD_MS = 5000;

const limited = (limit, message) => Object.assign(new Error(message), { limit });
const NOT_STARTED = 'The process for scripts of the application could not be started.';
const CRASHED = 'The script was stopped: it used too much memory or crashed.';
const STOPPED = 'The script was stopped.';

const parse = (text) => { try { const m = JSON.parse(text); return m && typeof m === 'object' && !Array.isArray(m) ? m : null; } catch { return null; } };

export function createOnlineVm({ startChild, memoryMb = HANDLER_MEMORY_MB, loadMs = 3000, computeMs = COMPUTE_MS, maxMessage = MAX_MESSAGE } = {}) {
  const starter = startChild === undefined ? defaultSpawn(memoryMb, { threads: true }) : startChild;
  const tooLong = () => limited('time', `The script was stopped: it ran longer than ${computeMs / 1000} s without a device command.`);

  function start({ script, request, onMessage, onCall }) {
    let child = null, guard = null, settle, over = false, loaded = 0;
    const done = new Promise((resolve) => { settle = resolve; });
    const finish = (outcome) => {
      if (over) return;
      over = true;
      clearTimeout(guard);
      try { child?.kill('SIGKILL'); } catch { }
      settle(outcome);
    };
    const kill = (error = limited('stopped', STOPPED)) => finish({ error });
    const watch = (ms, error) => { clearTimeout(guard); guard = setTimeout(() => kill(error()), ms); };
    const send = (msg) => { try { child.send(msg); } catch { kill(limited('memory', CRASHED)); } };
    const message = (text) => {
      const m = parse(text);
      if (!m) return;
      if (m.type === 'ready') {
        loaded++;
        if (m.error || m.code) finish({ result: m });
        return;
      }
      if (m.type === 'result') finish({ result: m }); else onMessage(m);
    };
    async function call(text) {
      clearTimeout(guard);
      const m = parse(text.slice(text.indexOf('\n') + 1));
      let r;
      try { r = m && typeof m.op === 'string' && Array.isArray(m.args) ? await onCall(m.op, m.args) : { status: 400, body: {} }; } catch { r = { status: 500, body: {} }; }
      if (over) return;
      watch(computeMs + GUARD_MS, tooLong);
      send({ answer: `${r.status}${JSON.stringify(r.body)}` });
    }
    const began = () => {
      if (over) return;
      watch(loadMs + computeMs + GUARD_MS, tooLong);
      send({ start: { script, request: JSON.stringify(request), config: JSON.stringify({ endpoint: 'http://localhost/', token: '-', lang: 'en' }), loadMs, computeMs, memoryMb, maxMessage } });
    };
    try {
      if (!starter) throw new Error(NOT_STARTED);
      child = starter({ memoryMb, online: true });
      watch(START_MS, () => limited('start', NOT_STARTED));
      let ready = false;
      child.on('message', (m) => {
        if (over || !m || typeof m !== 'object') return;
        if (m.ready && !ready) { ready = true; began(); return; }
        if (typeof m.msg === 'string') message(m.msg);
        else if (typeof m.call === 'string') void call(m.call);
        else if (m.end) kill(m.end === 'time' ? (loaded < 2 ? limited('time', `The script was stopped: loading it took longer than ${loadMs / 1000} s.`) : tooLong()) : limited('memory', CRASHED));
      });
      child.on('exit', () => kill(ready ? limited('memory', CRASHED) : limited('start', NOT_STARTED)));
      child.on('error', () => kill(limited('start', NOT_STARTED)));
      send({ src: ONLINE_HOST_SOURCE });
    } catch { kill(limited('start', NOT_STARTED)); }
    return { done, kill };
  }
  return { start };
}
