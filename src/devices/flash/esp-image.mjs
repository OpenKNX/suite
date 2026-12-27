
import { createHash } from 'node:crypto';
import { knxIdentity } from './uf2.mjs';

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
    if (h) return { ...base, kind: 'complete', chip: h.chip, chipId: h.chipId, flashOffset: 0, bootloaderOffset: off, otaApp: findOtaApp(buf, h.chipId) };
  }
  return null;
}

export const PARTITION_TABLE_MAX = 0xc00;
export const PARTITION_ENTRY_SIZE = 32;
export const PARTITION_MD5_MAGIC = [0xeb, 0xeb];
export const PARTITION_TYPE_APP = 0x00;
export const PARTITION_SUBTYPE_FACTORY = 0x00;
export const PARTITION_SUBTYPE_OTA_0 = 0x10;
const ESP_IMAGE_HEADER_SIZE = 24;
const ESP_SEGMENT_HEADER_SIZE = 8;
const ESP_IMAGE_HASH_SIZE = 32;

export function readAppPartitions(buf) {
  const apps = [];
  for (let pos = PARTITION_TABLE_OFFSET; pos < PARTITION_TABLE_OFFSET + PARTITION_TABLE_MAX; pos += PARTITION_ENTRY_SIZE) {
    if (buf.length < pos + PARTITION_ENTRY_SIZE) return null;
    const m0 = buf[pos];
    const m1 = buf[pos + 1];
    if ((m0 === 0xff && m1 === 0xff) || (m0 === PARTITION_MD5_MAGIC[0] && m1 === PARTITION_MD5_MAGIC[1])) return apps;
    if (m0 !== PARTITION_MAGIC[0] || m1 !== PARTITION_MAGIC[1]) return null;
    if (buf[pos + 2] === PARTITION_TYPE_APP) apps.push({ subtype: buf[pos + 3], offset: buf.readUInt32LE(pos + 4), size: buf.readUInt32LE(pos + 8) });
  }
  return null;
}

export function espImageLength(buf, offset) {
  if (buf.length < offset + ESP_IMAGE_HEADER_SIZE || buf[offset] !== ESP_IMAGE_MAGIC) return null;
  const segments = buf[offset + 1];
  if (segments === 0 || segments > 16) return null;
  let pos = offset + ESP_IMAGE_HEADER_SIZE;
  for (let i = 0; i < segments; i++) {
    if (buf.length < pos + ESP_SEGMENT_HEADER_SIZE) return null;
    pos += ESP_SEGMENT_HEADER_SIZE + buf.readUInt32LE(pos + 4);
    if (pos > buf.length) return null;
  }
  let length = (Math.floor((pos - offset) / 16) + 1) * 16;
  if (buf[offset + 23] === 1) length += ESP_IMAGE_HASH_SIZE;
  return offset + length <= buf.length ? length : null;
}

export function findOtaApp(buffer, chipId) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const apps = readAppPartitions(buf);
  if (!apps || apps.some((p) => p.subtype === PARTITION_SUBTYPE_FACTORY)) return null;
  const ota0 = apps.find((p) => p.subtype === PARTITION_SUBTYPE_OTA_0);
  if (!ota0) return null;
  const h = headerAt(buf, ota0.offset);
  if (!h || h.chipId !== chipId) return null;
  const size = espImageLength(buf, ota0.offset);
  if (size === null || size > ota0.size) return null;
  if (!hashFits(buf, ota0.offset, size)) return null;
  return { offset: ota0.offset, size };
}

function hashFits(buf, offset, size) {
  if (buf[offset + 23] !== 1) return true;
  const end = offset + size;
  const digest = createHash('sha256').update(buf.subarray(offset, end - ESP_IMAGE_HASH_SIZE)).digest();
  return digest.equals(buf.subarray(end - ESP_IMAGE_HASH_SIZE, end));
}

const APP_DESC_OFFSET = 32;
const APP_DESC_MAGIC = 0xabcd5432;
const IDENTITY_OFFSET = 40;

export function espIdentity(buffer, offset = 0) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const at = offset + IDENTITY_OFFSET;
  if (buf.length < at + 4 || buf[offset] !== ESP_IMAGE_MAGIC || buf.readUInt32LE(offset + APP_DESC_OFFSET) !== APP_DESC_MAGIC) return null;
  const raw = buf.readUInt32LE(at);
  return raw === 0 || raw === 0xffffffff ? null : knxIdentity(buf, at);
}

const LOADER_VERSION_OFFSET = 48;
const LOADER_DESC_OFFSET = 288;
const LOADER_DESC_MAGIC = 0x444c4b4f;
const LOADER_DESC_VERSION = 1;
const LOADER_DESC_END = LOADER_DESC_OFFSET + 56;

const cString = (buf, offset, length) => buf.toString('latin1', offset, offset + length).split('\0')[0];

export function loaderInfo(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (buf.length < LOADER_DESC_END || buf[0] !== ESP_IMAGE_MAGIC || buf.readUInt32LE(APP_DESC_OFFSET) !== APP_DESC_MAGIC) return null;
  if (buf.readUInt32LE(LOADER_DESC_OFFSET) !== LOADER_DESC_MAGIC || buf.readUInt32LE(LOADER_DESC_OFFSET + 4) !== LOADER_DESC_VERSION) return null;
  const version = cString(buf, LOADER_VERSION_OFFSET, 32);
  return version ? { version, vendor: cString(buf, LOADER_DESC_OFFSET + 24, 16), generation: cString(buf, LOADER_DESC_OFFSET + 40, 16) } : null;
}

export const otaAppSlice = (buffer, otaApp) => buffer.subarray(otaApp.offset, otaApp.offset + otaApp.size);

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
