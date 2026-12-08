import { t, tn } from './i18n.js';
import { dptById } from '../core/group-addresses.js';

export function linkSizeReason(coms) {
  const sizes = new Set((coms ?? []).map((c) => c.bits).filter((b) => Number.isFinite(b)));
  return sizes.size > 1 ? t('Die gewählten Kommunikationsobjekte haben unterschiedliche Größen.') : '';
}

export function bitsText(bits) {
  if (!Number.isFinite(bits) || bits <= 0) return '';
  return bits < 8 ? tn(bits, '1 Bit', '{n} Bit') : tn(Math.ceil(bits / 8), '1 Byte', '{n} Byte');
}

export function dptNumbers(dpts, dpt) {
  if (typeof dpt !== 'string' || !dpt.trim()) return '';
  return dpt.trim().split(/\s+/).map((id) => {
    const n = dptById(dpts, id)?.number;
    return n == null ? id : /^DPT-\d+$/.test(id) ? `${n}.*` : n;
  }).join(', ');
}
