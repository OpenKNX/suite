import { bestVariantsOf, foreignId, normalizeVariant, variantOf } from './variant.mjs';

const WANTED = {
  'rp-usb': ['uf2'], 'rp-drive': ['uf2'], knx: ['uf2'], 'esp-usb': ['factory'], ota: ['uf2', 'bin', 'gz'],
};
export const variantKinds = (way, chip) => (way?.id === 'esp-usb' ? ['factory', 'bin'] : wantedOf(way, chip));
export const wantedOf = (way, chip) => (way?.id === 'ota' && (chip ?? way.chipKnown) === 'esp' ? ['bin'] : WANTED[way?.id] ?? []);

export const unsupported = (f) => Boolean(f.arch) && archChip(f.arch) === null;

export const kindRank = (way, deviceChip = null) => { const wanted = wantedOf(way, deviceChip); return (f) => { const i = wanted.indexOf(f.kind); return i < 0 ? 99 : i; }; };

export function usableFiles(files = [], way = null, deviceChip = null) {
  const rank = kindRank(way, deviceChip);
  const shown = files.filter((f) => rank(f) < 99 && !unsupported(f));
  if (way?.id !== 'ota') return shown;
  const best = new Map();
  for (const f of shown) { const v = variantOf(f); if (!best.has(v) || rank(f) < best.get(v)) best.set(v, rank(f)); }
  return shown.filter((f) => rank(f) === best.get(variantOf(f)));
}

export function autoVariantOf(files, choices, deviceId = null) {
  const open = choices.filter((c) => c.selectable).map((c) => c.variant);
  const best = bestVariantsOf(files, deviceId);
  if (best.length === 1) return open.includes(best[0]) ? best[0] : null;
  if (open.length !== 1 || !choices.every((c) => c.selectable || c.cause === 'chip')) return null;
  return files.filter((f) => variantOf(f) === open[0]).every((f) => foreignId(f, deviceId)) ? null : open[0];
}

export const chipOfFile = (f) => archChip(f?.arch) ?? ({ uf2: 'rp', gz: 'rp', factory: 'esp' })[f?.kind] ?? null;

export function pickFile(files = [], way = null, { deviceId = null, deviceChip = null } = {}) {
  const list = usableFiles(files, way, deviceChip).filter((f) => chipsFit(chipOfFile(f), deviceChip));
  const choices = [...new Set(files.map(variantOf))].map((variant) => {
    const own = files.filter((f) => variantOf(f) === variant);
    const selectable = list.some((f) => variantOf(f) === variant);
    const foreign = deviceChip !== null && (own.every(unsupported) || !chipsFit(variantChip(own), deviceChip));
    return { variant, selectable, cause: selectable ? null : foreign ? 'chip' : 'way' };
  });
  const variant = autoVariantOf(files, choices, deviceId);
  const hits = variant === null ? [] : list.filter((f) => variantOf(f) === variant);
  return { list, file: hits.length === 1 ? hits[0] : null };
}

const chipFrom = (c, exact = false) => { const s = String(c ?? '').toLowerCase(); return s.startsWith('esp32') ? 'esp' : s === 'rp2350' ? (exact ? 'rp2350' : 'rp') : s === 'rp2040' ? (exact ? 'rp2040' : 'rp') : null; };
export function reportedChipsOf(node) {
  const found = node?.found ?? node?.live ?? null;
  const list = [
    found?.drive?.chip ? chipFrom(found.drive.chip, true) : null,
    found?.port?.chip ? chipFrom(found.port.chip) : null,
    found?.usb?.chip ? chipFrom(found.usb.chip) : null,
    found?.mdns?.chip ? chipFrom(found.mdns.chip) : null,
    node?.chip?.info?.chip ? chipFrom(node.chip.info.chip) : null,
    node?.managed?.chip ? chipFrom(node.managed.chip) : null,
  ];
  return [...new Set(list.filter(Boolean))];
}
export const chipsFit = (file, target) => file === null || target === null || (file === 'esp' ? target === 'esp' : target !== 'esp' && (file === 'rp' || target === 'rp' || file === target));

export const answeredIdOf = (node) => { const f = node?.found ?? node?.live ?? null; return f?.port?.deviceId ?? f?.usb?.deviceId ?? f?.mdns?.net?.deviceId ?? (f?.drive?.kind === 'openknx' ? f.drive.board : null) ?? null; };
export const deviceIdOf = (node) => answeredIdOf(node) ?? (node?.found ?? node?.live)?.mdns?.hardware ?? null;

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

export const chipModelOf = (c) => { const m = /^esp32(?:[-_ ]?(c61|s2|s3|c2|c3|c5|c6|h2|p4))?/i.exec(String(c ?? '')); return m ? `esp32${(m[1] ?? '').toLowerCase()}` : null; };
export const chipModelName = (m) => (m ? (m === 'esp32' ? 'ESP32' : `ESP32-${m.slice(5).toUpperCase()}`) : '');
const fileFitsChip = (f, deviceChip, model) => {
  if (!chipsFit(chipOfFile(f), deviceChip)) return false;
  const own = f.looseArch ? null : chipModelOf(f.arch);
  return !own || !model || own === model;
};

export function hardwareFit(files = [], { hardwareId = null, deviceChip = null, chipModel = null } = {}) {
  const usable = files.filter((f) => fileFitsChip(f, deviceChip, chipModel));
  const out = (fits, why, matched = []) => ({ fits, why, matched, files: usable });
  if (!files.length) return out(null, 'empty');
  if (!usable.length) return out(false, 'chip');
  if (normalizeVariant(hardwareId).length < 3) return out(null, 'device');
  const matched = bestVariantsOf(usable, hardwareId);
  if (matched.length) return out(true, 'match', matched);
  return usable.every((f) => foreignId(f, hardwareId)) ? out(false, 'hardware') : out(null, 'unconfirmed');
}

export function fileHardwareFit(file, fit, { hardwareId = null, deviceChip = null, chipModel = null } = {}) {
  if (!fileFitsChip(file, deviceChip, chipModel)) return false;
  if (normalizeVariant(hardwareId).length < 3) return null;
  if (fit.matched.length) return fit.matched.includes(variantOf(file));
  return foreignId(file, hardwareId) ? false : null;
}

export const chipName = (chip) => ({ esp: 'ESP32', rp2040: 'RP2040', rp2350: 'RP2350', rp: 'RP2040/RP2350' })[chip] ?? '';

export function variantChip(files) {
  let seen = new Set(files.map((f) => archChip(f.arch)).filter(Boolean));
  if (!seen.size) seen = new Set(files.map((f) => ({ uf2: 'rp', factory: 'esp' })[f.kind]).filter(Boolean));
  return seen.size ? combine(seen) : null;
}
