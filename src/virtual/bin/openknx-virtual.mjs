#!/usr/bin/env node
import fs, { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mainPlant, stateName, virtualData } from './sim-cli.mjs';
import { createControl } from '../control/control.mjs';
import { startHttp, UI_PORT } from '../control/http.mjs';
import { passwordFromEnv, PASSWORD_ENV, consoleUrl, resolveBrowserToken } from '../control/access.mjs';
import { createSettings, createLanguageFile } from '../control/settings.mjs';
import { createNetwork, listInterfaces, resolveCard, autoCard } from '../control/network.mjs';
import { blockedBy } from '../plant/start-sim.mjs';
import { enText, enMessage } from '../plant/console-text.mjs';
import { DEFAULT_STATE_NAME } from '../plant/xml-file.mjs';
import { parseDataArg } from '../bridge/data-layout.mjs';
import { createMasterSource } from '../bridge/server-master.mjs';
import { publicPortOf, gatewayConfigError, gatewaySecretFromEnv } from '../bridge/server-access.mjs';
import { createKeyringStore } from '../bridge/server-secure.mjs';

const isLoopbackHost = (h) => h === 'localhost' || h === '::1' || h === '[::1]' || /^127(\.\d{1,3}){3}$/.test(h);

export const HILFE = `OpenKNX Virtual – virtual KNX bus (plant file, management UI)

Usage:
  openknx-virtual [--state <name>] [--data <folder>] [--config <file>] [--isolated]

  --state <name>   file name (without .xml) of the plant file to use: <data>/virtual/states/<name>.xml (XML: plant and state in ONE file; default: ${DEFAULT_STATE_NAME}.xml; a missing file is created at the first start as an EMPTY plant (no devices, couplers or routers), so several plant files can exist side by side)
  --data <folder>  data folder of the suite (default: data in the repo); plants in <folder>/virtual/states/, settings in <folder>/virtual/settings.json
  --config <file>  plant file at any place instead (XML: plant and state in ONE file; not together with --state)
  --isolated       purely virtual (for tests): Virtual stays on 127.0.0.1 (unicast access of ETS6 and Editor to 127.0.0.1:<port> still works), joins no multicast group and is not coupled to the real KNX bus.
  --help, -h       this help
  --version, -v    print the version

Without options Virtual runs on the LAN network card: the card chosen in the management UI (settings → network), otherwise automatically the first suitable LAN card (not loopback, no link-local address,
no virtual or tunnel adapter by its name). It is then always coupled to the real KNX bus (KNXnet/IP routing multicast group): external traffic enters and leaves the virtual IP backbone, and the virtual
IP routers route it like real ones. ETS6 and the Editor find the interfaces by multicast search. Without a LAN card Virtual stays on 127.0.0.1 and runs isolated. Under VITEST or CI it is
always isolated.
The management UI (control API and user interface) listens on 127.0.0.1:${UI_PORT} (if the port is in use, the start ends with a message); its address is printed at start. Without a password the address
carries a token (?token=…): open exactly that address in the browser, the page then keeps the token in a cookie; other programs on this computer cannot use the API without it (OPENKNX_TOKEN fixes the token).
With the environment variable ${PASSWORD_ENV} it requires a login with this password instead (the console never prints it).
Commands while running: prog <serial|id>, list, restart <…>, power … on|off, factory, coupling, help, quit. Ctrl+C quits.`;

export const repoManifest = () => path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'products', 'manifest.json');

const refuse = (e, port) => (e?.code === 'EADDRINUSE' ? new Error(`Port ${port} of the management UI is in use (is OpenKNX Virtual already running?)`) : e);

