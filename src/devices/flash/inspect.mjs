import { parseUf2, checkKnxForDevice, parseFirmwareNumber, formatFirmwareNumber } from './uf2.mjs';
import { classifyEspImage, espIdentity, loaderInfo, otaAppSlice } from './esp-image.mjs';
import { isGzip } from './uf2-bin.mjs';

function identified(knx, deviceFirmware) {
  const check = deviceFirmware ? checkKnxForDevice(knx, { firmwareNumber: deviceFirmware }) : null;
  const text = (n) => (n === null ? null : formatFirmwareNumber(n));
  return { knx: knx ? { ...knx, firmwareNumberText: text(knx.firmwareNumber) } : null, check: check ? { ...check, expectedText: text(check.expected), actualText: text(check.actual) } : null };
}

export function inspectFirmware(buffer, name = '', deviceFirmware = null) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? []);
  const base = { size: buf.length, name: String(name ?? ''), chip: null, knx: null, error: null, check: null };
  if (isGzip(buf)) return { ...base, kind: 'gzip' };
  const uf2 = parseUf2(buf);
  if (uf2.ok) return { ...base, kind: 'uf2', chip: uf2.chip, family: uf2.family, blocks: uf2.blocks, ...identified(uf2.knx, deviceFirmware) };
  const cls = classifyEspImage(buf, name);
  const esp = (offset) => { const knx = offset === null ? null : espIdentity(buf, offset); return knx ? identified(knx, deviceFirmware) : {}; };
  const loaderOf = (image) => { const loader = image ? loaderInfo(image) : null; return loader ? { loader } : {}; };
  if (cls.kind === 'app') return { ...base, kind: 'esp-app', chip: cls.chip, ...esp(0), ...loaderOf(buf) };
  if (cls.kind === 'complete') return { ...base, kind: 'esp-complete', chip: cls.chip, otaApp: cls.otaApp ?? null, ...esp(cls.otaApp?.offset ?? null), ...loaderOf(cls.otaApp ? otaAppSlice(buf, cls.otaApp) : null) };
  if (uf2.error === 'empty') return { ...base, kind: 'invalid', error: 'empty' };
  if (cls.kind === 'uf2' || (uf2.error !== 'not-uf2' && uf2.error !== 'esp-image')) return { ...base, kind: 'invalid', error: uf2.error };
  if (/\.bin$/i.test(base.name)) return { ...base, kind: 'bin' };
  return { ...base, kind: 'unknown' };
}

export { parseFirmwareNumber };
