import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { LAYOUT } from './layout.mjs';

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

const buildScript = LAYOUT.build.script;
export const RELEVANT = {
  editor: ['src/editor', LAYOUT.shared.root, buildScript, 'package.json'],
  viewer: [LAYOUT.apps.viewer.watch[0], LAYOUT.shared.root, buildScript, 'package.json'],
  suite: ['src/editor', 'src/devices', 'src/virtual', LAYOUT.shared.root, buildScript, 'package.json'],
  'editor-desktop': ['src/editor', LAYOUT.shared.root, buildScript, `${LAYOUT.apps.editor.scripts}/build-desktop.mjs`, 'package.json'],
  'virtual-desktop': [LAYOUT.apps.virtual.root, LAYOUT.shared.root, `${LAYOUT.apps.virtual.scripts}/build-desktop.mjs`, 'package.json'],
  'devices-desktop': [LAYOUT.apps.devices.root, LAYOUT.shared.root, `${LAYOUT.apps.devices.scripts}/build-desktop.mjs`, 'package.json'],
};
const AUSGABEN = [...LAYOUT.apps.editor.buildOutputs, ...LAYOUT.apps.virtual.buildOutputs, ...LAYOUT.apps.devices.buildOutputs];

const standDatei = (root, key) => path.join(root, LAYOUT.build.out, 'stand', `${key}.json`);

function gitAusgabe(root, args, run) {
  return String(run('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 })).replace(/\r?\n$/, '');
}

function dateienOhneGit(root, paths) {
  const ergebnis = [];
  const gehe = (rel) => {
    if (AUSGABEN.includes(rel) || path.basename(rel) === 'node_modules') return;
    let st;
    try { st = fs.statSync(path.join(root, rel)); } catch { return; }
    if (st.isDirectory()) { for (const n of fs.readdirSync(path.join(root, rel)).sort()) gehe(`${rel}/${n}`); }
    else ergebnis.push(`${rel}\t${st.size}\t${Math.floor(st.mtimeMs)}`);
  };
  for (const p of paths) gehe(p);
  return ergebnis.join('\n');
}

export function fingerprint(key, { root, run = execFileSync } = {}) {
  const paths = RELEVANT[key];
  if (!paths) throw new Error(`Unbekannter Build-Schlüssel „${key}“`);
  if (!paths.some((p) => fs.existsSync(path.join(root, p)))) return null;
  let commit;
  try { commit = gitAusgabe(root, ['rev-parse', 'HEAD'], run); } catch { commit = null; }
  if (!commit) return sha(`ohne-git\n${dateienOhneGit(root, paths)}`);
  const status = gitAusgabe(root, ['status', '--porcelain=v1', '-z', '-uall', '--', ...paths], run);
  const eintraege = status.split('\0').filter(Boolean).map((e) => e.slice(3)).sort();
  const inhalte = eintraege.map((rel) => {
    try { return `${rel}\t${sha(fs.readFileSync(path.join(root, rel)))}`; } catch { return `${rel}\tfehlt`; }
  });
  return sha(`${commit}\n${inhalte.join('\n')}`);
}

export function writeBuildStand(key, { root, stand, now = new Date() }) {
  if (!stand) return null;
  const datei = standDatei(root, key);
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  fs.writeFileSync(datei, `${JSON.stringify({ stand, gebaut: now.toISOString() }, null, 2)}\n`);
  return datei;
}

export function readBuildStand(key, { root }) {
  try { return JSON.parse(fs.readFileSync(standDatei(root, key), 'utf8')).stand ?? null; } catch { return null; }
}

export function pruefeBuildStand(key, { root, run }) {
  const stand = fingerprint(key, { root, run });
  if (stand === null) return { aktuell: true, stand };
  return { aktuell: readBuildStand(key, { root }) === stand, stand };
}

export function desktopStand(key, { root, nurRun, stageDa, run }) {
  if (!nurRun) return { stand: fingerprint(key, { root, run }), ueberspringen: false };
  const { aktuell, stand } = pruefeBuildStand(key, { root, run });
  return { stand, ueberspringen: aktuell && stageDa };
}
