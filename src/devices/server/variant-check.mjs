import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { foreignId, normalizeVariant, fileMatches, variantMatches } from '../catalog/model/variant.mjs';

export function checkVariant(info, deviceId, confirm) {
  if (!info || !normalizeVariant(deviceId) || String(confirm ?? '').split(',').includes('variant')) return;
  if (info.chosen?.deviceId) {
    if (!foreignId(info.chosen, deviceId)) return;
  } else {
    if (info.variants.length < 2 || normalizeVariant(deviceId).length < 3) return;
    if (Array.isArray(info.files) ? fileMatches(info.chosen, deviceId, info.files) : variantMatches(info.chosen, deviceId, info.variants)) return;
  }
  throw new ManagedError(409, 'variantMismatch', N_('Gewählt ist die Firmware für „{variant}“, das Gerät meldet sich als „{device}“.'), { variant: info.variant, device: deviceId });
}
