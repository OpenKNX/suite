import zlib from 'node:zlib';
import { listZip, firmwareFiles } from '../../shared/server/openknx-catalog/zip-reader.mjs';
import { variantLabel, processorOf, isSamd } from './model/variant.mjs';
import { archOf, archOfName } from '../flash/arch.mjs';

const HEAD_BYTES = 0x2100;
function zipHead(zip, entry) {
  try {
    const o = entry.offset;
    if (o + 30 > zip.length || zip.readUInt32LE(o) !== 0x04034b50) return null;
    const start = o + 30 + zip.readUInt16LE(o + 26) + zip.readUInt16LE(o + 28);
    if (entry.method === 0) return zip.subarray(start, start + Math.min(entry.csize, HEAD_BYTES));
    const part = zip.subarray(start, Math.min(start + entry.csize, start + 24 * 1024));
    return zlib.inflateRawSync(part, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 8 * 1024 * 1024 }).subarray(0, HEAD_BYTES);
  } catch { return null; }
}

function archFor(zip, entry, file, firmwares) {
  const head = file.kind === 'gz' ? null : zipHead(zip, entry);
  const known = archOf(head, variantLabel(file), { raw: file.kind === 'bin' });
  if (known) return known;
  const processor = processorOf(file, firmwares);
  return typeof processor === 'string' && processor ? archOfName(processor) ?? processor : null;
}

export function filesWithArch(zip, firmwares = []) {
  const entries = listZip(zip);
  const byName = new Map(entries.map((e) => [e.name, e]));
  return firmwareFiles(entries).map((f) => ({ ...f, arch: archFor(zip, byName.get(f.name), f, firmwares) }));
}

export const listedFiles = (zip, firmwares = []) => filesWithArch(zip, firmwares).filter((f) => !isSamd(f.arch));
