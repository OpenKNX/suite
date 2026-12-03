
import fs from 'node:fs';
import path from 'node:path';
import { healCandidates, healKnxprod } from '../../knxproj/zip-names-heal.js';
import { late } from './ctx.js';
import { rawPath, readBytes, readJson, writeAtomic } from './io.js';

const PID_RE = /^[0-9a-f]{16}$/;

export function createZipNames(ctx) {
  const { cache, zipHealed, rekeying, restoring, upgrading, exporting, copying } = ctx;
  const { boxOf, dirOf, exists, lockState, productFile } = late(ctx, 'boxOf', 'dirOf', 'exists', 'lockState', 'productFile');

  function archivedOrUnknown(prj) {
    const file = path.join(dirOf(prj), 'manage.json');
    if (!fs.existsSync(file)) return false;
    try { return JSON.parse(fs.readFileSync(file, 'utf8'))?.archived === true; } catch { return true; }
  }
  const stampOf = (files) => files.map((f) => { try { const st = fs.statSync(f); return `${st.size}/${st.mtimeMs}`; } catch { return '-'; } }).join('|');

  function healZipNames(prj, { log = (m) => console.warn(m) } = {}) {
    try {
      if (!exists(prj)) return null;
      if (rekeying.has(prj) || restoring.has(prj) || upgrading.has(prj) || copying.has(prj) || ctx.foreignWork?.(prj) || (exporting.get(prj) ?? 0) > 0) return null;
      const dir = dirOf(prj);
      const infoFile = path.join(dir, 'knxproj', 'import.json');
      const filesOf = (pids) => [infoFile, ...pids.map((pid) => productFile(prj, pid))];
      const memo = zipHealed.get(prj);
      if (memo && memo.stamp === stampOf(filesOf(memo.pids))) return null;
      if (lockState(prj).locked) return null;
      if (archivedOrUnknown(prj)) return null;
      const box = boxOf(prj);
      const info = readJson(rawPath(box, 'import.json'), box);
      const found = healCandidates(info);
      const pids = [...new Set(Object.values(info?.apps ?? {}).map((a) => a?.pid).filter((pid) => typeof pid === 'string' && PID_RE.test(pid)))].sort();
      const remember = () => zipHealed.set(prj, { pids, stamp: stampOf(filesOf(pids)) });
      if (!found.length) { remember(); return null; }
      const candidates = found.map((c) => ({ ...c, read: () => readBytes(box, rawPath(box, `outer/${c.name}`)) }));
      let products = 0;
      for (const pid of pids) {
        const file = productFile(prj, pid);
        if (!fs.existsSync(file)) continue;
        const r = healKnxprod(fs.readFileSync(file), candidates);
        if (!r) continue;
        writeAtomic(file, r.buffer);
        cache.delete(`${prj}/${pid}`);
        products += 1;
        log(`Projekt ${prj}: Produktdatei ${pid} um ${r.added.length} Baggage(s) aus den Rohdaten des Imports ergänzt (Namen ohne UTF-8-Flag, Review X1).`);
      }
      remember();
      return { products };
    } catch (e) {
      log(`Projekt ${prj}: Produktdateien nicht geheilt (${e?.message ?? e}) – erneuter Versuch beim nächsten Öffnen.`);
      return null;
    }
  }

  return { healZipNames };
}
