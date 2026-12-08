import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PORTS } from '../../shared/core/ports.js';
import { createMdnsBrowser } from '../discovery/mdns-browser.mjs';
import { createDriveWatch } from '../drives/drive-watch.mjs';
import { createSerialList } from '../usb-list/serial-list.mjs';
import { installProcessGuards } from '../../shared/server/process-guard.js';
import { startServer } from '../server/http.mjs';
import { createAccess, serverModeFromEnv } from '../server/access.mjs';
import { REPO_ROOT } from '../server/static.mjs';
import { consoleUrl } from '../../shared/server/access/local-token.js';
import { resolveBrowserToken } from '../../shared/server/access/token-source.js';
import { createManagedStore, renameRetrySync } from '../store/managed-store.mjs';
import { createMasterSource } from '../../shared/server/knx-master/master-source.js';
import { createCatalogSource } from '../../shared/server/openknx-catalog/catalog-source.mjs';
import { createKnxprodSigner } from '../../shared/server/openknx-catalog/knxprod-sign.mjs';
import { createEditorProjects } from '../projects/editor-projects.mjs';
import { suiteRoot, dataLayout, parseDataArg } from '../../shared/repo/data-layout.mjs';
import { createDiscovery } from '../../shared/server/knxip/discovery.js';
import { createConnectionStore } from '../../shared/server/knxip/connections.js';
import { createMonitor } from '../../shared/server/knxip/monitor.js';
import { createKeyringStore } from '../../shared/server/knx-secure/keyring-store.js';
import { createNodeLanguageStore } from '../../shared/server/ui-language.js';
import { createViewStore, VIEW_PREFIX } from '../../shared/server/view-store.js';
import { createSecureAccess } from '../../shared/server/knxip/secure-access.js';
import { routingKeysWithoutKey } from '../filetransfer/routing-link.mjs';
import { createBackbone } from '../server/backbone.mjs';

export const UI_PORT = PORTS.devices;

export const HILFE = `OpenKNX Devices – find and manage OpenKNX devices (ESP32, RP2040)

Usage:
  openknx-devices [--port <n>] [--data <folder>]

  --port <n>       port of the user interface (default ${UI_PORT}; 0 = chosen freely)
  --data <folder>  root of the data folder shared by the Suite (default: <repo>/data in development, /data in Docker; layout: README.Data.en.md)
  --help, -h       this help
  --version, -v    print the version

Devices looks for OpenKNX devices on the network via mDNS (service _openknx._tcp, announced by the OFM-Network module). It only sends queries and never announces anything itself.
For the KNX connection selection (top right) it searches KNXnet/IP interfaces and routers (search requests only) and keeps the selected connection in shared/connections.json of the data folder.
The user interface listens on 127.0.0.1 only; its address is printed at start. It carries a token (?token=…): open exactly that address in the browser, the page then keeps the token in a cookie.
Other programs on this computer cannot use the API without it. Ctrl+C quits.

Docker / network mode (environment, see docs/devices/betrieb.md):
  OPENKNX_DEVICES_HOST   address to listen on (default 127.0.0.1; the Docker image sets 0.0.0.0)
  OPENKNX_DEVICES_PORT   port of the user interface (--port wins; PORT is not read)
  OPENKNX_PASSWORD       shared password for /api (only when not listening on 127.0.0.1; there the token is not used)
  OPENKNX_TOKEN          fixed token for the address on 127.0.0.1 (16 to 128 characters A-Z a-z 0-9 _ -; default: random at every start, kept across restarts under node --watch)
  OPENKNX_ALLOWED_HOSTS  extra host names, comma separated (IP addresses and localhost are always allowed)
  OPENKNX_TRUST_PROXY    number of trusted reverse proxies (or true): the client address for the sign-in delay comes from X-Forwarded-For
  OPENKNX_DEVICES_REMOTE 1 = the server does not run on the user's computer (the Docker image sets it): the browser can additionally use Web Serial; USB ports the server sees itself stay usable`;

function makeKnx(layout) {
  const shared = layout.shared;
  const connections = createConnectionStore({ file: shared.connections, bak: shared.connectionsBak, legacyFile: layout.editor.settings, legacyBak: layout.editor.settingsBak, rename: renameRetrySync() });
  return { connections, monitor: createMonitor({ discovery: createDiscovery(), connections }) };
}

const makeKeyring = (shared) => createKeyringStore({ file: shared.keyring, bak: shared.keyringBak, lock: shared.keyringLock, damaged: shared.keyringDamaged, rename: renameRetrySync() });
const KEYRING_NOTES = {
  noHostIa: 'Keyring: access not remembered – the individual address of the interface is unknown.',
  noTunnelIa: 'Keyring: access not remembered – the tunnel address is unknown.',
  notRemembered: (r) => `Keyring: access not remembered (${r}).`,
  notRefreshed: (r) => `Keyring: tunnel address not updated (${r}).`,
};
const keyringNote = (info) => { const n = KEYRING_NOTES[info?.code]; return typeof n === 'function' ? n(info.reason) : n ?? 'Keyring: access not remembered.'; };

