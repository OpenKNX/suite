
import { app, BaseWindow, BrowserWindow, Menu, Tray, nativeImage, powerMonitor, dialog, shell, screen, ipcMain, session, utilityProcess, nativeTheme, net } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSuite } from '../server/suite.mjs';
import { trackRequests } from '../../shared/server/request-tracker.js';
import { createLog, loadWindowState, saveWindowState, initialWindow, isAppUrl, claimSingleInstance, redirectElectronPaths, MIN_SIZE } from '../../shared/desktop-kit/runtime.mjs';
import { attachZoom, loadZoom } from '../../shared/desktop-kit/zoom.mjs';
import { showWindowSafely } from '../../shared/desktop-kit/show-window.mjs';
import { attachPermissionPolicy } from '../../shared/desktop-kit/permissions.mjs';
import { attachFolderPicker } from '../../shared/desktop-kit/folder-dialog.mjs';
import { attachPassword } from '../../shared/desktop-kit/attach-password.mjs';
import { macMenuTemplate } from '../../shared/desktop-kit/menu.mjs';
import { createUtilityCalcSpawn } from '../../editor/desktop/calc-starter.mjs';
import { createUtilityReaderSpawn } from '../../devices/desktop/reader-spawn.mjs';
import { createFlashPortGate, FLASH_PORT_CHANNEL, FLASH_PORT_CANCEL_CHANNEL } from '../../devices/desktop/flash-port.mjs';
import { createOpenLocalNetworkHandler, OPEN_LOCAL_NETWORK_CHANNEL } from '../../devices/desktop/system-settings.mjs';
import { flashSerialAllowed, quitWhileFlashingPrompt, quitConfirmed, pageUnloadDecision } from '../../devices/desktop/launch.mjs';
import {
  APP_NAME, APP_ID, SUITE_PORT, suitePaths, windowFile, resourcePaths, windowIconFile, windowIconOption, argsOf, launchArgs, virtualEnv, languageOf, toolTitle, windowTitle, portNote, portNoticeText,
  startupErrorText, crashText, installFailedText, installRunningText, unloadQuestion, translator, userTasks, editorTasks, writeEditorTasks, planOpen, restartWindowsOf, windowAppDetails, linuxWindowId,
  alreadyRunningText, trayIconFile, trayModel, backgroundHint, closeWhileFlashingPrompt, isQuitRequest, relaunchArgs, withoutBackground, serverFlashOnly, startsQuiet, startOutcome, folderDialogTitle,
} from './launch.mjs';
import { decideNavigation, windowUrl } from './routing.mjs';
import { desktopDistribution } from '../../shared/server/suite/update-check.js';
import { takeOverSuiteData } from '../../shared/server/data-takeover.js';
import { lockHeld } from '../../shared/server/profile-lock.js';
import { createNetworkBridge, fromMainFrame, fromSuiteWindow, NETWORK_CHANNELS } from './network-bridge.mjs';
import { attachTheme } from '../../shared/desktop-kit/theme.mjs';
import { createWindowManager, cascadeBounds, windowLabels, mainWindowContents } from './windows.mjs';
import { createWindowBridge, WINDOW_CHANNELS } from './window-bridge.mjs';
import { createDesktopUpdater } from './updater.mjs';
import { createInstallOrigin, prepareInstall } from './install-order.mjs';
import { linuxUpdateSupport, starteNeu } from './linux-update.mjs';
import { createInstallMarker, installStartDecision, createInstallWait, INSTALLER_START_ARG } from './install-wait.mjs';
import { mayHint, startBesideRunning } from './already-running.mjs';
import { createBackground } from './background.mjs';
import { createLifecycle } from './lifecycle.mjs';
import { trayHostPresent } from './tray-host.mjs';
import { createAutostart } from './autostart.mjs';
import { createAutostartBridge, AUTOSTART_CHANNELS } from './autostart-bridge.mjs';
import { createPortWait } from './port-wait.mjs';

