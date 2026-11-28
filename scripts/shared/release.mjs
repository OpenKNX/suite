import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { buildDate, buildStamp, epochOf } from '../../src/shared/desktop-kit/stamp.mjs';
import { ASSET_PLATTFORMEN } from '../../src/shared/desktop-kit/release-tag.mjs';
import { repoRoot } from '../../src/shared/repo/root.mjs';
import { LAYOUT } from '../../src/shared/repo/layout.mjs';
import { isMain } from '../../src/shared/repo/main.mjs';
import { niedrigePrioritaet } from '../../src/shared/repo/prioritaet.mjs';
import { ensureTools } from '../../src/shared/desktop-kit/tools.mjs';

export const PLATFORMS = ASSET_PLATTFORMEN;

export const RELEASE_TOOLS = [
  { product: 'OpenKNX Editor', kind: 'desktop', dir: 'editor-desktop', prefix: 'OpenKNX-Editor' },
  { product: 'OpenKNX Virtual', kind: 'desktop', dir: 'virtual-desktop', prefix: 'OpenKNX-Virtual' },
  { product: 'OpenKNX Devices', kind: 'desktop', dir: 'devices-desktop', prefix: 'OpenKNX-Devices' },
];

export const DESKTOP_ARGS = Object.freeze(['--all', '--nur-zips']);

export const PLATTFORM_ARGS = Object.freeze({
  'windows-x64': Object.freeze(['--nur-zips']),
  'linux-x86_64': Object.freeze(['--linux', '--nur-zips']),
  'mac-arm64': Object.freeze(['--mac', '--nur-zips']),
});

export const RELEASE_STEPS = [
  { name: 'Editor-Desktop (alle Plattformen)', label: 'Editor', parallel: true, script: 'scripts/editor/build-desktop.mjs', args: DESKTOP_ARGS },
  { name: 'Virtual-Desktop (alle Plattformen)', label: 'Virtual', parallel: true, script: 'scripts/virtual/build-desktop.mjs', args: DESKTOP_ARGS },
  { name: 'Devices-Desktop (alle Plattformen)', label: 'Devices', parallel: true, script: 'scripts/devices/build-desktop.mjs', args: DESKTOP_ARGS },
];

export function desktopZipName(tool, stamp, platform) {
  return `${tool.prefix}-${stamp.version}-${platform}.zip`;
}

export function releaseAssets(stamp, buildDir, plattformen = PLATFORMS) {
  return RELEASE_TOOLS.flatMap((t) => plattformen.map((platform) => ({
    product: t.product,
    platform,
    name: desktopZipName(t, stamp, platform),
    source: path.join(buildDir, t.dir, desktopZipName(t, stamp, platform)),
  })));
}

export function missingSources(assets) {
  return assets.filter((c) => !fs.existsSync(c.source)).map((c) => c.source);
}

export function assembleRelease(stamp, { buildDir, releasesDir, plattformen = PLATFORMS }) {
  const assets = releaseAssets(stamp, buildDir, plattformen);
  const missing = missingSources(assets);
  if (missing.length) throw new Error(`Es fehlen Bausteine – keine Zip geschrieben:\n- ${missing.join('\n- ')}`);
  fs.mkdirSync(releasesDir, { recursive: true });
  return assets.map((a) => {
    const out = path.join(releasesDir, a.name);
    const tmp = `${out}.part`;
    fs.rmSync(tmp, { force: true });
    fs.copyFileSync(a.source, tmp);
    fs.renameSync(tmp, out);
    return out;
  });
}

export function stepEnv(date, env = process.env) {
  return { ...env, SOURCE_DATE_EPOCH: epochOf(date) };
}

export const isWorktreeRoot = (root) => path.resolve(root).split(path.sep).join('/').includes('/.claude/worktrees/');

export function parseReleaseArgs(argv) {
  const out = { seriell: false };
  const bekannt = `bekannt: --seriell, --plattform <${PLATFORMS.join('|')}>`;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--seriell') out.seriell = true;
    else if (a === '--plattform' || a.startsWith('--plattform=')) {
      const wert = a === '--plattform' ? argv[++i] : a.slice('--plattform='.length);
      if (!PLATFORMS.includes(wert)) throw new Error(`Unbekannte Plattform „${wert ?? ''}“ (${bekannt})`);
      out.plattform = wert;
    } else throw new Error(`Unbekanntes Argument „${a}“ (${bekannt})`);
  }
  return out;
}