const refuse = (e, port) => (e?.code === 'EADDRINUSE' ? new Error(`Port ${port} of the user interface is in use (is OpenKNX Devices already running?)`) : e);

const DEV_STOP_MESSAGE = 'dev-watch:stop';
export async function main(argv, { out = (t) => console.log(t), err = (t) => console.error(t), signals = true, defaultPort = UI_PORT, env = {}, staticRoot, about = null, dataRoot = null, managed = null, knx, keyring, language, view, catalog, projects, drives, serialList, serialSpawn = null, kpsPath = null, token = null, localToken = false, remote: remoteOpt = false, uiDir = null, discovery = null, discoveryOptions = {} } = {}) {
  if (argv.includes('--help') || argv.includes('-h')) { out(HILFE); return { code: 0 }; }
  if (argv.includes('--version') || argv.includes('-v')) {
    out(typeof OPENKNX_VERSION === 'string' && OPENKNX_VERSION ? OPENKNX_VERSION : JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    return { code: 0 };
  }
  const mode = serverModeFromEnv(env);
  const remote = mode.remote || remoteOpt;
  if (mode.gatewayError) { err(`Error: ${mode.gatewayError}`); return { code: 2 }; }
  if (mode.error && !argv.includes('--port')) { err(`Error: ${mode.error}`); return { code: 2 }; }
  let port = mode.port ?? defaultPort;
  let override = dataRoot;
  let suiteLocal = false;
  let dev = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') {
      const raw = argv[++i];
      const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
      if (!Number.isInteger(n) || n < 0 || n > 65535) { err(`Error: Invalid port ${argv[i] ?? ''} (0 to 65535 expected)`); return { code: 2 }; }
      port = n;
    } else if (a === '--data' || a.startsWith('--data=')) {
      const v = parseDataArg(argv.slice(i));
      if (!v) { err('Error: --data needs a folder'); return { code: 2 }; }
      override = v;
      if (a === '--data') i++;
    } else if (a === '--dev') dev = true;
    else if (a === '--suite-local') suiteLocal = true;
    else { err(`Error: Unknown option: ${a} (only --port <n>, --data <folder>, --help and --version exist)`); return { code: 2 }; }
  }

  const layout = dataLayout(suiteRoot({ mode: 'dev', repoRoot: REPO_ROOT, override }));
  const dataDir = layout.devices.dir;
  const browser = discovery ?? createMdnsBrowser(discoveryOptions);
  const store = managed ?? createManagedStore({ dir: dataDir, log: (line) => out(`Note: ${line}`) });
  const driveWatch = drives === undefined ? (discovery ? null : createDriveWatch()) : drives;
  const serials = serialList === undefined ? (discovery ? null : createSerialList()) : serialList;
  const knxip = knx === undefined ? (discovery ? null : makeKnx(layout)) : knx;
  const editorProjects = projects === undefined ? (discovery ? null : createEditorProjects({ projectsDir: layout.editor.projects, settingsFile: layout.devices.settings, settingsBak: layout.devices.settingsBak, rename: renameRetrySync(), log: (line) => out(`Note: ${line}`) })) : projects;
  editorProjects?.restore();
  const keyringStore = keyring === undefined ? (discovery ? null : makeKeyring(layout.shared)) : keyring;
  const languageStore = language === undefined ? (discovery ? null : createNodeLanguageStore({ file: layout.shared.language, bak: layout.shared.languageBak })) : language;
  const viewStore = view === undefined ? (discovery ? null : createViewStore(layout.devices.view, { prefix: VIEW_PREFIX, rename: renameRetrySync(), log: (line) => out(`Note: ${line}`) })) : view;
  const secureAccess = knxip || keyringStore ? createSecureAccess({ keyring: keyringStore, projectSource: (tg) => (tg?.serial ? editorProjects?.interfaceAccess?.(tg.serial, { purpose: tg.purpose ?? null }) ?? null : null), log: (_text, info) => out(`Note: ${keyringNote(info)}`) }) : null;
  const backbone = createBackbone({ projects: editorProjects, keyring: keyringStore });
  knxip?.monitor?.setAvoid?.((result) => routingKeysWithoutKey(result, backbone.key, backbone.open));
  const catalogSource = catalog === undefined ? (discovery ? null : createCatalogSource({ dir: layout.devices.catalog, log: (line) => out(`Note: ${line}`) })) : catalog;
  const masterSource = discovery ? null : createMasterSource({ dir: layout.shared.master, fetch: globalThis.fetch });
  const masterOf = masterSource ? async (schema) => (await masterSource.official(schema)).master : null;
  let browserToken = null;
  try {
    browserToken = localToken && !token && !mode.network ? (typeof localToken === 'string' ? localToken : resolveBrowserToken({ app: 'devices', port, host: mode.host, dev, env })) : null;
  } catch (e) {
    err(`Error: ${e.message}`);
    return { code: 2 };
  }
  let http;
  try {
    http = await startServer({ ...(mode.network ? { host: mode.host, network: !mode.insecure, access: createAccess({ password: mode.password, allowedHosts: mode.allowedHosts, trustProxy: mode.trustProxy, ...(mode.behindGateway ? { ownPort: mode.publicPort, gatewaySecret: mode.gatewaySecret } : {}) }) } : {}), discovery: browser, knx: knxip, keyring: keyringStore, language: languageStore, view: viewStore, secureAccess, catalog: catalogSource, masterOf, knxprodSigner: createKnxprodSigner({ kpsPath }), projects: editorProjects, managed: store, drives: driveWatch, serialList: serials, serialSpawn, token, browserToken, dataDir, port, ...(staticRoot ? { staticRoot } : {}), ...(uiDir ? { uiDir } : {}), dev, about: { ...(about ?? {}), localUsb: !remote, suite: Boolean(mode.behindGateway) }, behindGateway: Boolean(mode.behindGateway), log: (e) => err(`Error: ${e?.message ?? e}`) });
  } catch (e) {
    err(`Error: ${refuse(e, port).message}`);
    return { code: 1 };
  }
  out(browserToken ? `User interface (access only with the token in the address): ${consoleUrl(mode.host, http.port, browserToken)}` : `User interface: ${http.url}`);
  if (mode.behindGateway) out(`Behind the gateway: listening on ${mode.host} only`);
  if (mode.insecure) { if (!suiteLocal) out('Warning: OPENKNX_INSECURE – network mode WITHOUT a password, the routes are open to everyone who reaches the port'); } else if (mode.network) out(mode.password ? 'Network mode: sign-in with password active' : 'Note: network mode without password – every /api route is refused (403 noPassword, only /api/about and /api/auth answer); set OPENKNX_PASSWORD to use Devices');

  try {
    const st = await browser.start();
    out(st.interfaces.length ? `mDNS discovery on ${st.interfaces.map((i) => `${i.name} (${i.address})`).join(', ')}` : 'mDNS discovery started, but no network interface joined the multicast group');
    for (const e of st.errors) out(`Note: ${e.interface ? `${e.interface}: ` : ''}${e.message}`);
  } catch (e) {
    out(`Note: mDNS discovery could not start: ${e?.message ?? e}`);
  }

  if (knxip) {
    try { knxip.monitor.start(); out('KNXnet/IP search started'); } catch (e) { out(`Note: KNXnet/IP search could not start: ${e?.message ?? e}`); }
  }

  if (driveWatch) {
    try { await driveWatch.start(); out('USB drive detection started'); } catch (e) { out(`Note: USB drive detection could not start: ${e?.message ?? e}`); }
  }

  if (serials) {
    try { await serials.start(); out('USB port list started'); } catch (e) { out(`Note: USB port list could not start: ${e?.message ?? e}`); }
  }

  let stopped = null;
  const stop = () => {
    stopped ??= (async () => { browser.stop(); knxip?.monitor.stop(); driveWatch?.stop(); serials?.stop(); await http.close(); })();
    return stopped;
  };
  const ende = () => { out('Stopping …'); stop().catch((e) => err(`Error: ${e?.message ?? e}`)).finally(() => process.exit(0)); };
  if (signals) for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, ende);
  if (signals && process.channel) {
    process.on('message', (m) => { if (m?.type === DEV_STOP_MESSAGE) ende(); });
    process.channel.unref?.();
  }
  return { code: 0, stop, http, discovery: browser, view: viewStore, url: http.url };
}