const version = typeof OPENKNX_VERSION === 'string' && OPENKNX_VERSION ? OPENKNX_VERSION : app.getVersion();
const buildTime = typeof OPENKNX_BUILD_TIME === 'string' ? OPENKNX_BUILD_TIME : null;
const takeoverLines = [];
const takeover = takeOverSuiteData({ root: suitePaths().root, log: (line) => takeoverLines.push(line) });
const paths = suitePaths(process.env, process.platform, undefined, process.argv, { legacy: takeover.legacy });
const here = path.dirname(fileURLToPath(import.meta.url));
const resourcesBase = app.isPackaged ? process.resourcesPath : path.join(here, '..', 'payload');
const res = resourcePaths(resourcesBase);
app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
redirectElectronPaths(app, paths);

const startArgs = launchArgs(argsOf(process.argv, null));
let pending = [];
let handleSecond = (argv) => { pending.push(argv); };
const held = () => lockHeld(paths.profile);
if (mayHint({ distribution: distributionOf(), args: argsOf(process.argv, null), held })) hintRunning(); else begin();

function begin() {
  if (!claimSingleInstance(app, () => null, { onSecond: (argv) => handleSecond(argv) })) return;
  if (isQuitRequest(argsOf(process.argv, null))) app.quit();
  else if (installerRunning()) waitForInstall();
  else run();
}

function hintRunning() {
  startBesideRunning({
    begin: beginAfterHint,
    hint: async () => { await app.whenReady(); await dialog.showMessageBox({ type: 'info', title: APP_NAME, message: alreadyRunningText(languageOf(paths)), buttons: ['OK'], noLink: true }); },
  });
}

function beginAfterHint() {
  if (!takeover.legacy || held()) { begin(); return; }
  app.relaunch({ execPath: process.env.PORTABLE_EXECUTABLE_FILE });
  app.exit(0);
}

function distributionOf() {
  return desktopDistribution({ platform: process.platform, env: process.env, isPackaged: app.isPackaged, resourcesPath: process.resourcesPath });
}

function installerRunning() {
  if (distributionOf() !== 'installer') return false;
  return installStartDecision({ file: paths.updateInstall, version, log: createLog(paths.log) }) === 'wait';
}

function waitForInstall() {
  const log = createLog(paths.log);
  log(`${APP_NAME} ${version}: Update wird installiert, dieser Start endet`);
  const wait = createInstallWait({
    log,
    showMessage: (signal) => app.whenReady().then(() => dialog.showMessageBox({ type: 'info', title: APP_NAME, message: installRunningText(languageOf(paths)), buttons: ['OK'], noLink: true, signal })),
    relaunch: () => app.relaunch({ args: [INSTALLER_START_ARG] }),
    exit: () => app.exit(0),
  });
  handleSecond = (argv) => wait.secondStart(argsOf(argv, null));
  wait.start();
}

