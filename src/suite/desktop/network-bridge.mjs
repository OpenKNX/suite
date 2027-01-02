
import { fromMainFrame } from '../../shared/desktop-kit/main-frame.mjs';

export const NETWORK_CHANNELS = Object.freeze({ get: 'suite-network:get', apply: 'suite-network:apply' });
const KNOWN = new Set(['bad-card', 'password-required']);

export { fromMainFrame };

export const NETWORK_WINDOWS = Object.freeze(['start', 'editor', 'devices', 'virtual']);

export function fromSuiteWindow(event, contentsOf, isOwnUrl) {
  return NETWORK_WINDOWS.some((name) => [contentsOf(name)].flat().some((contents) => fromMainFrame(event, contents, isOwnUrl)));
}

export function createNetworkBridge({ network, trusted, log = () => {} }) {
  const failed = (e, password) => {
    const message = String(e?.message ?? e);
    const secret = typeof password === 'string' && password !== '' && message.includes(password);
    log(`Netzwerkzugriff: ${e?.code ?? e?.name ?? 'Fehler'}${secret ? '' : `: ${message}`}`);
    return { error: 'failed' };
  };
  return {
    async get(event) {
      if (!trusted(event)) return { error: 'forbidden' };
      try { return network.state(); } catch (e) { return failed(e); }
    },
    async apply(event, value) {
      if (!trusted(event)) return { error: 'forbidden' };
      const { enabled, selected, password } = Object(value);
      try { return { state: await network.apply({ enabled, selected, password }) }; } catch (e) {
        if (KNOWN.has(e?.code)) return { error: e.code };
        if (e instanceof TypeError && e.code === undefined) return { error: 'bad-request' };
        return failed(e, password);
      }
    },
  };
}
