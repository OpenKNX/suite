
export const ESP_IMAGE_MAGIC = 0xe9;
export const PARTITION_MAGIC = [0xaa, 0x50];
export const PARTITION_TABLE_OFFSET = 0x8000;
export const APP_FLASH_OFFSET = 0x10000;
export const UF2_MAGIC_START0 = 0x0a324655;
export const UF2_MAGIC_START1 = 0x9e5d5157;

export const ESP_CHIP_IDS = {
  0: 'esp32', 2: 'esp32s2', 5: 'esp32c3', 9: 'esp32s3', 12: 'esp32c2', 13: 'esp32c6',
  16: 'esp32h2', 18: 'esp32p4', 20: 'esp32c61', 23: 'esp32c5',
};

const BOOTLOADER_OFFSETS = [0x1000, 0x0, 0x2000];

function headerAt(buf, offset) {
  if (buf.length < offset + 24 || buf[offset] !== ESP_IMAGE_MAGIC) return null;
  const segments = buf[offset + 1];
  if (segments === 0 || segments > 16) return null;
  const chipId = buf.readUInt16LE(offset + 12);
  return { chipId, chip: ESP_CHIP_IDS[chipId] || null };
}

function hasPartitionTable(buf) {
  return buf.length >= PARTITION_TABLE_OFFSET + 2 && buf[PARTITION_TABLE_OFFSET] === PARTITION_MAGIC[0] && buf[PARTITION_TABLE_OFFSET + 1] === PARTITION_MAGIC[1];
}

function completeAt(base, buf) {
  for (const off of BOOTLOADER_OFFSETS) {
    const h = headerAt(buf, off);
    if (h) return { ...base, kind: 'complete', chip: h.chip, chipId: h.chipId, flashOffset: 0, bootloaderOffset: off };
  }
  return null;
}

export function classifyEspImage(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const result = { kind: 'unknown', chip: null, chipId: null, flashOffset: null, bootloaderOffset: null, size: buf.length };
  if (buf.length >= 8 && buf.readUInt32LE(0) === UF2_MAGIC_START0 && buf.readUInt32LE(4) === UF2_MAGIC_START1) {
    return { ...result, kind: 'uf2' };
  }
  if (hasPartitionTable(buf)) {
    const c = completeAt(result, buf);
    if (c) return c;
  }
  const h0 = headerAt(buf, 0);
  if (h0) return { ...result, kind: 'app', chip: h0.chip, chipId: h0.chipId, flashOffset: APP_FLASH_OFFSET };
  return result;
}
