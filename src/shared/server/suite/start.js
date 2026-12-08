import { spawn as spawnProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { suiteConfig, childEnv, launchOf, DEFAULT_DATA, INTERNAL_HOST, PROBE } from './config.js';
import { watchedChild } from './watched-child.js';
import { superviseApps } from './supervisor.js';
import { startGateway, HEALTH_PATH } from './gateway.js';
import { GATEWAY_HEADER } from '../access/gateway.js';
import { createLocalToken, consoleUrl } from '../access/local-token.js';
import { resolveBrowserToken } from '../access/token-source.js';
import { installProcessGuards } from '../process-guard.js';
import { createDevHash } from '../dev-version.js';

export const HELP = `OpenKNX Suite – Editor, Devices and Virtual behind one port (Docker image)

Usage:
  node start.mjs [--data <folder>]   start the tools (default data folder ${DEFAULT_DATA}: editor/, devices/, virtual/, shared/)
  node start.mjs --local             local use (only npm start): listens on 127.0.0.1 only, one token per start (the console prints the address with ?token=…), no password; ignored when
                                     OPENKNX_PASSWORD, OPENKNX_INSECURE or OPENKNX_HOST is set (then everything works as in the image)
  node start.mjs --local --dev       like --local, but without the token (only npm run dev)
  node start.mjs --health            health check: the port and every tool answer (exit code 0 = healthy)

Environment (details: docs/shared/aufbau/docker-suite.md):
  OPENKNX_PORT               the one port of all tools (/editor/, /devices/, /virtual/); default 6569
  OPENKNX_PASSWORD           the one password of all tools (one login for all)
  OPENKNX_VIRTUAL            1, true or yes switches Virtual on in addition (the Editor and the Device Manager always run)
  OPENKNX_INSECURE           1 = all tools run without a password (without a password and without this the start is refused)
  OPENKNX_HOST               address to listen on (default 0.0.0.0)
  OPENKNX_ALLOWED_HOSTS      extra host names for all tools
  OPENKNX_ALLOWED_PEERS      networks (CIDR, e.g. 192.168.1.0/24,fd00::/8) that may connect; all others get 403 (default: everyone)
  OPENKNX_ALLOWED_PROXIES    addresses of the trusted reverse proxies in front of the port (e.g. 127.0.0.1,192.168.1.2)`;

const RESERVED = (p, publicPort) => (p >= 3000 && p <= 3009) || p === publicPort;

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, INTERNAL_HOST, () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

export async function pickPorts(n, publicPort, { pick = freePort, tries = 50 } = {}) {
  const ports = [];
  for (let i = 0; ports.length < n; i++) {
    if (i >= n * tries) throw new Error('No free internal port found');
    const p = await pick();
    if (!RESERVED(p, publicPort) && !ports.includes(p)) ports.push(p);
  }
  return ports;
}

export const newSecret = () => crypto.randomBytes(32).toString('base64url');

export async function childReady(app, { fetchImpl = fetch, timeoutMs = 3000 } = {}) {
  try {
    const r = await fetchImpl(`http://${INTERNAL_HOST}:${app.port}${PROBE}`, { headers: { [GATEWAY_HEADER]: app.secret }, signal: AbortSignal.timeout(timeoutMs) });
    return r.status >= 200 && r.status < 300;
  } catch { return false; }
}

export const READY_TIMEOUT_MS = 60_000;

export class ReadyTimeout extends Error {
  constructor(tools) { super(`${tools.join(', ')} did not become ready`); this.tools = tools; }
}

export async function waitReady(apps, { ready = childReady, stopped = () => false, intervalMs = 300, timeoutMs = READY_TIMEOUT_MS, clock = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const left = new Set(apps);
  const until = clock() + timeoutMs;
  while (left.size) {
    if (stopped()) return false;
    for (const a of [...left]) if (await ready(a)) left.delete(a);
    if (!left.size) break;
    if (clock() >= until) throw new ReadyTimeout([...left].map((a) => a.name));
    await sleep(intervalMs);
  }
  return !stopped();
}

export async function health(cfg, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  try {
    const r = await fetchImpl(`http://${cfg.probeHost ?? '127.0.0.1'}:${cfg.port}${HEALTH_PATH}`, { signal: AbortSignal.timeout(timeoutMs) });
    return { ok: r.status === 200, detail: `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, detail: e?.message ?? String(e) };
  }
}

export async function main(argv, {
  env = process.env, baseDir, spawn = spawnProcess, out = (t) => console.log(t), err = (t) => console.error(t), signals = true, inDocker = existsSync('/.dockerenv'),
  node = process.execPath, stopRef, graceMs, version, ports = pickPorts, secret = newSecret, ready = waitReady, readyTimeoutMs = READY_TIMEOUT_MS, gateway = startGateway, fetchImpl,
  processGuards = null, sources = null,
} = {}) {
  if (argv.includes('--help') || argv.includes('-h')) { out(HELP); return 0; }
  let data = DEFAULT_DATA;
  let doHealth = false;
  let local = null;
  let devFlag = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--health') doHealth = true;
    else if (a === '--local') local = 'token';
    else if (a === '--dev') devFlag = true;
    else if (a === '--data') { data = argv[++i]; if (!data) { err('Error: --data needs a folder'); return 2; } } else if (a.startsWith('--data=')) data = a.slice(7);
    else { err(`Error: Unknown option: ${a} (only --data <folder>, --local, --dev, --health and --help exist)`); return 2; }
  }
  if (devFlag && !local) { err('Error: --dev needs --local'); return 2; }
  if (devFlag) local = 'dev';
  const cfg = suiteConfig(env, { data, local });
  if (cfg.errors.length) { for (const e of cfg.errors) err(`Error: ${e}`); return 2; }
  if (sources && cfg.localMode !== 'dev') { err('Error: the development mode from the sources only works locally (--local --dev, without OPENKNX_PASSWORD, OPENKNX_INSECURE and OPENKNX_HOST)'); return 2; }
  if (doHealth) {
    const h = await health(cfg, fetchImpl ? { fetchImpl } : {});
    if (!h.ok) err(`not healthy (${h.detail})`);
    return h.ok ? 0 : 1;
  }
  let localToken = null;
  let tokenValue = null;
  if (cfg.localMode === 'token') {
    try { tokenValue = resolveBrowserToken({ app: 'suite', port: cfg.port, host: cfg.host, env }); } catch (e) { err(`Error: ${e.message}`); return 2; }
    localToken = createLocalToken({ token: tokenValue, browser: true });
  }
  for (const n of cfg.notes) out(`Note: ${n}`);
  for (const w of cfg.warnings) err(`Warning: ${w}`);
  if (cfg.peersCustom) out(`Only these networks may connect (OPENKNX_ALLOWED_PEERS): ${cfg.peers.map((n) => n.text).join(', ')} (direct connections from this machine are always allowed)`);
  const dir = baseDir ?? path.dirname(fileURLToPath(import.meta.url));
  const devHash = createDevHash({ cwd: dir, live: cfg.localMode === 'dev' });
  let internal;
  try { internal = await ports(cfg.apps.length, cfg.port); } catch (e) { err(`Error: ${e?.message ?? e}`); return 1; }
  const apps = cfg.apps.map((a, i) => {
    const child = { ...a, port: internal[i], secret: secret() };
    return { ...child, ...launchOf(child, { port: child.port, secret: child.secret, publicPort: cfg.port, data, local: cfg.localMode, source: Boolean(sources) }) };
  });
  const paths = apps.map((a) => `${a.prefix}/`).join(', ');
  out(`OpenKNX Suite${version ? ` ${version}` : ''}: starting ${apps.map((a) => a.name).join(', ')} behind port ${cfg.port} (${paths}) – data folder ${data}`);
  if (inDocker) out('Note: without the host network (--network host) the automatic discovery of devices (mDNS) and KNX interfaces sees only the Docker network; everything else works.');

  let front = null;
  let closing = null;
  let closingDone = Promise.resolve();
  let stopped = false;
  const sup = superviseApps({
    apps, out, err, ...(graceMs ? { graceMs } : {}),
    spawn: (app) => (sources
      ? watchedChild({ watch: sources.watch, root: sources.root, file: app.file, args: app.args, env: childEnv(env, app), watchPaths: app.watch, graceMs: (graceMs ?? 28000) - 2000 })
      : spawn(node, [path.join(dir, app.file), ...app.args], { env: childEnv(env, app), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })),
    onStop: () => { stopped = true; closing = front; front = null; closingDone = Promise.resolve(closing?.close?.()).catch(() => {}); },
  });
  stopRef?.(sup.stop);
  if (signals) for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => sup.stop(`signal ${sig}`));
  if (signals && process.channel) {
    process.on('message', (m) => { if (m?.type === 'dev-watch:stop') sup.stop('stop request'); });
    process.channel.unref?.();
  }
  const guard = processGuards?.({
    log: (text, e) => err(`Error: ${text} ${e?.stack ?? e?.message ?? e}`),
    shutdown: async () => { sup.fail(1, 'unexpected error'); await sup.done; },
    graceMs: (graceMs ?? 28000) + 2000,
  });

  let isReady = false;
  try {
    isReady = await ready(apps, { stopped: () => stopped || !sup.running().length, timeoutMs: readyTimeoutMs });
  } catch (e) {
    if (Array.isArray(e?.tools)) for (const t of e.tools) err(`Error: ${t} did not become ready`);
    else err(`Error: ${e?.message ?? e}`);
    sup.fail(1, 'a tool did not become ready');
  }
  if (isReady && !stopped) {
    try {
      const g = await gateway({ host: cfg.host, port: cfg.port, apps: apps.map(({ name, prefix, port, secret: s }) => ({ name, prefix, port, secret: s })), password: cfg.password ?? '', localToken, restarts: Boolean(sources), allowedProxies: cfg.allowedProxies, allowedPeers: cfg.peersCustom ? cfg.peers : null, startDir: sources?.startDir ?? path.join(dir, 'start'), versionInfo: () => ({ version: version || null, hash: version ? null : devHash() }), log: err });
      if (stopped) { closing = g; closingDone = Promise.resolve(g.close?.()).catch(() => {}); }
      else {
        front = g;
        out(`OpenKNX Suite: listening on http://${cfg.host.includes(':') ? `[${cfg.host}]` : cfg.host}:${g.port}/ – ${paths}`);
        if (tokenValue) out(`OpenKNX Suite: open ${consoleUrl(cfg.host, g.port, tokenValue)} (the token is valid for this start only)`);
        else if (cfg.localMode === 'dev') out(`OpenKNX Suite: development mode, no password and no token, only on this machine: http://${cfg.host}:${g.port}/`);
      }
    } catch (e) {
      err(`Error: ${e?.code === 'EADDRINUSE' ? `Port ${cfg.port} is in use` : `the port ${cfg.port} could not be opened: ${e?.message ?? e}`}`);
      sup.fail(1, 'the port could not be opened');
    }
  }
  const code = await sup.done;
  const last = closing ?? front;
  if (last) { try { last.closeAll ? last.closeAll() : await last.close?.(); } catch { } }
  await closingDone;
  guard?.dispose();
  return code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const version = typeof OPENKNX_VERSION === 'string' && OPENKNX_VERSION ? OPENKNX_VERSION : undefined;
  main(process.argv.slice(2), { version, processGuards: installProcessGuards }).then((code) => process.exit(code));
}
