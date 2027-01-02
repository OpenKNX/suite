import { collatorFor } from '../../../shared/ui/collator.js';
import { t, N_ } from '../../../shared/ui/i18n.js';
import { buildCatalog } from '../../../shared/core/openknx-catalog-model.js';
import { pickVariant, variantOf, variantLabel, shownNames, withoutSamd } from '../../catalog/model/variant.mjs';
import { archChip, chipName, chipsFit, kindRank, unsupported, usableFiles, variantChip, variantKinds } from '../../catalog/model/flash-choice.mjs';
export { archChip, chipName, deviceChipOf, firmwareChipOf } from '../../catalog/model/flash-choice.mjs';
export { defaultApp, zipAssets } from '../../core/firmware-releases.mjs';

export function catalogOf(state) {
  if (!state || (!state.applications && !state.releases)) return null;
  return buildCatalog({ applications: state.applications, devices: state.devices, releases: withoutSamd(state.releases) });
}

const NUMERIC = collatorFor(undefined, { numeric: true });

export function fileChoices(files = [], way = null, deviceId = null, deviceChip = null) {
  const rank = kindRank(way, deviceChip);
  const shown = usableFiles(files, way, deviceChip);
  const count = new Map();
  for (const f of shown) count.set(f.base, (count.get(f.base) ?? 0) + 1);
  const list = shown.map((f) => ({ name: f.name, label: count.get(f.base) > 1 ? `${f.base} (${variantOf(f)})` : f.base, kind: f.kind, size: f.size, fits: true, variant: variantOf(f) }))
    .sort((a, b) => NUMERIC.compare(a.label, b.label));
  const variant = pickVariant(files.filter((f) => variantKinds(way, deviceChip).includes(f.kind)), deviceId);
  const pool = list.filter((f) => f.fits && (variant.variant === null ? variant.state === 'single' : f.variant === variant.variant));
  const best = [...pool].sort((a, b) => rank(a) - rank(b))[0];
  return { list, preferred: best?.name ?? null, variant };
}

const KIND_WAYS = { uf2: ['net', 'usb', 'knx'], bin: ['net'], gz: ['net'], factory: ['usb'] };
const wayType = (way) => (way.id === 'ota' ? 'net' : way.id === 'knx' ? 'knx' : 'usb');
const needOf = (files) => ['net', 'usb', 'knx'].filter((type) => files.some((f) => KIND_WAYS[f.kind]?.includes(type)));
const NEED_REASON = {
  usb: N_('Nur über USB. Das Gerät ist dort aktuell nicht erreichbar.'),
  net: N_('Nur über Netzwerk. Das Gerät ist dort aktuell nicht erreichbar.'),
  'net+usb': N_('Nur über Netzwerk oder USB. Das Gerät ist dort aktuell nicht erreichbar.'),
  'net+usb+knx': N_('Nur über Netzwerk, USB oder KNX. Das Gerät ist dort aktuell nicht erreichbar.'),
};
const NEED_NOTE = {
  usb: N_('Ausgegraute Firmwares gehen nur über USB. Das Gerät ist dort aktuell nicht erreichbar.'),
  net: N_('Ausgegraute Firmwares gehen nur über Netzwerk. Das Gerät ist dort aktuell nicht erreichbar.'),
  'net+usb': N_('Ausgegraute Firmwares gehen nur über Netzwerk oder USB. Das Gerät ist dort aktuell nicht erreichbar.'),
  'net+usb+knx': N_('Ausgegraute Firmwares gehen nur über Netzwerk, USB oder KNX. Das Gerät ist dort aktuell nicht erreichbar.'),
};

export function variantChoices(files = [], ways = [], { deviceId = null, deviceChip = null } = {}) {
  const all = new Map();
  for (const f of files) { const v = variantOf(f); if (!all.has(v)) all.set(v, []); all.get(v).push(f); }
  const open = new Set();
  const free = ways.filter((w) => !w.blocked);
  for (const w of free.length ? free : ways) for (const x of fileChoices(files, w, deviceId, deviceChip).list) open.add(x.variant);
  const keys = [...all.keys()];
  const plain = keys.map((v) => variantLabel(all.get(v)[0]) || v);
  const shown = shownNames(keys.map((v, i) => ({ name: plain[i], files: all.get(v) })));
  const label = (v) => shown[keys.indexOf(v)];
  const titleOf = (v) => (label(v) === plain[keys.indexOf(v)] ? null : all.get(v).map((f) => f.base).join(', '));
  const choice = (variant, cause = null, need = null, reason = null) => ({ variant, label: label(variant), selectable: !cause, cause, need, reason, title: titleOf(variant) });
  const byLabel = (a, b) => NUMERIC.compare(a.label, b.label);
  const locked = [...all.keys()].filter((v) => !open.has(v)).map((v) => {
    const chip = variantChip(all.get(v));
    const foreign = all.get(v).every(unsupported) ? all.get(v)[0].arch : null;
    if (foreign) return choice(v, deviceChip ? 'chip' : 'unsupported', null, t('Die Firmware ist für einen {chip}. Das unterstützt der Gerätemanager nicht.', { chip: foreign }));
    if (chip && deviceChip && !chipsFit(chip, deviceChip)) return choice(v, 'chip', null, t('Die Datei ist für einen {fileChip}. Das Gerät ist ein {deviceChip}.', { fileChip: chipName(chip), deviceChip: chipName(deviceChip) }));
    const barred = ways.find((w) => w.blocked && fileChoices(files, w, deviceId, deviceChip).list.some((x) => x.variant === v));
    if (barred) return choice(v, 'blocked', null, barred.blocked);
    const need = needOf(all.get(v));
    if (!need.length || ways.some((w) => need.includes(wayType(w)))) return choice(v, 'file', null, t('Im Paket liegt dafür keine Datei, die zu den erreichbaren Wegen passt.'));
    return choice(v, 'way', need.join('+'), t(NEED_REASON[need.join('+')]));
  }).sort(byLabel);
  const selectable = [...open].map((v) => choice(v));
  if (files.some((f) => f.label)) selectable.sort(byLabel);
  return [...selectable, ...locked];
}

export function wayNote(choices = []) {
  const types = new Set(choices.filter((c) => c.cause === 'way').flatMap((c) => c.need.split('+')));
  const key = ['net', 'usb', 'knx'].filter((type) => types.has(type)).join('+');
  return key ? t(NEED_NOTE[key]) : choices.find((c) => c.cause === 'blocked')?.reason ?? null;
}

const archFits = (arch, chip) => {
  const c = archChip(arch);
  if (c === 'esp') return chip === 'esp';
  return c !== null && (chip === 'rp' || chip === c);
};

export function zipFits(archs, chip) {
  if (!chip || !Array.isArray(archs)) return null;
  if (archs.some((a) => a && archFits(a, chip))) return true;
  return archs.some((a) => !a) ? null : false;
}

export const appFits = (fits) => (fits.length && fits.every((f) => f === false) ? false : fits.some((f) => f === true) ? true : null);

export function versionText(v) {
  const s = String(v ?? '').trim();
  const m = /^v?(\d+(?:\.\d+)*)(.*)$/i.exec(s);
  if (!m) return s;
  const parts = m[1].split('.');
  while (parts.length < 3) parts.push('0');
  return `${parts.join('.')}${m[2]}`;
}