function run() {
  const log = createLog(paths.log);
  for (const level of ['log', 'info', 'warn', 'error']) console[level] = (...a) => log(...a);
  const lang = () => languageOf(paths);
  log(`${APP_NAME} ${version}${buildTime ? ` (Build ${buildTime})` : ''} startet (Electron ${process.versions.electron}, Datenordner ${paths.root})`);
  if (startArgs.ignored.length) log(`Ignorierte Argumente: ${startArgs.ignored.join(' ')}`);
  for (const line of takeoverLines) log(line);

  let suite = null;
  let origin = null;
  const requests = trackRequests();
  let installPhase = null;
  const installOrigin = createInstallOrigin();
  let closeAborted = null;
  const abortClosing = () => { lifecycle.abortQuit(); closeAborted?.(); };
  let portHint = '';
  const notice = new AbortController();
  const zooms = new Map();
  const wantsMaximized = new WeakSet();
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;

  const autostart = createAutostart({ distribution: distributionOf(), customData: paths.customRoot, app, exe, log });
  let quiet = false;
  let trayPort = null;
  const portWait = createPortWait({ log });
  handleSecond = (argv) => { pending.push(argv); portWait.secondStart(argsOf(argv, null)); };

  const manager = createWindowManager({ create: createWindow, opened: () => { background.leave(); lifecycle.abortQuit(); }, closed: () => lifecycle.windowClosed(), log });
  const background = createBackground({
    log,
    network: () => suite?.network?.state() ?? null,
    busy: () => lifecycle.flashHolds(),
    createTray, createGuard, trayShown: trayHostPresent, silent: () => autostart.enabled(),
    ask: async ({ tray, network, flashing: firmware, signal }) => {
      const h = backgroundHint(lang(), { platform: process.platform, tray, network, flashing: firmware });
      return (await messageBox({ type: 'question', title: APP_NAME, message: h.message, detail: h.detail, buttons: [h.keep, h.quit], defaultId: 0, cancelId: h.cancelId, noLink: true, signal })).response === 1;
    },
    texts: (_, o) => trayModel(lang(), { ...o, port: trayPort }),
    open: (name) => { if (!installPhase && !lifecycle.quitting()) manager.show(name); },
    quit: () => lifecycle.quit(),
  });
  const lifecycle = createLifecycle({
    app, manager, background, log,
    getSuite: () => suite, clearSuite: () => { suite = null; }, getRequests: () => requests,
    installPhase: () => installPhase,
    flashing,
    askFlash: (parent) => quitConfirmed(dialog.showMessageBoxSync(parent ?? BrowserWindow.getFocusedWindow() ?? undefined, quitWhileFlashingPrompt(lang()))),
    askClose: (win) => quitConfirmed(dialog.showMessageBoxSync(win, closeWhileFlashingPrompt(lang()))),
    closeNotice: () => notice.abort(),
    hideWindows: () => { for (const w of BrowserWindow.getAllWindows()) w.hide(); },
    restart: (windows) => {
      const args = relaunchArgs(process.argv.slice(1), windows);
      if (process.platform === 'linux') { starteNeu({ app, args }); return; }
      const own = process.env.PORTABLE_EXECUTABLE_FILE;
      app.relaunch({ args, ...(own ? { execPath: own } : {}) });
    },
  });

  async function messageBox(options) {
    const parent = process.platform === 'darwin' ? new BaseWindow({ width: 480, height: 200, resizable: false, minimizable: false, title: APP_NAME }) : null;
    try { return parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options); } finally { parent?.destroy(); }
  }

  function createTray() {
    const file = trayIconFile(resourcesBase, process.platform);
    const image = nativeImage.createFromPath(file);
    if (image.isEmpty()) throw new Error(`Bild fehlt: ${file}`);
    if (process.platform === 'darwin') image.setTemplateImage(true);
    const tray = new Tray(process.platform === 'win32' ? file : image);
    let click = null;
    if (process.platform !== 'darwin') tray.on('click', () => click?.());
    return {
      update(model, actions) {
        click = () => actions.open('start');
        tray.setToolTip(model.tooltip);
        tray.setContextMenu(Menu.buildFromTemplate([
          ...(model.states.length ? [...model.states.map((label) => ({ label, enabled: false })), { type: 'separator' }] : []),
          ...model.open.map(({ name, label }) => ({ label, click: () => actions.open(name) })), { type: 'separator' },
          { label: model.quit, click: actions.quit },
        ]));
      },
      destroy: () => tray.destroy(),
    };
  }

  function attachSessionEnd(win) {
    win.on('query-session-end', () => lifecycle.querySessionEnd());
    win.on('session-end', () => { log('Windows-Sitzung endet'); lifecycle.endSession(); });
  }
  function createGuard() {
    if (process.platform !== 'win32') return null;
    const win = new BaseWindow({ show: false, skipTaskbar: true });
    attachSessionEnd(win);
    win.on('close', (e) => lifecycle.guardClose(e));
    return { destroy: () => win.destroy() };
  }

  let crashed = false;
  const unexpected = (e) => {
    log('Unerwarteter Fehler:', e);
    if (crashed) return;
    crashed = true;
    lifecycle.crash(() => dialog.showErrorBox(APP_NAME, crashText(lang(), e, paths.log)));
  };
  process.on('uncaughtException', unexpected);
  process.on('unhandledRejection', (e) => log('Unerwarteter Fehler:', e));

  const basePrefs = { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };
  const PRELOADS = { start: 'start-preload.cjs', editor: 'start-preload.cjs', devices: 'devices-preload.cjs', virtual: 'start-preload.cjs' };
  let theme = null;
  const prefsOf = (name) => ({ ...basePrefs, ...(name === 'editor' ? { plugins: true } : {}), preload: path.join(here, PRELOADS[name]) });
  const popupPrefsOf = (name) => ({ ...prefsOf(name), preload: path.join(here, 'theme-preload.cjs') });

  let pageSerial = false;
  function flashing() { return suite?.tools?.devices?.flashing?.() ?? 0; }

  function nameNextWindow(name) {
    const id = linuxWindowId(name, { isPackaged: app.isPackaged });
    if (id) app.setDesktopName(`${id}.desktop`);
  }

  function guard(contents, own, name) {
    const act = (d, url) => {
      if (d.action === 'show') manager.show(d.window);
      else if (d.action === 'external') shell.openExternal(url);
    };
    contents.setWindowOpenHandler(({ url }) => {
      const d = decideNavigation({ url, origin, own, popup: true });
      if (d.action === 'popup') nameNextWindow(name);
      if (d.action === 'popup') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: popupPrefsOf(name) } };
      act(d, url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      const d = decideNavigation({ url, origin, own });
      if (d.action === 'allow') return;
      event.preventDefault();
      act(d, url);
    });
    contents.on('did-create-window', (child) => guard(child.webContents, own, name));
  }

  function placeBeside(win) {
    const bounds = win.getNormalBounds();
    return { ...cascadeBounds(bounds, screen.getDisplayMatching(bounds).workArea), maximized: win.isVisible() ? win.isMaximized() : wantsMaximized.has(win) };
  }

  function createWindow(name, { beside } = {}) {
    const file = windowFile(paths, name);
    const state = loadWindowState(file);
    const saved = initialWindow(state, screen.getAllDisplays().map((d) => d.workArea));
    let start = name === 'start' && !state ? { width: 1000, height: 700, maximized: false } : saved;
    if (beside) start = placeBeside(beside);
    const icon = windowIconOption(process.platform, resourcesBase, name, fs.existsSync);
    nameNextWindow(name);
    const win = new BrowserWindow({
      ...(start.x !== undefined ? { x: start.x, y: start.y } : {}),
      width: start.width, height: start.height, minWidth: MIN_SIZE.width, minHeight: MIN_SIZE.height,
      title: toolTitle(name, lang()), backgroundColor: theme.background(nativeTheme.shouldUseDarkColors), show: false, autoHideMenuBar: true, webPreferences: prefsOf(name),
      ...(icon ? { icon } : {}),
    });
    const setTitle = (pageTitle) => win.setTitle(windowTitle(pageTitle, toolTitle(name, lang()), version, portHint));
    setTitle('');
    win.on('page-title-updated', (event, title, explicitSet) => {
      event.preventDefault();
      manager.setPageTitle(win, explicitSet === false ? '' : title);
      setTitle(title);
    });
    const details = windowAppDetails({ name, exe, iconPath: windowIconFile(resourcesBase, name, 'ico'), lang: lang() });
    if (details && fs.existsSync(details.appIconPath)) { try { win.setAppDetails(details); } catch (e) { log('setAppDetails:', e); } }
    guard(win.webContents, name, name);
    showWindowSafely(win, { maximized: start.maximized, log });
    if (start.maximized) wantsMaximized.add(win);
    const zoom = attachZoom(win, { level: zooms.get(beside?.id)?.level ?? loadZoom(file) });
    const id = win.id;
    zooms.set(id, zoom);
    win.on('close', (e) => {
      if (name === 'devices' && !lifecycle.keepsRunning() && !lifecycle.confirmQuit(win, { ask: !installOrigin.remote() })) { e.preventDefault(); installOrigin.closed(id); abortClosing(); return; }
      saveWindowState(file, { bounds: win.getNormalBounds(), maximized: win.isMaximized(), zoom: zoom.level });
    });
    win.on('closed', () => { zooms.delete(id); installOrigin.closed(id); });
    attachSessionEnd(win);
    win.webContents.on('will-prevent-unload', (event) => {
      if (lifecycle.quitting()) { event.preventDefault(); return; }
      const silent = installOrigin.unload(id);
      if (name === 'editor') {
        if (silent) { abortClosing(); return; }
        const q = unloadQuestion(lang());
        const choice = dialog.showMessageBoxSync(win, { type: 'warning', buttons: [q.close, q.cancel], defaultId: 1, cancelId: 1, noLink: true, message: q.message, detail: q.detail });
        if (choice === 0) event.preventDefault(); else abortClosing();
      } else if (name === 'devices') {
        if (pageUnloadDecision({ quitAsked: lifecycle.consented(), quitting: lifecycle.quitting() }) === 'allow') { event.preventDefault(); return; }
        if (lifecycle.keepsRunning() && serverFlashOnly({ flashing: flashing(), pageSerial })) { event.preventDefault(); return; }
        if (silent) { abortClosing(); return; }
        if (lifecycle.askUnload(win)) event.preventDefault(); else abortClosing();
      } else event.preventDefault();
    });
    win.loadURL(windowUrl(name, origin));
    return win;
  }

  function open(request) {
    const { windows, another } = planOpen(request, { editorOpen: !!manager.get('editor'), blocked: !!installPhase });
    manager.open(windows);
    if (another) manager.openAnother('editor');
  }

  app.whenReady().then(async () => {
    theme = attachTheme({ ipcMain, dir: paths.themeDir, log, isTrusted: (e) => !!origin && isAppUrl(e.senderFrame?.url ?? '', origin) });
    if (process.platform === 'win32') {
      const iconOf = (t) => windowIconFile(resourcesBase, t, 'ico');
      app.setUserTasks(userTasks({ exe, lang: lang(), iconOf }));
      writeEditorTasks(app, editorTasks({ exe, lang: lang(), iconOf }), log);
    }
    if (process.platform === 'darwin') {
      const focused = () => zooms.get(BrowserWindow.getFocusedWindow()?.id);
      Menu.setApplicationMenu(Menu.buildFromTemplate(macMenuTemplate(translator(lang()), APP_NAME, { step: (d) => focused()?.step(d), reset: () => focused()?.reset() })));
    } else Menu.setApplicationMenu(null);
    const distribution = distributionOf();
    const linux = linuxUpdateSupport({ distribution, dir: paths.updateDir, fetchImpl: (url, opts) => net.fetch(url, opts) });
    if ((distribution === 'deb' || distribution === 'rpm') && !linux) log('Update: keine Installation aus dem Programm (pkexec, polkit-Agent oder Paketverwalter fehlt)');
    const restart = () => {
      installPhase = 'launch';
      const args = withoutBackground(process.argv.slice(1));
      if (process.platform === 'linux') { starteNeu({ app, args }); return; }
      app.relaunch({ args });
      app.exit(0);
    };
    const updater = createDesktopUpdater({
      distribution, version, log, linux, onInstalled: restart, flashing,
      marker: distribution === 'installer' ? createInstallMarker(paths.updateInstall, { log }) : null,
      loadLib: async () => { const m = await import('electron-updater'); return { autoUpdater: m.autoUpdater, CancellationToken: m.CancellationToken }; },
      getTarget: () => suite?.updateCheck?.state()?.latest?.tag ?? null,
      beforeInstall: ({ remote }) => installOrigin.run(remote, () => prepareInstall({ confirmQuit: () => lifecycle.confirmQuit(undefined, { ask: !remote }), closeWindows: closeWindowsForInstall, shutdown: lifecycle.shutdown, setPhase: (p) => { installPhase = p; }, log })),
      onInstallFailed: async (code) => {
        try { dialog.showMessageBoxSync({ type: 'error', title: APP_NAME, message: installFailedText(lang(), code) }); } catch { }
        restart();
      },
    });
    quiet = startsQuiet(startArgs, autostart.openedAtLogin);
    const reopened = () => handleSecond([]);
    if (quiet) app.on('activate', reopened);
    try {
      suite = await portWait.run({ patient: quiet, start: ({ fallbackPort }) => startSuite({
        env: virtualEnv(startArgs.virtual, process.env), data: paths.root, suiteArea: paths.area, local: 'local', dir: res.suite, host: '127.0.0.1', port: SUITE_PORT, fallbackPort,
        version, buildTime, versionInfo: () => ({ version, hash: null }),
        networkAccess: true, onNetworkServer: (server) => requests.add(server),
        update: { distribution, channel: typeof OPENKNX_CHANNEL === 'string' ? OPENKNX_CHANNEL : '', install: updater }, out: (t) => log(t), err: (t) => log(t),
        settingsBackupProcess: { utilityProcess },
        options: {
          editor: { calcSpawn: createUtilityCalcSpawn({ utilityProcess, scriptPath: res.calcChild }), usb: 'system' },
          devices: { serialSpawn: createUtilityReaderSpawn({ utilityProcess, scriptPath: path.join(res.suite, 'devices', 'win-reader.cjs') }), ...(app.isPackaged && process.platform === 'win32' ? { kpsPath: res.kps } : {}) },
        },
      }) });
    } catch (e) {
      log('Start fehlgeschlagen:', e);
      dialog.showErrorBox(APP_NAME, startupErrorText(lang(), e?.message ?? String(e), paths.log, e));
      app.exit(1);
      return;
    }
    app.off('activate', reopened);
    const outcome = startOutcome({ running: !!suite, quiet, interrupted: portWait.interrupted() });
    if (outcome === 'quit') { log('Start abgebrochen (--quit)'); app.quit(); return; }
    quiet = outcome === 'background';
    const password = suite.cfg.password;
    origin = `http://${suite.host}:${suite.port}`;
    const fellBack = suite.port !== SUITE_PORT;
    log(`Suite auf ${origin} (${fellBack ? `Port ${SUITE_PORT} belegt, Ausweichport` : 'fester Port'}, Netzwerkzugriff ${suite.network.state().enabled ? 'ein' : 'aus'})`);
    if (fellBack) portHint = portNote(lang(), suite.port);
    if (fellBack && quiet) trayPort = { wanted: SUITE_PORT, actual: suite.port };
    requests.add(suite.server);
    const ses = session.defaultSession;
    attachPassword(ses, origin, password);
    const devicesContents = () => manager.get('devices')?.webContents;
    const trusted = (e) => !!devicesContents() && e.sender === devicesContents() && isAppUrl(e.senderFrame?.url ?? '', origin);
    const flashGate = createFlashPortGate();
    attachPermissionPolicy(ses, { isOwnUrl: (u) => isAppUrl(u, origin), extra: (permission, wc) => flashSerialAllowed(permission, flashGate.isOpen(), !!wc && wc === devicesContents()), log });
    ses.on('select-serial-port', (event, portList, wc, callback) => {
      event.preventDefault();
      const port = wc === devicesContents() ? flashGate.select(portList) : '';
      if (port) pageSerial = true;
      callback(port);
    });
    ipcMain.handle(FLASH_PORT_CHANNEL, (e, portName, ident) => (trusted(e) ? flashGate.allow(portName, ident) : false));
    ipcMain.handle(FLASH_PORT_CANCEL_CHANNEL, (e) => { if (trusted(e)) flashGate.cancel(); return true; });
    const openLocalNetwork = createOpenLocalNetworkHandler({ openExternal: (url) => shell.openExternal(url) });
    ipcMain.handle(OPEN_LOCAL_NETWORK_CHANNEL, (e) => openLocalNetwork({ trusted: trusted(e) }));
    const networkBridge = createNetworkBridge({ network: suite.network, log, trusted: (e) => fromSuiteWindow(e, (name) => manager.all(name).map((w) => w.webContents), (url) => isAppUrl(url, origin)) });
    ipcMain.handle(NETWORK_CHANNELS.get, (e) => networkBridge.get(e));
    ipcMain.handle(NETWORK_CHANNELS.apply, (e, value) => networkBridge.apply(e, value));
    const windowBridge = createWindowBridge({
      log,
      trusted: (e) => fromMainFrame(e, manager.get('start')?.webContents, (url) => isAppUrl(url, origin)),
      blocked: () => !!installPhase || lifecycle.quitting(),
      openEditor: () => manager.openAnother('editor'),
      startEditor: () => manager.show('editor'),
      listEditors: () => windowLabels(manager.list('editor'), toolTitle('editor', lang())),
      showEditor: (id) => manager.showById('editor', id),
    });
    ipcMain.handle(WINDOW_CHANNELS.openEditor, (e) => windowBridge.openEditor(e));
    ipcMain.handle(WINDOW_CHANNELS.startEditor, (e) => windowBridge.startEditor(e));
    ipcMain.handle(WINDOW_CHANNELS.listEditors, (e) => windowBridge.listEditors(e));
    ipcMain.handle(WINDOW_CHANNELS.showEditor, (e, id) => windowBridge.showEditor(e, id));
    attachFolderPicker({
      ipcMain, dialog, log, contents: () => mainWindowContents(manager),
      windowOf: (contents) => BrowserWindow.fromWebContents(contents), isOwnUrl: (url) => isAppUrl(url, origin), title: () => folderDialogTitle(lang()),
    });
    const autostartBridge = createAutostartBridge({ autostart, log, trusted: (e) => fromMainFrame(e, manager.get('start')?.webContents, (url) => isAppUrl(url, origin)) });
    ipcMain.handle(AUTOSTART_CHANNELS.get, (e) => autostartBridge.get(e));
    ipcMain.handle(AUTOSTART_CHANNELS.set, (e, on) => autostartBridge.set(e, on));

    handleSecond = (argv) => {
      log(`Zweiter Start: ${argv.slice(1).join(' ')}`);
      if (isQuitRequest(argsOf(argv, null))) { lifecycle.quitCommand(); return; }
      const plan = launchArgs(argsOf(argv, null));
      if (plan.background) return;
      if (lifecycle.secondStart(restartWindowsOf(plan))) return;
      open(plan);
    };
    background.start();
    if (outcome === 'background') background.enter({ quiet: true });
    else if (outcome === 'own') open(startArgs);
    for (const argv of pending.splice(0)) handleSecond(argv);
    if (fellBack && !quiet) messageBox({ type: 'info', title: APP_NAME, message: portNoticeText(lang(), SUITE_PORT, suite.port), signal: notice.signal }).catch(() => {});
    if (process.platform !== 'win32') {
      powerMonitor.on('shutdown', (event) => { lifecycle.systemShutdown(event); });
      for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => { log(`Signal ${signal}`); lifecycle.systemShutdown(); });
    }
    app.on('activate', () => { if (manager.count() === 0 && !lifecycle.quitting()) manager.show('start'); });
  }).catch(unexpected);

  app.on('window-all-closed', () => lifecycle.windowAllClosed());

  function closeWindowsForInstall() {
    const before = manager.snapshot();
    if (before.length === 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      let poll = null; let limit = null;
      const end = (ok) => { clearInterval(poll); clearTimeout(limit); closeAborted = null; if (!ok) { lifecycle.abortQuit(); bringBack(before); } resolve(ok); };
      closeAborted = () => end(false);
      poll = setInterval(() => { if (manager.count() === 0) end(true); }, 100);
      limit = setTimeout(() => end(false), 60_000);
      installOrigin.closing(BrowserWindow.getAllWindows().map((w) => w.id));
      manager.closeAll();
    });
  }

  function bringBack(before) {
    manager.restore(before);
    setTimeout(() => { if (!installPhase && !lifecycle.quitting()) manager.restore(before); }, 1000);
  }

  app.on('before-quit', (e) => lifecycle.beforeQuit(e));
}
