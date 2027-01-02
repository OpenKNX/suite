import { hardwareFit, chipModelName, chipName } from '../../catalog/model/flash-choice.mjs';
import { variantOf } from '../../catalog/model/variant.mjs';

const MAX_VARIANTS = 10;
const cut = (s) => String(s ?? '').slice(0, 60);

export const deviceHardware = (ref, deviceChip = null) => ({ hardwareId: ref?.hardwareId ?? null, deviceChip, chipModel: ref?.chipModel ?? null });
export const chipText = ({ chipModel, deviceChip }) => chipModelName(chipModel) || chipName(deviceChip);

export function variantsText(files) {
  const seen = new Map();
  for (const f of files) {
    const name = cut(f.deviceId ?? variantOf(f));
    if (!seen.has(name)) seen.set(name, new Set());
    if (f.arch) seen.get(name).add(cut(f.arch));
  }
  const list = [...seen].map(([name, archs]) => (archs.size ? `${name} (${[...archs].join('/')})` : name));
  return list.slice(0, MAX_VARIANTS).join(', ') + (list.length > MAX_VARIANTS ? ', …' : '');
}

export function packageFit(files, hw) {
  const list = (files ?? []).map((f) => ({ ...f, deviceId: f.deviceId ?? f.device_id ?? null }));
  const fit = hardwareFit(list, hw);
  const device = [hw.hardwareId && `hardware ${cut(hw.hardwareId)}`, chipText(hw) && `chip ${chipText(hw)}`].filter(Boolean).join(', ');
  const has = () => variantsText(list);
  const reason = {
    empty: () => 'The files of this package are not known.',
    chip: () => `Device: ${device}. The package only has firmware for other chips: ${has()}.`,
    hardware: () => `Device: ${device}. The package is for other hardware: ${has()}.`,
    device: () => `The hardware of this device is not known. The package contains: ${has()}.`,
    unconfirmed: () => `Device: ${device}. The package does not clearly name this hardware: ${has()}.`,
    match: () => `The package has firmware for the hardware of the device (${cut(hw.hardwareId)}).`,
  }[fit.why]();
  return { ...fit, reason };
}

export const catalogFilesOf = (asset) => (asset?.binaries ?? []).flatMap((b) => [b.firmware, b.ota].filter(Boolean).map((name) => {
  const arch = b.processor ? String(b.processor).toUpperCase() : null;
  return { name, arch, deviceId: b.deviceId ?? null, looseArch: arch === 'ESP32' };
}));