export async function main(argv, { out = (t) => console.log(t), err = (t) => console.error(t), input = process.stdin.isTTY ? process.stdin : null, signals = true, defaultManifest, networkInterfaces, env = process.env, password, desktop = false, token = null, localToken = false, now, defaultUiPort = UI_PORT, simExtra = null, args: extra = {}, settingsFile: settingsOpt, languageFile: languageOpt, staticRoot, uiDir = null, host: hostOpt = '127.0.0.1', suite = false, about = null, knxprodWorker = null, masterDir: masterDirOpt, masterFetch: masterFetchOpt, keyring: keyringOpt } = {}) {
  if (argv.includes('--help') || argv.includes('-h')) { out(HILFE); return { code: 0 }; }
  if (argv.includes('--version') || argv.includes('-v')) {
    out(typeof OPENKNX_VERSION === 'string' && OPENKNX_VERSION ? OPENKNX_VERSION : JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    return { code: 0 };
  }
  let uiPort = defaultUiPort;
  let uiHost = hostOpt;
  let behindGateway = false;
  let insecure = false;
  let publicPort = '';
  let gatewaySecret = '';
  try {
    const args = {};
    let suiteLocal = false;
    let dev = false;
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--config') { args.config = argv[++i]; if (args.config === undefined) throw new Error('Missing value for --config'); } else if (a === '--isolated') args.isolated = true;
      else if (a === '--state') { const v = argv[++i]; if (v === undefined) throw new Error('Missing value for --state'); args.name = stateName(v); } else if (a === '--data' || a.startsWith('--data=')) {
        const v = parseDataArg(argv.slice(i));
        if (!v) throw new Error('Missing value for --data');
        args.data = v;
        if (a === '--data') i++;
      } else if (suite && a === '--ui-host') { uiHost = argv[++i]; if (!uiHost) throw new Error('Missing value for --ui-host'); } else if (suite && a === '--ui-port') {
        const n = Number(argv[++i]);
        if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error(`Invalid port ${argv[i] ?? ''} (0 to 65535 expected)`);
        uiPort = n;
      } else if (suite && a === '--behind-gateway') behindGateway = true;
      else if (suite && a === '--insecure') insecure = true;
      else if (suite && a === '--public-port') {
        const v = publicPortOf(argv[++i]);
        if (!v) throw new Error(`Invalid port ${argv[i] ?? ''} for --public-port (1 to 65535 expected)`);
        publicPort = v;
      } else if (a === '--dev') dev = true;
      else if (a === '--suite-local') suiteLocal = true;
      else throw new Error(`Unknown option: ${a} (only --state <name>, --data <folder>, --config <file>, --isolated, --help and --version exist)`);
    }
    if (suiteLocal && !(suite && dev)) throw new Error('--suite-local is only valid together with --dev');
    if (insecure && !behindGateway) throw new Error('--insecure is only valid together with --behind-gateway');
    if (behindGateway) {
      gatewaySecret = gatewaySecretFromEnv(env);
      delete env.OPENKNX_GATEWAY_SECRET;
      const bad = gatewayConfigError({ host: uiHost, publicPort, secret: gatewaySecret });
      if (bad || uiHost !== '127.0.0.1') throw new Error(`--behind-gateway: ${bad ?? 'the management UI listens on 127.0.0.1 only'}`);
    }
    if (args.name && args.config) throw new Error('--state and --config are mutually exclusive');
    Object.assign(args, extra);
    if (!args.config) args.dataPlant = true;
    const data = virtualData(args.data);
    args.data = data.root;
    const settingsFile = settingsOpt === null ? null : path.resolve(settingsOpt ?? data.virtual.settings);
    const languageFile = languageOpt !== undefined ? languageOpt : settingsOpt === undefined ? data.shared.language : null;
    const note = (text, params) => out(`Note: ${enText(text, params)}`);
    const language = languageFile ? createLanguageFile(path.resolve(languageFile), path.resolve(languageFile).replace(/.json$/i, '.bak.json'), { log: note }) : null;
    const settings = createSettings(settingsFile, { log: note, language });
    const masterFetch = masterFetchOpt !== undefined ? masterFetchOpt : env.OPENKNX_MASTER_FETCH === 'off' || blockedBy(env) ? null : globalThis.fetch;
    const masterSource = createMasterSource({ dir: masterDirOpt !== undefined ? masterDirOpt : settingsOpt === undefined ? data.shared.master : null, fetch: masterFetch });
    const keyring = keyringOpt !== undefined ? keyringOpt : settingsOpt === undefined && !args.isolated && !blockedBy(env)
      ? createKeyringStore({ file: data.shared.keyring, bak: data.shared.keyringBak, lock: data.shared.keyringLock, damaged: data.shared.keyringDamaged }) : null;
    const hostGiven = args.host !== undefined;
    const chosen = settings.get().network;
    const cards = listInterfaces({ networkInterfaces });
    const blocked = blockedBy(env);
    if (!hostGiven && args.isolated) args.host = '127.0.0.1';
    else if (!hostGiven) {
      const saved = chosen ? resolveCard(chosen, cards) : null;
      if (chosen && !saved) out(`Note: The chosen network card ${chosen.name || '–'} (${chosen.address}) does not exist – the card is chosen automatically; the choice stays saved.`);
      const auto = saved || blocked ? null : autoCard(cards);
      const card = saved ?? auto;
      if (card) {
        args.host = card.address;
        args.multicast = !card.internal;
        if (auto) out(`Note: Network card chosen automatically: ${auto.name} (${auto.address}); choose another one in the management UI (settings → network).`);
      } else if (blocked) out(`Note: ${blocked} is set (tests): Virtual stays on 127.0.0.1 and runs isolated (purely virtual).`);
      else out('Note: No LAN network card found – Virtual stays on 127.0.0.1 and runs isolated (purely virtual). ETS6 and the Editor can reach it by unicast on 127.0.0.1:<port> only.');
    }
    out(settingsFile ? `Settings: ${settingsFile}` : 'Settings: in memory only');
    const manifest = defaultManifest !== undefined ? defaultManifest : fs.existsSync(repoManifest()) ? repoManifest() : null;
    const h = await mainPlant(args, {
      out, input, signals, defaultManifest: manifest, simExtra, caller: 'virtual', knxprodWorker, keyring, env,
      attach: async (plant) => {
        const override = hostGiven ? { host: args.host, source: 'host' } : args.isolated ? { host: args.host, source: 'isolated' } : null;
        const network = createNetwork({ plant, settings, networkInterfaces, override });
        const control = createControl(plant, { settings, network, masterSource });
        let http;
        const secret = desktop ? '' : password ?? passwordFromEnv(env);
        if (behindGateway) delete env[PASSWORD_ENV];
        let browserToken = null;
        try { if (!secret && !desktop && !token && !behindGateway && localToken && isLoopbackHost(uiHost)) browserToken = typeof localToken === 'string' ? localToken : resolveBrowserToken({ app: 'virtual', port: uiPort, host: uiHost, dev, env }); } catch (e) { control.stop(); throw e; }
        const devOption = dev ? { dev: true } : {};
        try { http = await startHttp(control, { port: uiPort, host: uiHost, password: secret, token, browserToken, ...(behindGateway ? { behindGateway: true, publicPort, gatewaySecret, insecure } : {}), ...(now ? { now } : {}), ...(staticRoot ? { staticRoot } : {}), ...(uiDir ? { uiDir } : {}), ...(about ? { about } : {}), ...devOption }); } catch (e) { control.stop(); throw refuse(e, uiPort); }
        out(`Management UI (user interface and control API): ${browserToken ? consoleUrl('127.0.0.1', http.port, browserToken) : http.url}`);
        out(http.passwordRequired ? `Login with password active (${PASSWORD_ENV}).` : insecure && !suiteLocal ? 'Warning: OPENKNX_INSECURE – no login, the control API is open to everyone who reaches the port.' : behindGateway || !isLoopbackHost(uiHost) ? `Note: network mode without password – every /api route is refused (403 noPassword, only /api/about and /api/auth answer); set ${PASSWORD_ENV} to use Virtual` : browserToken ? `Access only with the token in the address (local access only; a password is set with ${PASSWORD_ENV}).` : `No login (local access only; a password is set with ${PASSWORD_ENV}).`);
        return { control, http, stop: async () => { await http.close(); control.stop(); } };
      },
    });
    return { code: 0, ...h, control: h.attached.control, http: h.attached.http, url: h.attached.http.url };
  } catch (e) {
    const message = enMessage(e);
    err(`Error: ${message}`);
    return { code: /^(Unknown option|Missing value|Invalid port|Invalid plant file name|--)/.test(message) ? 2 : 1 };
  }
}

function isDirectRun() {
  try { return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}
const built = typeof OPENKNX_VERSION === 'string' ? { suite: true, uiDir: fileURLToPath(new URL('../public/', import.meta.url)), about: { version: OPENKNX_VERSION, buildTime: typeof OPENKNX_BUILD_TIME === 'string' ? OPENKNX_BUILD_TIME : null } } : {};
if (isDirectRun()) {
  const suiteDev = !built.suite && process.argv.includes('--suite-local') && process.argv.includes('--dev');
  main(process.argv.slice(2), { localToken: true, ...built, ...(suiteDev ? { suite: true } : {}) }).then((r) => { if (r.code) process.exit(r.code); });
}