const builtVersion = typeof OPENKNX_VERSION === 'string' ? { version: OPENKNX_VERSION, buildTime: typeof OPENKNX_BUILD_TIME === 'string' ? OPENKNX_BUILD_TIME : null } : null;

export function plainEnv(processEnv = process.env) {
  const env = { ...processEnv };
  for (const k of Object.keys(env)) if (/^OPENKNX_(BEHIND_GATEWAY|PUBLIC_PORT|GATEWAY_SECRET|INSECURE)$/i.test(k)) delete env[k];
  return env;
}
export function gatewayEnv(processEnv = process.env) {
  const env = { ...processEnv };
  delete processEnv.OPENKNX_GATEWAY_SECRET;
  delete processEnv.OPENKNX_PASSWORD;
  return env;
}

export function runServerProcess(env) {
  let running = null;
  installProcessGuards({ log: (text, e) => console.error(`${text} ${e?.stack ?? e}`), shutdown: async () => { await running?.stop(); } });
  main(process.argv.slice(2), { env, localToken: true, ...(builtVersion ? { uiDir: fileURLToPath(new URL('./public/', import.meta.url)), about: builtVersion } : {}) }).then((r) => { running = r; if (r.code) process.exit(r.code); }, (e) => { console.error(`Error: ${e?.message ?? e}`); process.exit(1); });
}
