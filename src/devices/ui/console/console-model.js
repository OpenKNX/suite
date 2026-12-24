import { nodeTitle } from '../devices-found.js';
import { mdnsOf, netChoice, LOCKED } from './net-choice.js';
import { t } from '../../../shared/ui/i18n.js';
import { N_ } from '../../../shared/core/i18n.js';
import { portOf, usbOf } from '../devices-model.js';

export const KNX_HINT = N_('Folgt später');

export { mdnsOf };

export function consoleChoice(node, state = {}, options = {}) {
  return { ...usbChoice(node, state, options), net: netChoice(node, state) };
}

function usbChoice(node, state, { portOfUsb = () => null } = {}) {
  const knx = { enabled: false, hint: t(KNX_HINT) };
  const no = (hint) => ({ usb: { enabled: false, hint: hint ? t(hint) : null, target: null }, knx });
  if (!node || node.kind !== 'device') return no(null);
  const label = nodeTitle(node);
  const noPort = N_('Das Gerät hat keinen USB-Anschluss, den Devices öffnen kann');
  const asking = N_('Die Firmware wird gerade abgefragt');
  const p = portOf(node);
  if (p?.path || (state.localUsb !== false && !(state.webSerial && usbOf(node)))) {
    if (!p?.path) return no(noPort);
    if (p.kind === 'bootloader' || p.state === 'bootloader') return no(N_('Ein Gerät im Bootloader hat keine Konsole'));
    if (state.askLocked) return no(LOCKED);
    if (p.state === 'asking') return no(asking);
    return { usb: { enabled: true, hint: null, target: { kind: 'server', key: `usb:${p.path}`, path: p.path, label, pairedWeb: p.pairedWeb === true } }, knx };
  }
  const u = usbOf(node);
  if (!u) return no(noPort);
  if (!portOfUsb(u.id)) return no(N_('Die USB-Schnittstelle ist im Browser nicht freigegeben'));
  if (u.state === 'asking') return no(asking);
  return { usb: { enabled: true, hint: null, target: { kind: 'web', key: `web:${u.id}`, usbId: u.id, ident: { chip: u.chip ?? null, kind: u.kind ?? null }, label, pairedPaths: u.pairedPaths ?? [] } }, knx };
}

export const consoleBusy = (node, store) => {
  const p = portOf(node);
  return Boolean(p?.path) && store.consolePaths().has(p.path);
};
