import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const IGNORIERT = new Set(['node_modules', '.git']);
const UNSICHER_MS = 2000;

const norm = (p) => p.split(path.sep).join('/');

export function scanne(cwd, pfad, alt = new Map(), nimm = () => true) {
  const stand = new Map();
  const gehe = (rel) => {
    let st;
    try { st = fs.statSync(path.join(cwd, rel)); } catch { return; }
    if (!nimm(rel, st.isDirectory())) return;
    if (st.isDirectory()) {
      let namen;
      try { namen = fs.readdirSync(path.join(cwd, rel)); } catch { return; }
      for (const n of namen) if (!IGNORIERT.has(n)) gehe(`${rel}/${n}`);
    } else if (st.isFile()) {
      const vorher = alt.get(rel);
      const sicher = vorher && vorher.gelesenMs - vorher.mtimeMs > UNSICHER_MS;
      if (sicher && vorher.size === st.size && vorher.mtimeMs === st.mtimeMs) { stand.set(rel, vorher); return; }
      const gelesenMs = Date.now();
      let hash;
      try { hash = crypto.createHash('sha1').update(fs.readFileSync(path.join(cwd, rel))).digest('hex'); } catch { return; }
      stand.set(rel, { size: st.size, mtimeMs: st.mtimeMs, hash, gelesenMs });
    }
  };
  gehe(norm(pfad).replace(/\/+$/, ''));
  return stand;
}

export function vergleiche(alt, teilstand, pfad) {
  const wurzel = norm(pfad).replace(/\/+$/, '');
  const darunter = (k) => k === wurzel || k.startsWith(`${wurzel}/`);
  const geaendert = [];
  const stand = new Map();
  for (const [k, v] of alt) {
    if (!darunter(k)) { stand.set(k, v); continue; }
    const n = teilstand.get(k);
    if (!n) geaendert.push(k);
    else {
      if (n.size !== v.size || n.hash !== v.hash) geaendert.push(k);
      stand.set(k, n);
    }
  }
  for (const [k, n] of teilstand) {
    if (!alt.has(k)) { geaendert.push(k); stand.set(k, n); }
  }
  return { geaendert: geaendert.sort(), stand };
}
