import { launchArgs, isQuitRequest } from './launch.mjs';

export const PORT_WAIT_MS = 60_000;
export const PORT_RETRY_MS = 2_000;

export function createPortWait({ waitMs = PORT_WAIT_MS, everyMs = PORT_RETRY_MS, timers = globalThis, log = () => {} } = {}) {
  let hurried = false;
  let cancelled = false;
  let wake = () => {};
  const pause = () => new Promise((resolve) => {
    const timer = timers.setTimeout(resolve, everyMs);
    wake = () => { timers.clearTimeout(timer); resolve(); };
  });
  return {
    async run({ patient, start }) {
      for (let left = patient ? Math.ceil(waitMs / everyMs) : 0; !cancelled; left--) {
        const last = hurried || left <= 0;
        try { return await start({ fallbackPort: last }); } catch (e) {
          if (last || e?.code !== 'EADDRINUSE') throw e;
          if (left * everyMs >= waitMs) log(`Fester Port belegt: neuer Versuch alle ${everyMs / 1000} s, höchstens ${waitMs / 1000} s`);
        }
        if (!hurried && !cancelled) await pause();
      }
      return null;
    },
    secondStart(args) {
      if (isQuitRequest(args)) cancelled = true;
      else if (!launchArgs(args).background) hurried = true;
      else return;
      wake();
    },
    interrupted: () => hurried,
  };
}
