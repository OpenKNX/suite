import { prepareOtaImage } from '../flash/esp-ota.mjs';
import { inspectFirmware } from '../flash/inspect.mjs';

export const FIRMWARE_PATH = '/firmware.bin';
export const PID_HARDWARE_TYPE = 78;
export const PID_FIRMWARE_REVISION = 25;

export function prepareFirmware({ file, name = '' }) {
  const buf = Buffer.isBuffer(file) ? file : Buffer.from(file ?? []);
  const info = inspectFirmware(buf, name);
  if (info.kind === 'uf2' && info.chip !== 'rp2040') return { ok: false, error: 'not-rp2040', message: `The update over the bus only exists for the RP2040 (file is for ${info.chip}).` };
  if (info.kind === 'invalid') return { ok: false, error: `uf2-${info.error}`, message: `Invalid UF2 file (${info.error}).` };
  const r = prepareOtaImage({ firmware: buf, name, chip: 'rp2040' });
  if (!r.ok) return { ok: false, error: r.error, message: r.message };
  return { ok: true, payload: r.payload, imageKind: r.imageKind, knx: info.kind === 'uf2' ? info.knx : null, name: String(name ?? '') };
}

export async function readDeviceFirmware(readProperty) {
  try {
    const hw = await readProperty(PID_HARDWARE_TYPE);
    if (!hw || hw.length !== 6) return null;
    const rev = await readProperty(PID_FIRMWARE_REVISION);
    if (!rev || rev.length !== 2) return null;
    return { openKnxId: hw[2], appNumber: hw[3], appVersion: hw[4], appRevision: rev[0] >> 3 };
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    return null;
  }
}

export function compareFirmware(knx, device) {
  if (!knx || !device) return [];
  if (knx.openKnxId !== device.openKnxId) return ['openKnxId'];
  if (knx.applicationNumber !== device.appNumber) return ['appNumber'];
  if (knx.applicationVersion === device.appVersion) {
    if (knx.firmwareRevision === device.appRevision) return ['same'];
    return knx.firmwareRevision < device.appRevision ? ['older'] : [];
  }
  return knx.applicationVersion < device.appVersion ? ['older'] : [];
}
