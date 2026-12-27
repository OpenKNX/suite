import { collatorFor } from '../../../shared/ui/collator.js';
import { t, N_ } from '../../../shared/ui/i18n.js';
import { buildCatalog, safeUrl } from '../../../shared/core/openknx-catalog-model.js';
import { pickVariant, variantOf, variantLabel, shownNames, withoutSamd } from '../../catalog/model/variant.mjs';
import { chipsFit } from './flash-model.js';

export function catalogOf(state) {
  if (!state || (!state.applications && !state.releases)) return null;
  return buildCatalog({ applications: state.applications, devices: state.devices, releases: withoutSamd(state.releases) });
}

export function defaultApp(model, firmware) {
  const hit = firmware ? model?.appOf(firmware) : null;
  return hit ? { app: hit.app, prerelease: hit.prerelease, label: hit.label } : null;
}

export const zipAssets = (release) => (release?.assets ?? []).filter((a) => /\.zip$/i.test(a.name ?? '') && safeUrl(a.url)?.startsWith('https://'));

const WANTED = {
  'rp-usb': ['uf2'], 'rp-drive': ['uf2'], knx: ['uf2'], 'esp-usb': ['factory'], ota: ['uf2', 'bin', 'gz'],
};
const variantKinds = (way, chip) => (way?.id === 'esp-usb' ? ['factory', 'bin'] : wantedOf(way, chip));
const wantedOf = (way, chip) => (way?.id === 'ota' && (chip ?? way.chipKnown) === 'esp' ? ['bin'] : WANTED[way?.id] ?? []);

const NUMERIC = collatorFor(undefined, { numeric: true });

const unsupported = (f) => Boolean(f.arch) && archChip(f.arch) === null;

export function fileChoices(files = [], way = null, deviceId = null, deviceChip = null) {
  const wanted = wantedOf(way, deviceChip);
  const rank = (f) => { const i = wanted.indexOf(f.kind); return i < 0 ? 99 : i; };
  let shown = files.filter((f) => rank(f) < 99 && !unsupported(f));
  if (way?.id === 'ota') {
    const best = new Map();
    for (const f of shown) { const v = variantOf(f); if (!best.has(v) || rank(f) < best.get(v)) best.set(v, rank(f)); }
    shown = shown.filter((f) => rank(f) === best.get(variantOf(f)));
  }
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
function variantChip(files) {
  let seen = new Set(files.map((f) => archChip(f.arch)).filter(Boolean));
  if (!seen.size) seen = new Set(files.map((f) => ({ uf2: 'rp', factory: 'esp' })[f.kind]).filter(Boolean));
  return seen.size ? combine(seen) : null;
}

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

export function deviceChipOf(ways = [], { reported = [], firmwareChip = null } = {}) {
  const seen = new Set();
  for (const w of ways) {
    if (w.id === 'rp-drive' && /^rp2(040|350)$/i.test(String(w.chip ?? ''))) seen.add(String(w.chip).toLowerCase());
    else if (w.id === 'rp-drive' || w.id === 'rp-usb') seen.add('rp');
    else if (w.id === 'esp-usb') seen.add('esp');
    else if (w.id === 'ota' && w.chipKnown) seen.add(w.chipKnown);
  }
  for (const c of reported ?? []) if (CHIPS.has(c)) seen.add(c);
  if (!seen.size) return CHIPS.has(firmwareChip) ? firmwareChip : null;
  const own = combine(seen);
  return own === 'rp' && (firmwareChip === 'rp2040' || firmwareChip === 'rp2350') ? firmwareChip : own;
}
const CHIPS = new Set(['esp', 'rp', 'rp2040', 'rp2350']);
function combine(seen) {
  if (seen.has('esp')) return seen.size === 1 ? 'esp' : null;
  const exact = [...seen].filter((c) => c !== 'rp');
  if (exact.length > 1) return null;
  return exact[0] ?? (seen.has('rp') ? 'rp' : null);
}

export const archChip = (arch) => { const a = String(arch ?? '').toUpperCase(); return a.startsWith('ESP32') ? 'esp' : a === 'RP2040' ? 'rp2040' : a === 'RP2350' ? 'rp2350' : null; };

export function firmwareChipOf(lists = []) {
  if (!lists.every(Array.isArray)) return null;
  const seen = new Set();
  for (const list of lists) for (const a of list) { const c = archChip(a); if (c) seen.add(c); }
  if (seen.has('esp')) return seen.size === 1 ? 'esp' : null;
  return seen.size === 2 ? 'rp' : [...seen][0] ?? null;
}

export const chipName = (chip) => ({ esp: 'ESP32', rp2040: 'RP2040', rp2350: 'RP2350', rp: 'RP2040/RP2350' })[chip] ?? '';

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