export function formatDauer(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

export function linePrefixer(prefix, write) {
  let rest = '';
  const emit = (line) => { if (line !== '') write(`${prefix} ${line}\n`); };
  return {
    push(chunk) {
      const parts = (rest + chunk.toString()).split(/\r\n|\r|\n/);
      rest = parts.pop();
      parts.forEach(emit);
    },
    end() { emit(rest); rest = ''; },
  };
}

function logDauern(log, dauern, gesamt) {
  log('\nDauer:');
  for (const d of dauern) log(`  ${d.name}: ${formatDauer(d.ms)}${d.ok ? '' : ' (fehlgeschlagen)'}`);
  log(`  gesamt: ${formatDauer(gesamt)}`);
}

export async function runRelease({ root, date = buildDate(), runStep, prepare, seriell = false, plattform, log = console.log, warn = console.warn, now = Date.now } = {}) {
  const stamp = buildStamp(date);
  const env = stepEnv(date);
  const buildDir = path.join(root, ...LAYOUT.build.out.split('/'));
  const releasesDir = path.join(root, ...LAYOUT.build.releases.split('/'));
  const plattformen = plattform ? [plattform] : PLATFORMS;
  if (!PLATFORMS.includes(plattformen[0])) throw new Error(`Unbekannte Plattform „${plattform}“`);
  const schritte = plattform ? RELEASE_STEPS.map((st) => ({ ...st, name: st.name.replace('alle Plattformen', plattform), args: PLATTFORM_ARGS[plattform] })) : RELEASE_STEPS;
  const started = now();
  const dauern = [];
  log(`Release ${stamp.version} (Build-Zeit ${stamp.label})${seriell ? ' – seriell' : ''}${plattform ? ` – nur ${plattform}` : ''}`);
  log(`Zielordner: ${path.resolve(releasesDir)}`);
  if (isWorktreeRoot(root)) warn(`WARNUNG: Der Lauf findet in einem Worktree statt – die Zips entstehen in ${path.resolve(releasesDir)} und NICHT im build/releases/ des Hauptordners.`);
  const timed = async (step, prefix) => {
    const t0 = now();
    try {
      await runStep(step, env, { prefix });
      dauern.push({ name: step.name, ms: now() - t0, ok: true });
    } catch (error) {
      dauern.push({ name: step.name, ms: now() - t0, ok: false });
      throw error;
    }
  };
  const gruppen = [];
  for (const step of schritte) {
    const letzte = gruppen[gruppen.length - 1];
    if (step.parallel && !seriell && letzte?.parallel) letzte.steps.push(step);
    else gruppen.push({ parallel: Boolean(step.parallel) && !seriell, steps: [step] });
  }
  try {
    for (const g of gruppen) {
      if (!g.parallel) {
        for (const step of g.steps) {
          log(`\n== ${step.name} ==`);
          await timed(step);
        }
        continue;
      }
      log(`\n== Desktop-Builds parallel: ${g.steps.map((s) => s.label).join(', ')} ==`);
      await prepare?.();
      const results = await Promise.allSettled(g.steps.map((step) => timed(step, `[${step.label}]`)));
      const fehler = results.map((r, i) => ({ r, step: g.steps[i] })).filter((x) => x.r.status === 'rejected');
      if (fehler.length) {
        throw new Error(`Fehlgeschlagen: ${fehler.map((x) => `${x.step.label} (${x.r.reason?.message ?? x.r.reason})`).join('; ')} – die übrigen Werkzeuge liefen zu Ende, es wurde keine Release-Zip geschrieben.`);
      }
    }
  } catch (error) {
    logDauern(log, dauern, now() - started);
    throw error;
  }
  const made = assembleRelease(stamp, { buildDir, releasesDir, plattformen });

  log(`\nRelease ${stamp.version} fertig, ${made.length} Zips in ${path.resolve(releasesDir)}:`);
  for (const f of made) log(`  ${path.basename(f)}  ${(fs.statSync(f).size / 1048576).toFixed(1)} MB`);
  logDauern(log, dauern, now() - started);
  return { stamp, made, dauern };
}

export function spawnStep(root, step, env, { prefix } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, ...step.script.split('/')), ...step.args], { cwd: root, env, stdio: prefix ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
    const pipes = prefix ? [[child.stdout, process.stdout], [child.stderr, process.stderr]].map(([from, to]) => {
      const p = linePrefixer(prefix, (t) => to.write(t));
      from.on('data', (c) => p.push(c));
      return p;
    }) : [];
    child.on('error', reject);
    child.on('close', (code, signal) => {
      pipes.forEach((p) => p.end());
      if (code === 0) resolve();
      else reject(new Error(`Schritt „${step.name}“ fehlgeschlagen (Exit ${code ?? signal})`));
    });
  });
}

if (isMain(import.meta.url)) {
  niedrigePrioritaet();
  const root = repoRoot(import.meta.url);
  try {
    const { seriell, plattform } = parseReleaseArgs(process.argv.slice(2));
    await runRelease({
      root,
      seriell,
      plattform,
      prepare: () => ensureTools(),
      runStep: (step, env, opts) => spawnStep(root, step, env, opts),
    });
  } catch (e) {
    console.error(`\n${e.message}\nRelease abgebrochen.`);
    process.exitCode = 1;
  }
}
