import { N_ } from './i18n.js';
import { dptParse, dptSizeBits } from './dpt-spec.js';

export const LINK_TEXTS = {
  objectSize: N_('Die Gruppenadresse „{ga}“ konnte nicht mit dem Kommunikationsobjekt „{com}“ verbunden werden. Objektgröße ist unterschiedlich.'),
  divergentSizes: N_('Eine oder mehrere Gruppenadressen haben vom Kommunikationsobjekt abweichende Objektgrößen. Klicken Sie auf OK, um den Datentyp des Kommunikationsobjekts für die Gruppenadressen zu übernehmen. Andernfalls klicken Sie auf Abbrechen.'),
};

export const firstDpt = (dpt) => (typeof dpt === 'string' && dpt.trim() ? dpt.trim().split(/\s+/)[0] : null);

export function gaBitsOf(dpt, bitsById = new Map()) {
  if (!dpt) return null;
  const main = dptParse(dpt)?.[0];
  return bitsById.get(dpt) ?? (main === undefined ? null : bitsById.get(`DPT-${main}`)) ?? dptSizeBits(dpt) ?? null;
}

const known = (b) => Number.isFinite(b) && b > 0;

export function checkLink({ coms = [], ga = {}, gaBits = null, others = [] } = {}) {
  const linked = others.map((o) => o.bits).find(known) ?? null;
  const bits = linked ?? coms.map((c) => c.bits).find(known) ?? null;
  if (known(bits)) {
    const odd = coms.find((c) => known(c.bits) && c.bits !== bits);
    if (odd) return { error: { code: 'objectSize', text: LINK_TEXTS.objectSize, params: { ga: ga.text ?? '', com: odd.label ?? '' } } };
  }
  const dpt = coms.map((c) => firstDpt(c.dpt)).find(Boolean) ?? null;
  if (ga.dpt) {
    if (linked === null && known(bits) && known(gaBits) && gaBits !== bits) return { confirm: true, dpt };
    return {};
  }
  return dpt ? { dpt } : {};
}

export function combineChecks(checks) {
  const err = checks.find((c) => c.result.error);
  if (err) return { error: err.result.error };
  const dpts = {};
  for (const c of checks) if (c.result.confirm || 'dpt' in c.result) dpts[c.id] = c.result.dpt ?? null;
  const ask = checks.filter((c) => c.result.confirm).map((c) => c.id);
  return ask.length ? { confirm: { text: LINK_TEXTS.divergentSizes, ids: ask }, dpts } : { dpts };
}

export const comLabel = ({ number, text, fn }) => `${number}: ${[text, fn].filter(Boolean).join(' - ')}`;
export const gaLabel = (address, name) => `${address} ${name ?? ''}`.trim();
