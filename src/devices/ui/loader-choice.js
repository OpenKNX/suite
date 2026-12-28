import { mdnsOf, netChoice, netConsoleOpen, LOCKED } from './console/net-choice.js';
import { loaderLacksFirmware } from '../core/loader-firmware.mjs';
import { t } from '../../shared/ui/i18n.js';

export function loaderEntry(node, state = {}, { updating = false } = {}) {
  const device = node?.kind === 'device' ? mdnsOf(node) : null;
  if (!device || (!device.loader && !device.otaLoader)) return null;
  const stop = Boolean(device.loader);
  const knx = device.address ? state.files?.get(device.address) : null;
  const reason = () => {
    if (state.askLocked) return t(LOCKED);
    if (updating || (knx?.op === 'fwupdate' && knx.running === true)) return t('Auf dieses Gerät wird gerade Firmware aufgespielt');
    if (netConsoleOpen(node, state)) return t('Die Konsole dieses Geräts ist geöffnet – erst schließen');
    if (stop) return loaderLacksFirmware(device) ? t('Im Loader ist keine Firmware hinterlegt') : null;
    return netChoice(node, state).hint;
  };
  const hint = reason();
  return {
    action: stop ? 'loader-stop' : 'loader-start', icon: stop ? 'logout-variant' : 'login-variant', label: stop ? t('Beende Loader') : t('Starte Loader'),
    disabled: Boolean(hint), title: hint ?? undefined,
  };
}
