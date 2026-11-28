import zlib from 'node:zlib';
import { decodeText } from '../../../shared/core/knxproj-container.js';
import { readProductData as coreRead, BAGGAGE_REF_RE } from '../../../shared/core/knxproj-products.js';
import { StoreError } from '../store/projects.js';

export { forApps } from '../../../shared/core/knxproj-products.js';

const OVERLAP = 512;
const FEED = 256 * 1024;

export async function baggageRefsStreaming(raw) {
  const refs = new Set();
  let tail = '';
  const scan = (chunk) => {
    const text = tail + chunk.toString('latin1');
    let last = 0;
    for (const m of text.matchAll(BAGGAGE_REF_RE)) { refs.add(Buffer.from(m[1], 'latin1').toString('utf8')); last = m.index + m[0].length; }
    tail = text.slice(Math.max(last, text.length - OVERLAP));
  };
  if (raw.method === 0) {
    for (let o = 0; o < raw.data.length; o += FEED) scan(Buffer.from(raw.data.subarray(o, o + FEED)));
    return refs;
  }
  if (raw.method !== 8) throw new Error(`Methode ${raw.method} nicht lesbar`);
  await new Promise((resolve, reject) => {
    const z = zlib.createInflateRaw({ chunkSize: 64 * 1024 });
    z.on('data', scan);
    z.on('end', resolve);
    z.on('error', reject);
    (async () => {
      for (let o = 0; o < raw.data.length; o += FEED) {
        if (!z.write(raw.data.subarray(o, o + FEED))) await new Promise((r) => z.once('drain', r));
      }
      z.end();
    })().catch(reject);
  });
  return refs;
}

export function entryHead(container, name, max) {
  const raw = container.raw(name);
  if (raw.method !== 0 && raw.method !== 8) throw new StoreError(400, 'Nicht unterstütztes Kompressionsverfahren ({method}) in „{entry}“.', { code: 'unsupported' }, { entry: name, method: raw.method });
  let out;
  if (raw.method === 0) out = raw.data.subarray(0, max);
  else {
    let n = 8 * 1024;
    for (;;) {
      const part = raw.data.subarray(0, n);
      out = zlib.inflateRawSync(part, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 64 * 1024 * 1024 });
      if (out.length >= max || n >= raw.data.length) break;
      n *= 2;
    }
  }
  return decodeText(out.subarray(0, max));
}

export function readProductData(container) {
  const pd = coreRead(container);
  const build = (appId) => {
    const b = pd.build(appId);
    return b && { ...b, buffer: Buffer.from(b.buffer.buffer, b.buffer.byteOffset, b.buffer.byteLength) };
  };
  async function buildTo(appId, sink) {
    const app = pd.appEntry(appId);
    if (!app) return null;
    const refs = await baggageRefsStreaming(container.raw(app.file));
    return pd.build(appId, { refs, onPart: (u8) => sink.write(Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength)) });
  }
  return { ...pd, build, buildTo };
}
