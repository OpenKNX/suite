
import fs from 'node:fs';
import path from 'node:path';
import { scanne, vergleiche } from './file-state.js';

export const DEBOUNCE_MS = 400;

const posix = (p) => String(p ?? '').split(path.sep).join('/').replaceAll('\\', '/');

export function relevant(rel, skip = [], only = null) {
  const p = posix(rel);
  if (!p || p.endsWith('/')) return false;
  if (/\.md$/i.test(p)) return false;
  if (skip.some((d) => p === d || p.startsWith(`${d}/`))) return false;
  if (only && !only.some((d) => p === d || p.startsWith(`${d}/`))) return false;
  return true;
}

export function watchDirs({ root, dirs, skip = [], only = null, send, watch = fs.watch, debounceMs = DEBOUNCE_MS, log = () => {} }) {
  const watchers = [];
  let timer = null;
  let stand = new Map();
  const ausstehend = new Set();
  const nimm = (rel, istOrdner) => {
    if (!istOrdner) return relevant(rel, skip, only);
    if (skip.some((d) => rel === d || rel.startsWith(`${d}/`))) return false;
    return !only || only.some((d) => rel === d || rel.startsWith(`${d}/`) || d.startsWith(`${rel}/`));
  };
  const pruefe = () => {
    timer = null;
    let geaendert = false;
    for (const ziel of ausstehend) {
      const r = vergleiche(stand, scanne(root, ziel, stand, nimm), ziel);
      stand = r.stand;
      if (r.geaendert.length) geaendert = true;
    }
    ausstehend.clear();
    if (geaendert) send('reload');
  };
  for (const dir of dirs) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    try {
      const w = watch(abs, { recursive: true }, (event, name) => {
        if (!name) return;
        const rel = posix(path.join(dir, String(name)));
        if (!relevant(rel, skip, only)) return;
        ausstehend.add(rel);
        clearTimeout(timer);
        timer = setTimeout(pruefe, debounceMs);
        timer.unref?.();
      });
      w.on?.('error', (e) => log(`Watcher ${dir}: ${e?.message ?? e}`));
      watchers.push(w);
      for (const [k, v] of scanne(root, dir, new Map(), nimm)) stand.set(k, v);
    } catch (e) {
      log(`Watcher ${dir} not possible: ${e?.message ?? e}`);
    }
  }
  return {
    close() {
      clearTimeout(timer);
      timer = null;
      ausstehend.clear();
      for (const w of watchers) w.close();
      watchers.length = 0;
    },
  };
}
