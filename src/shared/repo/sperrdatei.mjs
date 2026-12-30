import fs from 'node:fs';
import path from 'node:path';

export function abhaengigkeitenAktuell(wurzel, { lesen = (p) => fs.readFileSync(p, 'utf8'), plattform = process.platform, usb = true } = {}) {
  const braucht = usb && ['win32', 'darwin'].includes(plattform) ? 'node_modules/node-hid' : null;
  let sperre; let stand;
  try {
    sperre = JSON.parse(lesen(path.join(wurzel, 'package-lock.json')));
    stand = JSON.parse(lesen(path.join(wurzel, 'node_modules', '.package-lock.json')));
  } catch { return false; }
  for (const [pfad, p] of Object.entries(sperre.packages ?? {})) {
    if (pfad !== braucht && (pfad === '' || p.link || p.optional || p.os || p.cpu)) continue;
    if (stand.packages?.[pfad]?.version !== p.version) return false;
  }
  return true;
}
