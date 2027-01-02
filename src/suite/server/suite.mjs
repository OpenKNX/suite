import path from 'node:path';
import { suiteConfig } from '../../shared/server/suite/config.js';
import { startGateway, newGatewaySecret } from '../../shared/server/suite/gateway.js';
import { createNodeLanguageStore } from '../../shared/server/ui-language.js';
import { createSettingsBackupService } from '../../shared/server/settings-backup/service.js';
import { createUpdateCheck } from '../../shared/server/suite/update-check.js';
import { createSessionStore } from '../../shared/server/suite/session-store.js';
import { createNetworkSettings } from '../../shared/server/suite/network-settings.js';
import { createNetworkListener, cardSelection } from '../../shared/server/suite/network-listener.js';
import { hashPassword, passwordVerifier } from '../../shared/server/access/password-hash.js';
import { parseAllowedHosts } from '../../shared/server/access/host-guard.js';
import { dataLayout } from '../../shared/repo/data-layout.mjs';
import { ensureDataFormat } from '../../shared/server/data-version.js';
import { takeOverSuiteData } from '../../shared/server/data-takeover.js';
import { raiseConnectAttemptTimeout } from '../../shared/server/connect-timeout.js';
import { createKeyringStore } from '../../shared/server/knx-secure/keyring-store.js';
import { renameRetrySync } from '../../shared/server/rename-retry.mjs';
import { createTempFiles } from '../../shared/server/mcp/tempfiles.js';
import { createMcpTokenStore } from '../../shared/server/mcp/token-store.js';
import { createMcpAccessStore } from '../../shared/server/mcp/access-store.js';
import { createInstructions } from '../../shared/server/mcp/instructions.js';
import { INSTRUCTION_AREA_ID, instructionArea } from '../../shared/server/suite/mcp-instruction-tools.js';
import { createEditorHandler } from '../../editor/server/handler.js';
import { createDevicesHandler } from '../../devices/bin/handler.mjs';
import { createVirtualHandler } from '../../virtual/bin/handler.mjs';
import { createMcpHandler } from '../../mcp/server/handler.mjs';
import { createCallLog } from '../../shared/server/mcp/call-log.js';
import { toolOptions, bundlePaths, localOnlyOf } from './options.mjs';

export const CLOSE_GRACE_MS = 28_000;
const FACTORIES = { editor: createEditorHandler, devices: createDevicesHandler, virtual: createVirtualHandler, mcp: createMcpHandler };

export const prefixed = (name, write) => (text) => { for (const l of String(text ?? '').split(/\r?\n/)) write(`[${name}] ${l}`); };

function createNetworkAccess({ file, front, onNetworkServer, inject, log }) {
  const settings = createNetworkSettings({ file, log });
  const listener = createNetworkListener({ ...inject, port: front.port, log, createServer: () => { const server = front.createServer(); onNetworkServer?.(server); return server; } });
  const usePassword = (hash) => front.gateway.setUserPassword(passwordVerifier(hash));
  const saved = settings.get();
  if (saved.password !== null) usePassword(saved.password);
  const state = () => { const { enabled, selected, password } = settings.known(); const running = listener.state(); return { ...running, enabled, selected, hasPassword: password !== null, problem: settings.problem() ?? running.problem }; };
  async function change({ enabled, selected: wish, password }) {
    if (typeof enabled !== 'boolean') throw new TypeError('network access: enabled must be a boolean');
    const selected = cardSelection(wish, enabled);
    if (selected === null) throw Object.assign(new Error('network access: no valid network card selection'), { code: 'bad-card' });
    if (password !== undefined && password !== null && typeof password !== 'string') throw new TypeError('network access: password must be a string');
    const old = settings.storedPassword();
    if (enabled && !password && old === null) throw Object.assign(new Error('network access: password required'), { code: 'password-required' });
    const hash = password ? hashPassword(password) : old;
    const active = settings.get().password;
    settings.save({ enabled, selected, password: hash });
    if (hash !== active) usePassword(hash);
    await listener.set({ enabled, selected });
    return state();
  }
  let queue = Promise.resolve();
  const apply = (value) => {
    const wanted = { ...value };
    if (Array.isArray(wanted.selected)) wanted.selected = [...wanted.selected];
    const result = queue.then(() => change(wanted));
    queue = result.catch(() => {});
    return result;
  };
  return { api: { state, apply }, start: () => listener.set(saved), stop: () => listener.stop() };
}

