import { t } from './i18n.js';
import { DEVICE_ICON_PROPS, tunnelIconProps } from './device-icon.js';
import { tunnelHasBus, tunnelIsHost } from '../core/tunnels.js';

export const slotHasBus = tunnelHasBus;

const hostName = (slot) => (slot.busType === 'USB' ? t('USB-Schnittstelle') : slot.busType === 'Routing' ? t('Routing-Schnittstelle')
  : slot.busType === 'Internal' ? t('Interne Schnittstelle') : slot.busType === 'Tunneling' ? t('Tunnel (Geräteadresse)') : t('Busschnittstelle'));

export const slotDefaultName = (slot, index) => (tunnelIsHost(slot) ? hostName(slot) : slotHasBus(slot) ? t('Tunnel {n}', { n: index + 1 }) : t('Zusätzliche physikalische Adresse'));

export const slotName = (slot, index) => slot?.name || slotDefaultName(slot, index);

export const slotIconProps = (slot, secure = false) => (slotHasBus(slot) ? tunnelIconProps(secure) : DEVICE_ICON_PROPS);
