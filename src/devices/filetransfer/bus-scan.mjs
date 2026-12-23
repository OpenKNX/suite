import { scanLine, NO_PROPERTIES } from '../../shared/core/line-scan.js';
import { readOpenKnxFirmware } from './firmware.mjs';

export const BUS_SCAN_TOTAL = 256;

export async function scanBusLine({ line, link, signal = null, progress = () => {}, timing = {}, scan = scanLine } = {}) {
  const firmwares = new Map();
  let found = [];
  let done = 0;
  const devices = () => found.filter((d) => d.ia !== 0).map((d) => ({ address: d.address, serial: d.serial ?? null, firmware: firmwares.get(d.ia)?.firmware ?? null, version: firmwares.get(d.ia)?.version ?? null }));
  const report = () => progress({ done, total: BUS_SCAN_TOTAL, devices: devices() });
  const result = await scan({
    line, link, signal, timing, details: true, application: false, status: false,
    progress: (p) => {
      done = p.step === 'scan' ? p.done : BUS_SCAN_TOTAL;
      if (p.info?.found) found = p.info.found;
      report();
    },
    inConnection: async ({ ia, mask, prop }) => {
      if (NO_PROPERTIES.has(mask)) return;
      const fw = await readOpenKnxFirmware(async (pid) => (await prop(pid, 0)).data);
      if (fw && fw !== 'foreign') { firmwares.set(ia, fw); report(); }
    },
  });
  found = result.found;
  return { line: result.line, devices: devices(), durationMs: result.durationMs };
}