export async function startSuite({
  env = {}, data, local = null, dir = null, sources = null, port: portOpt, host: hostOpt, fallbackPort = false, signal = null, password: passwordOpt, version, buildTime, shownVersion, versionInfo = null, update = null,
  out = (t) => console.log(t), err = (t) => console.error(t), suiteArea = null, graceMs = CLOSE_GRACE_MS, factories = FACTORIES, extra = {}, options = {}, networkAccess = false, onNetworkServer = null, settingsBackupProcess = {},
} = {}) {
  if (!data) throw new Error('startSuite: data fehlt');
  if (!sources && !dir) throw new Error('startSuite: dir fehlt (Ordner des Bündels)');
  raiseConnectAttemptTimeout();
  const given = typeof passwordOpt === 'string' && passwordOpt !== '' ? { OPENKNX_PASSWORD: passwordOpt } : {};
  const cfg = suiteConfig({ ...env, ...given }, { data, local });
  if (portOpt !== undefined) cfg.port = portOpt;
  if (hostOpt) cfg.host = hostOpt;
  if (cfg.errors.length) throw Object.assign(new Error(cfg.errors.join('; ')), { code: 'SUITE_CONFIG', errors: cfg.errors });
  ensureDataFormat({ dataDir: data, version, log: err });
  const area = suiteArea ?? takeOverSuiteData({ root: data, log: out });
  const paths = sources ? null : bundlePaths(dir);
  const updateCheck = createUpdateCheck({ channel: update?.channel ?? '', distribution: update?.distribution ?? '', current: update?.current ?? version ?? '', file: update && 'file' in update ? update.file : area.updateCheck, ...(update?.fetchImpl ? { fetchImpl: update.fetchImpl } : {}), log: err });

  const tools = {};
  const entries = cfg.apps.map((app) => ({
    name: app.name, prefix: app.prefix, secret: newGatewaySecret(),
    handler: (req, res) => {
      const t = tools[app.name];
      if (!t?.ready()) { res.statusCode = 503; res.setHeader('Connection', 'close'); res.end(); return undefined; }
      return t.handler(req, res);
    },
    ready: () => Boolean(tools[app.name]?.ready()),
    ownAuth: (r) => tools[app.name]?.ownAuth?.(r) === true,
    mcp: () => tools[app.name]?.mcp ?? null,
  }));
  const { mcpToken: mcpFile, mcpTokenBak: mcpBak, mcpAccess: accessFile, mcpAccessBak: accessBak } = dataLayout(data).shared;
  const mcpToken = createMcpTokenStore({ file: mcpFile, bakFile: mcpBak, rename: renameRetrySync(), log: err });
  mcpToken.access = createMcpAccessStore({ file: accessFile, bakFile: accessBak, rename: renameRetrySync(), log: err });
  mcpToken.access.register(INSTRUCTION_AREA_ID, instructionArea());
  const shared = dataLayout(data).shared;
  const promptStore = (file, bak) => createInstructions({ file, bak, rename: renameRetrySync(), log: err });
  const instructions = { base: promptStore(shared.mcpInstructionsBase, shared.mcpInstructionsBaseBak), additional: promptStore(shared.mcpInstructions, shared.mcpInstructionsBak) };
  const tempfiles = createTempFiles({ enabled: () => mcpToken.access.active(), hasToken: (id) => mcpToken.has(id) });
  mcpToken.onRevoke(() => tempfiles.prune());
  mcpToken.access.onChange(() => tempfiles.prune());
  const { mcpLog, mcpLogOld, mcpLogSettings, mcpLogSettingsBak } = dataLayout(data).shared;
  const callLog = createCallLog({ file: mcpLog, oldFile: mcpLogOld, settingsFile: mcpLogSettings, settingsBak: mcpLogSettingsBak, rename: renameRetrySync(), log: err });
  const settingsBackup = createSettingsBackupService({ dataDir: data, version, log: err, localOnly: () => localOnlyOf(cfg, parseAllowedHosts(env.OPENKNX_ALLOWED_HOSTS)), ...(paths && { workerFile: paths.settingsBackupWorker }), ...settingsBackupProcess });
  const sessionStore = cfg.passwordSource === 'given' ? createSessionStore({ file: area.sessions, password: cfg.password, log: err }) : null;
  const { language: langFile, languageBak: langBak } = dataLayout(data).shared;
  const front = await startGateway({
    host: cfg.host, port: cfg.port, fallbackPort, apps: entries, password: cfg.password ?? '', throttle: cfg.passwordSource !== 'random', loginFirst: true,
    allowedProxies: cfg.allowedProxies, allowedPeers: cfg.peersCustom ? cfg.peers : null,
    startDir: sources?.startDir ?? path.join(dir, 'start'), versionInfo: versionInfo ?? (() => ({ version: shownVersion || version || null, hash: null })), updateCheck, updateInstall: update?.install ?? null, language: createNodeLanguageStore({ file: langFile, bak: langBak }), settingsBackup, allowedHosts: parseAllowedHosts(env.OPENKNX_ALLOWED_HOSTS), sessionStore, networkAccess, mcpTokens: mcpToken, mcpTempfiles: tempfiles, mcpInstructions: instructions, mcpLog: callLog, log: err,
  }).catch((e) => { callLog.close(); throw e; });
  cfg.port = front.port;
  cfg.host = front.host;
  let network = null;
  const closeTools = (ms) => closeAll(Object.values(tools), ms);
  const aborted = () => { if (signal?.aborted) throw Object.assign(new Error('startSuite: Start abgebrochen'), { code: 'ABORTED' }); };

  const { keyring: file, keyringBak: bak, keyringLock: lock, keyringDamaged: damaged } = dataLayout(data).shared;
  const keyring = createKeyringStore({ file, bak, lock, damaged, rename: renameRetrySync() });
  const editorCatalog = { add: async (...args) => (tools.editor?.ready() && tools.editor.addToGlobalCatalog ? tools.editor.addToGlobalCatalog(...args) : null) };
  const tunnelShare = () => tools.editor?.busShare ?? null;
  const keyringExtra = { editor: { keyring, settingsBackup, mcpToken, tempfiles, mcpLog: callLog }, devices: { keyring, settingsBackup, mcpToken, tempfiles, editorCatalog, tunnelShare }, virtual: { sharedKeyring: keyring, settingsBackup, mcpToken }, mcp: { mcpToken, callLog, instructions } };

  try {
    aborted();
    if (networkAccess) network = createNetworkAccess({ file: dataLayout(data).shared.access, front, onNetworkServer, inject: extra.network, log: err });
    for (const [i, app] of cfg.apps.entries()) {
      const opts = { ...toolOptions(cfg, { name: app.name, data, secret: entries[i].secret, paths, sources, version, buildTime, shownVersion, env, log: prefixed(app.name, out) }), ...(options[app.name] ?? {}) };
      const extraOpts = { ...keyringExtra[app.name], ...(opts.extra ?? {}), ...(extra[app.name] ?? {}) };
      tools[app.name] = factories[app.name]({ ...opts, ...(app.name === 'editor' ? {} : { out: prefixed(app.name, out), err: prefixed(app.name, err) }), extra: extraOpts });
      aborted();
    }
    for (const app of cfg.apps) { await tools[app.name].start(); aborted(); }
    if (network) { await network.start(); aborted(); }
    settingsBackup.start();
    updateCheck.start();
  } catch (e) {
    settingsBackup.stop();
    await network?.stop();
    const soft = front.close();
    await closeTools(graceMs);
    callLog.close();
    front.closeAll();
    await soft;
    throw e;
  }

  let closing = null;
  const close = () => {
    settingsBackup.stop();
    closing ??= (async () => {
      updateCheck.stop();
      if (network) await network.stop();
      const soft = front.close();
      const code = await closeTools(graceMs);
      mcpToken.flush();
      callLog.close();
      tempfiles.close();
      front.closeAll();
      await soft;
      return code;
    })();
    return closing;
  };
  return { server: front.server, port: front.port, host: cfg.host, cfg, gateway: front.gateway, tools, clients: front.gateway.clients, updateCheck, settingsBackup, ...(network && { network: network.api }), close };
}

async function closeAll(list, ms) {
  let timer;
  const all = Promise.all(list.map((t) => Promise.resolve().then(() => t.close()).then(() => true, () => false)));
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); timer.unref?.(); });
  const r = await Promise.race([all, late]).finally(() => clearTimeout(timer));
  return r && r.every(Boolean) ? 0 : 1;
}
