import { nodeTitle } from '../devices-found.js';
import { t } from '../../../shared/ui/i18n.js';
import { N_ } from '../../../shared/core/i18n.js';

export const mdnsOf = (node) => node?.found?.mdns ?? node?.live?.mdns ?? null;

const NET_HINT = {
  checking: N_('Wird geprüft …'),
  no: N_('Die Firmware hat keine Webkonsole'),
  refused: N_('Der Webserver des Geräts antwortet nicht'),
  unreachable: N_('Gerät über das Netzwerk nicht erreichbar'),
};
export const LOCKED = N_('Ohne Passwort im Netzbetrieb nicht erlaubt (OPENKNX_PASSWORD setzen)');

export function netChoice(node, state = {}) {
  const off = (hint) => ({ enabled: false, hint: hint ? t(hint) : null, target: null });
  if (!node || node.kind !== 'device') return off(null);
  const device = mdnsOf(node);
  if (!device) return off(N_('Gerät nicht im Netzwerk gefunden'));
  if (state.askLocked) return off(LOCKED);
  const found = state.consoleNet?.get(device.id)?.state;
  if (found !== 'yes') return off(NET_HINT[found] ?? NET_HINT.checking);
  return { enabled: true, hint: null, target: { kind: 'net', key: `net:${device.id}`, device: device.id, label: nodeTitle(node) } };
}

export const netConsoleOpen = (node, state = {}) => {
  const id = mdnsOf(node)?.id;
  return Boolean(id) && [...(state.consoles?.values() ?? [])].some((c) => c.kind === 'net' && c.device === id);
};
