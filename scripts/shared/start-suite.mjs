import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { repoRoot } from '../../src/shared/repo/root.mjs';

const root = repoRoot(import.meta.url);
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

export function abhaengigkeitenAktuell(wurzel = root, { lesen = (p) => fs.readFileSync(p, 'utf8') } = {}) {
  let sperre; let stand;
  try {
    sperre = JSON.parse(lesen(path.join(wurzel, 'package-lock.json')));
    stand = JSON.parse(lesen(path.join(wurzel, 'node_modules', '.package-lock.json')));
  } catch { return false; }
  for (const [pfad, p] of Object.entries(sperre.packages ?? {})) {
    if (pfad === '' || p.link || p.optional || p.os || p.cpu) continue;
    if (stand.packages?.[pfad]?.version !== p.version) return false;
  }
  return true;
}

function lauf(befehl, args, { cwd, env }) {
  return new Promise((ok) => {
    const kind = spawn(befehl, args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' && befehl.endsWith('.cmd') });
    kind.on('error', () => ok(1));
    const weiter = (s) => kind.kill(s);
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, weiter);
    kind.on('exit', (c, sig) => { for (const s of ['SIGINT', 'SIGTERM']) process.off(s, weiter); ok(c ?? (sig ? 1 : 0)); });
  });
}

export async function main(modus = 'start', extra = [], { env = process.env, wurzel = root, beobachte, aktuell = () => abhaengigkeitenAktuell(wurzel), npmCi, laden = (p) => import(pathToFileURL(p).href), bau, pruefe, da, starte, log = (t) => console.log(t), err = (t) => console.error(t) } = {}) {
  if (modus !== 'start' && modus !== 'dev') { err(`Unbekannter Modus „${modus}“ (start oder dev)`); return 1; }
  if (!aktuell()) {
    log('Abhängigkeiten installieren (npm ci) …');
    const code = await (npmCi ?? (() => lauf(NPM, ['ci'], { cwd: wurzel, env })))();
    if (code !== 0) { err(`npm ci fehlgeschlagen (Exit ${code}) – Start abgebrochen.`); return 1; }
  }
  const mod = (rel) => laden(path.join(wurzel, rel));
  const { suiteConfig } = await mod('src/shared/server/suite/config.js');
  const { sicherBuildAktuell, bauAlsKind } = await mod('scripts/shared/start-aktuell.mjs');
  const cfg = suiteConfig(env, { data: path.join(wurzel, 'data'), local: modus === 'dev' ? 'dev' : 'token' });
  if (cfg.errors.length) { for (const e of cfg.errors) err(`Error: ${e}`); return 2; }
  if (modus === 'dev') {
    return (beobachte ?? beobachteSuite)({ wurzel, pfade: ['src/shared/server/suite'], kind: ['scripts/shared/start-suite.mjs', 'dev-run', ...extra], env, mod });
  }
  const buendel = path.join(wurzel, 'build', 'suite', 'start.mjs');
  try {
    await sicherBuildAktuell({
      key: 'suite', name: 'Suite', root: wurzel, log: () => log('Bündel bauen (build/suite/) …'), ...(pruefe ? { pruefe } : {}),
      bau: bau ?? bauAlsKind(['scripts/shared/build.js', 'suite']),
      da: da ?? (() => fs.existsSync(buendel)),
    });
  } catch (e) { err(`${e.message} – Start abgebrochen.`); return 1; }
  const args = [buendel, '--data', path.join(wurzel, 'data'), '--local', ...extra];
  return (starte ?? ((node, a, o) => lauf(node, a, o)))(process.execPath, args, { cwd: wurzel, env });
}

export const FRIST_AUSSEN_MS = 34_000;
export const FRIST_INNEN_MS = 26_000;

export async function beobachteSuite({ wurzel = root, pfade, kind, env = process.env, mod, log = (t) => console.log(t), watch } = {}) {
  const starteBeobachter = watch ?? (await (mod ?? ((rel) => import(pathToFileURL(path.join(wurzel, rel)).href)))('scripts/shared/dev-watch.mjs')).starteBeobachter;
  return new Promise((ok) => {
    let beobachter = null;
    let ende = false;
    const fertig = (code) => { if (ende) return; ende = true; for (const sg of ['SIGINT', 'SIGTERM']) process.off(sg, stop); ok(code); };
    const stop = () => { if (beobachter) beobachter.stoppe(FRIST_AUSSEN_MS).finally(() => fertig(0)); else fertig(0); };
    for (const sg of ['SIGINT', 'SIGTERM']) process.on(sg, stop);
    beobachter = starteBeobachter({ cwd: wurzel, pfade, kind, env, log, stoppFristMs: FRIST_AUSSEN_MS, onExit: (code, signal, geplant) => { if (!geplant) { beobachter?.stoppe(0).finally(() => fertig(code ?? (signal ? 1 : 0))); } } });
  });
}

export async function innererLauf(extra = [], { wurzel = root, env = process.env, laden = (p) => import(pathToFileURL(p).href) } = {}) {
  const { main: starter } = await laden(path.join(wurzel, 'src/shared/server/suite/start.js'));
  const { starteBeobachter } = await laden(path.join(wurzel, 'scripts/shared/dev-watch.mjs'));
  const { installProcessGuards } = await laden(path.join(wurzel, 'src/shared/server/process-guard.js'));
  const { writeStartFiles } = await laden(path.join(wurzel, 'scripts/shared/start-files.mjs'));
  const startDir = path.join(wurzel, 'data', 'suite-dev', 'start');
  writeStartFiles(wurzel, startDir);
  return starter(['--data', path.join(wurzel, 'data'), '--local', '--dev', ...extra], { env, sources: { root: wurzel, watch: starteBeobachter, startDir }, processGuards: installProcessGuards });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'dev-run') process.exit(await innererLauf(process.argv.slice(3)));
  process.exitCode = await main(process.argv[2] ?? 'start', process.argv.slice(3));
}
