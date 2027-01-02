import fs from 'node:fs';
import { writeFileAtomicDurable } from '../durable-write.js';
import { renameRetrySync, retrySync } from '../rename-retry.mjs';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function readState(file, { delays } = {}) {
  let text;
  try { text = retrySync(() => fs.readFileSync(file, 'utf8'), { delays }); } catch (e) { if (e?.code === 'ENOENT') return {}; throw e; }
  let doc;
  try { doc = JSON.parse(text); } catch { return {}; }
  if (!isObject(doc)) return {};
  const entry = (e) => isObject(e) && typeof e.path === 'string';
  const content = (d) => ({ settings: Array.isArray(d.settings) ? d.settings.filter(entry) : undefined, copied: isObject(d.copied) ? d.copied : undefined });
  const others = isObject(doc.others) ? Object.fromEntries(Object.entries(doc.others).filter(([, d]) => isObject(d)).map(([dir, d]) => [dir, { ...d, ...content(d) }])) : undefined;
  return { ...doc, ...content(doc), others, stepFailed: isObject(doc.stepFailed) ? doc.stepFailed : undefined };
}

export const writeState = (file, state) => writeFileAtomicDurable(file, JSON.stringify(state, null, 2), { rename: renameRetrySync() });
