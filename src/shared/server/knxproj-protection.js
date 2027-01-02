import { openZip, readZipDirectory } from '../core/knxproj-container.js';
import { nodeCodec } from './zip-codec.js';

const INNER_RE = /^(P-[0-9A-Fa-f]{4})\.zip$/;
const FOLDER_RE = /^(P-[0-9A-Fa-f]{4})\//;
const namesOf = (buffer) => readZipDirectory(buffer).filter((e) => !e.dir).map((e) => e.name);

export function knxprojProtection(buffer) {
  try {
    const names = namesOf(buffer);
    const innerName = names.find((n) => INNER_RE.test(n));
    if (innerName) return readZipDirectory(openZip(buffer, { codec: nodeCodec }).read(innerName)).some((e) => !e.dir && (e.method === 99 || e.encrypted)) ? 'encrypted' : null;
    return names.some((n) => FOLDER_RE.test(n)) ? 'plain' : null;
  } catch { return null; }
}

export function knxprojId(buffer) {
  try {
    const names = namesOf(buffer);
    for (const re of [INNER_RE, FOLDER_RE]) for (const n of names) { const m = re.exec(n); if (m) return m[1].toUpperCase(); }
  } catch { }
  return null;
}
