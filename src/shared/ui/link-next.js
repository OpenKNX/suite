import { t } from './i18n.js';

export function nextLinkTarget(list, last, accept = () => true, linked = new Set()) {
  let best = null;
  for (const g of list ?? []) {
    if (!(g.address > last) || linked.has(g.id) || !accept(g)) continue;
    if (!best || g.address < best.address) best = g;
  }
  return best;
}

export function linkSizeReason(coms) {
  const sizes = new Set((coms ?? []).map((c) => c.bits).filter((b) => Number.isFinite(b)));
  return sizes.size > 1 ? t('Die gewählten Kommunikationsobjekte haben unterschiedliche Größen.') : '';
}
