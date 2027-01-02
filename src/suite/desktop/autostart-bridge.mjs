
export const AUTOSTART_CHANNELS = Object.freeze({ get: 'suite-autostart:get', set: 'suite-autostart:set' });
const KNOWN = new Set(['unsupported', 'applications-folder']);

export function createAutostartBridge({ autostart, trusted, log = () => {} }) {
  const answer = (run) => {
    try { return { state: run() }; } catch (e) {
      if (KNOWN.has(e?.code)) return { error: e.code };
      log(`Autostart: ${e?.message ?? e}`);
      return { error: 'failed' };
    }
  };
  return {
    async get(event) { return trusted(event) ? answer(() => autostart.state()) : { error: 'forbidden' }; },
    async set(event, on) {
      if (!trusted(event)) return { error: 'forbidden' };
      if (typeof on !== 'boolean') return { error: 'invalid' };
      return answer(() => autostart.set(on));
    },
  };
}
