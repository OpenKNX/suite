import path from 'node:path';
import { N_, createI18n } from '../../shared/core/i18n.js';
import { desktopPlace } from '../../shared/desktop-kit/runtime.mjs';
import { SERVER_LOG_NAME, suiteAreaPlaces } from '../../shared/server/data-takeover.js';
import { dataNewerText } from '../../shared/desktop-kit/data-newer.mjs';
import { titleWithVersion } from '../../shared/desktop-kit/window-title.mjs';
import { PORTS } from '../../shared/core/ports.js';
import { appTitle as devicesTitle, dialogLang, chosenLanguage, quitWhileFlashingPrompt } from '../../devices/desktop/launch.mjs';
import { TOOL_WINDOWS, WINDOW_NAMES } from './routing.mjs';

export const APP_NAME = 'OpenKNX Suite';
export const LOG_NAME = SERVER_LOG_NAME;
export const APP_ID = 'org.openknx.suite';
const windowAppId = (name) => (name === 'start' ? APP_ID : `${APP_ID}.${name}`);
export const SUITE_PORT = PORTS.suite;

export function suitePaths(env = process.env, platform = process.platform, home, argv = process.argv, { legacy = false } = {}) {
  const p = desktopPlace({ program: 'suite', logName: LOG_NAME }, { env, platform, argv, ...(home ? { home } : {}) });
  const area = suiteAreaPlaces(p.root, legacy);
  return {
    root: p.root, customRoot: p.customRoot, area, home: area.home, profile: area.browser, window: area.window, themeDir: area.themeDir, updateDir: area.update, logsDir: area.logsDir, log: area.log,
    language: p.layout.shared.language, languageBak: p.layout.shared.languageBak, updateInstall: area.updateInstall,
  };
}

const pathFor = (p) => (/^[A-Za-z]:|\\/.test(p) ? path.win32 : path.posix);

export function windowFile(paths, name) {
  if (!WINDOW_NAMES.includes(name)) throw new Error(`Unbekanntes Fenster: ${name}`);
  if (name === 'start') return paths.window;
  const P = pathFor(paths.window);
  return P.join(P.dirname(paths.window), `window-${name}.json`);
}

export function resourcePaths(resourcesPath) {
  return { suite: path.join(resourcesPath, 'suite'), calcChild: path.join(resourcesPath, 'calc-child.cjs'), kps: path.join(resourcesPath, 'kps.exe'), tools: path.join(resourcesPath, 'tools') };
}

export function windowIconFile(resourcesPath, name, ext) {
  return path.join(resourcePaths(resourcesPath).tools, name, `icon.${ext}`);
}

export function windowIconOption(platform, resourcesPath, name, exists) {
  const order = platform === 'win32' ? ['ico', 'png'] : platform === 'linux' ? ['png'] : [];
  for (const ext of order) { const f = windowIconFile(resourcesPath, name, ext); if (exists(f)) return f; }
  return null;
}

export const argsOf = (argv, packaged) => (Array.isArray(argv) ? (packaged === null ? argv.map(String) : argv.slice(packaged ? 1 : 2)) : []);

export const QUIT_ARG = '--quit';
export const isQuitRequest = (args) => Array.isArray(args) && args.includes(QUIT_ARG);

export const NEW_EDITOR_ARG = '--new-editor';

export const BACKGROUND_ARG = '--background';
export const withoutBackground = (args) => args.filter((a) => a !== BACKGROUND_ARG);

export function relaunchArgs(args, windows, tools = TOOL_WINDOWS) {
  const drop = new Set([QUIT_ARG, NEW_EDITOR_ARG, BACKGROUND_ARG, ...tools.map((t) => `--${t}`)]);
  return [...args.filter((a) => !drop.has(a)), ...windows.filter((w) => w !== 'start').map((w) => `--${w}`)];
}

export function launchArgs(args) {
  const windows = [];
  const ignored = [];
  const virtual = {};
  let routingOn = false;
  let routingOff = false;
  let newEditor = false;
  let background = false;
  const list = Array.isArray(args) ? args.map(String) : [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const tool = a.startsWith('--') ? a.slice(2) : null;
    if (tool && TOOL_WINDOWS.includes(tool)) { if (!windows.includes(tool)) windows.push(tool); continue; }
    if (a === QUIT_ARG) continue;
    if (a === NEW_EDITOR_ARG) { newEditor = true; continue; }
    if (a === BACKGROUND_ARG) { background = true; continue; }
    if (a === '--data') { if (list[i + 1] !== undefined && !list[i + 1].startsWith('--')) i++; continue; }
    if (a.startsWith('--data=')) continue;
    if (a === '--routing') { virtual.routing = true; routingOn = true; continue; }
    if (a === '--no-routing') { virtual.routing = false; routingOff = true; continue; }
    if (a === '--interface') { if (list[i + 1] !== undefined && !list[i + 1].startsWith('--')) virtual.interface = list[++i]; else ignored.push(a); continue; }
    if (a.startsWith('--interface=') && a.length > '--interface='.length) { virtual.interface = a.slice('--interface='.length); continue; }
    if (a.startsWith('--')) ignored.push(a);
  }
  if (routingOn && routingOff) { virtual.routing = false; ignored.push('--routing --no-routing (exclude each other, routing stays off)'); }
  if (windows.length || newEditor) background = false;
  return { windows: windows.length || newEditor || background ? windows : ['start'], ignored, virtual, ...(newEditor ? { newEditor } : {}), ...(background ? { background } : {}) };
}

export function planOpen({ windows, newEditor = false }, { editorOpen = false, blocked = false } = {}) {
  return { windows, another: newEditor && !blocked && (editorOpen || !windows.includes('editor')) };
}

export function startsQuiet({ windows, newEditor = false, background = false }, openedAtLogin = () => false) {
  if (background) return true;
  return !newEditor && windows.join() === 'start' && openedAtLogin();
}

export function startOutcome({ running, quiet, interrupted }) {
  if (!running) return 'quit';
  if (!quiet) return 'own';
  return interrupted ? 'pending' : 'background';
}

export const restartWindowsOf = ({ windows, newEditor = false }) => (newEditor && !windows.includes('editor') ? [...windows, 'editor'] : windows);

export function virtualEnv(virtual = {}, processEnv = {}) {
  const env = {};
  for (const k of ['OPENKNX_VIRTUAL_ROUTING', 'OPENKNX_VIRTUAL_INTERFACE', 'OPENKNX_VIRTUAL_ISOLATED']) if (typeof processEnv[k] === 'string' && processEnv[k] !== '') env[k] = processEnv[k];
  if (typeof virtual.routing === 'boolean') env.OPENKNX_VIRTUAL_ROUTING = virtual.routing ? '1' : '0';
  if (typeof virtual.interface === 'string' && virtual.interface !== '') env.OPENKNX_VIRTUAL_INTERFACE = virtual.interface;
  return env;
}

const tr = (lang, text, params) => createI18n(lang).t(text, params);

export const languageOf = (paths, systemLocale) => dialogLang(systemLocale, chosenLanguage(paths.language, paths.languageBak));

export const folderDialogTitle = (lang) => tr(lang, N_('Ordner auswählen'));

export function toolTitle(name, lang) {
  if (name === 'editor') return 'OpenKNX Editor';
  if (name === 'devices') return devicesTitle(lang);
  if (name === 'virtual') return 'OpenKNX Virtual';
  return APP_NAME;
}

export function windowTitle(pageTitle, fallbackTitle, version, note = '') {
  const base = titleWithVersion(pageTitle || fallbackTitle, version);
  return note ? `${base} – ${note}` : base;
}
export const portNote = (lang, port) => tr(lang, N_('Port {port}'), { port });

export function portNoticeText(lang, wanted, port) {
  return tr(lang, N_('Port {wanted} ist belegt. Die OpenKNX Suite läuft stattdessen auf Port {port} (http://127.0.0.1:{port}/).'), { wanted, port });
}

export function startupErrorText(lang, detail, logFile, error = null) {
  const newer = dataNewerText((text, params) => tr(lang, text, params), error);
  if (newer) return newer;
  return `${tr(lang, N_('Die OpenKNX Suite konnte nicht starten: {detail}'), { detail })}\n\n${tr(lang, N_('Protokoll: {file}'), { file: logFile })}`;
}

export function crashText(lang, error, logFile) {
  return `${tr(lang, N_('Unerwarteter Fehler: {detail}'), { detail: error?.message ?? String(error) })}\n\n${tr(lang, N_('Das Programm wird beendet.'))} ${tr(lang, N_('Protokoll: {file}'), { file: logFile })}`;
}

export function installFailedText(lang, code) {
  const reasons = {
    'not-writable': N_('Die Programmdatei oder ihr Ordner kann nicht beschrieben werden.'),
    checksum: N_('Die heruntergeladene Datei ist nicht in Ordnung.'),
    'auth-cancelled': N_('Die Anmeldung als Administrator wurde abgebrochen. Die bisherige Version bleibt.'),
    'auth-failed': N_('Die Anmeldung als Administrator ist fehlgeschlagen. Die bisherige Version bleibt.'),
    'package-locked': N_('Die Paketverwaltung ist gerade belegt. Versuche es später erneut.'),
  };
  const reason = tr(lang, reasons[code] ?? N_('Die Installation ist fehlgeschlagen.'));
  return `${tr(lang, N_('Das Update konnte nicht installiert werden.'))} ${reason}\n\n${tr(lang, N_('Die OpenKNX Suite wird neu gestartet.'))}`;
}

export const installRunningText = (lang) => tr(lang, N_('Das Update wird gerade installiert, die Suite startet danach von selbst.'));

export const alreadyRunningText = (lang) => tr(lang, N_('Es läuft bereits eine OpenKNX Suite.'));

export function unloadQuestion(lang) {
  return {
    message: tr(lang, N_('Änderungen werden noch gespeichert. Trotzdem schließen?')),
    detail: tr(lang, N_('Beim Schließen können die letzten Änderungen verloren gehen.')),
    close: tr(lang, N_('Schließen')),
    cancel: tr(lang, N_('Abbrechen')),
  };
}

export const translator = (lang) => (text, params) => tr(lang, text, params);

const OPEN_TEXT = { editor: N_('Editor öffnen'), devices: N_('Gerätemanager öffnen'), virtual: N_('Virtual öffnen') };

const ANOTHER_WINDOW = N_('Weiteres Fenster öffnen');

const newEditorAction = () => ({ id: 'new-editor', name: tr('de', ANOTHER_WINDOW), names: { en: tr('en', ANOTHER_WINDOW) }, args: [NEW_EDITOR_ARG] });

export function desktopActions() {
  return TOOL_WINDOWS.map((tool) => ({ id: tool, name: tr('de', OPEN_TEXT[tool]), names: { en: tr('en', OPEN_TEXT[tool]) }, args: [`--${tool}`] }));
}

export function linuxWindowId(name, { platform = process.platform, isPackaged = false } = {}) {
  if (platform !== 'linux' || !isPackaged) return null;
  return windowAppId(name);
}

const ENTRY_COMMENT = { start: N_('Editor, Gerätemanager und Virtual in einem Programm'), devices: N_('Verwaltung der OpenKNX-Geräte') };

export function linuxEntries() {
  return WINDOW_NAMES.map((name) => ({
    id: windowAppId(name), name: toolTitle(name, 'de'), names: { en: toolTitle(name, 'en') },
    ...(ENTRY_COMMENT[name] ? { comment: tr('de', ENTRY_COMMENT[name]), comments: { en: tr('en', ENTRY_COMMENT[name]) } } : {}),
    ...(name === 'start' ? { actions: desktopActions() } : { args: [`--${name}`] }),
    ...(name === 'editor' ? { actions: [newEditorAction()] } : {}),
    window: name,
  }));
}

export function userTasks({ exe, lang, iconOf }) {
  return TOOL_WINDOWS.map((tool) => ({ program: exe, arguments: `--${tool}`, iconPath: iconOf(tool), iconIndex: 0, title: tr(lang, OPEN_TEXT[tool]), description: toolTitle(tool, lang) }));
}

export function editorTasks({ exe, lang, iconOf }) {
  return [{ program: exe, arguments: NEW_EDITOR_ARG, iconPath: iconOf('editor'), iconIndex: 0, title: tr(lang, ANOTHER_WINDOW), description: toolTitle('editor', lang) }];
}

export function writeEditorTasks(app, tasks, log = () => {}) {
  try {
    app.setAppUserModelId(windowAppId('editor'));
    if (!app.setUserTasks(tasks)) log('Sprungliste des Editors nicht geschrieben');
  } catch (e) {
    log('Sprungliste des Editors:', e);
  } finally {
    app.setAppUserModelId(APP_ID);
  }
}

export function windowAppDetails({ name, exe, iconPath, lang, platform = process.platform }) {
  if (platform !== 'win32') return null;
  const tool = name !== 'start';
  return {
    appId: windowAppId(name),
    appIconPath: iconPath, appIconIndex: 0,
    relaunchCommand: tool ? `"${exe}" --${name}` : `"${exe}"`,
    relaunchDisplayName: toolTitle(name, lang),
  };
}

export const serverFlashOnly = ({ flashing, pageSerial }) => flashing > 0 && !pageSerial;

export function closeWhileFlashingPrompt(lang) {
  const prompt = quitWhileFlashingPrompt(lang);
  return {
    ...prompt, buttons: [prompt.buttons[0], tr(lang, N_('Trotzdem schließen'))],
    detail: tr(lang, N_('Wird das Fenster jetzt geschlossen, bricht der Vorgang ab. Das Gerät läuft danach unter Umständen nicht mehr, bis die Firmware erneut aufgespielt ist.')),
  };
}

export function trayIconFile(resourcesPath, platform) {
  const name = platform === 'win32' ? 'icon.ico' : platform === 'darwin' ? 'trayTemplate.png' : 'icon.png';
  return path.join(resourcePaths(resourcesPath).tools, 'tray', name);
}

export function trayModel(lang, { flashing = false, port = null } = {}) {
  const states = [
    ...(port ? [tr(lang, N_('Port {port} belegt, erreichbar über {actual}'), { port: port.wanted, actual: port.actual })] : []),
    ...(flashing ? [tr(lang, N_('Firmware wird aufgespielt'))] : []),
  ];
  return {
    tooltip: [APP_NAME, ...states].join(' – '), states,
    open: WINDOW_NAMES.map((name) => ({ name, label: name === 'start' ? tr(lang, N_('Startseite öffnen')) : tr(lang, OPEN_TEXT[name]) })),
    quit: tr(lang, N_('Beenden')),
  };
}

const QUIT_LATER = {
  win32: N_('Beenden geht später auch über das Symbol neben der Uhr.'),
  darwin: N_('Beenden geht später auch über das Symbol in der Menüleiste.'),
  linux: N_('Beenden geht später auch über das Symbol im Infobereich.'),
};
const REOPEN = N_('Wird die OpenKNX Suite erneut gestartet, öffnet sich wieder ein Fenster.');

export function backgroundHint(lang, { platform, tray, network = false, flashing = false }) {
  const buttons = { keep: tr(lang, N_('Weiterlaufen')), quit: tr(lang, N_('Beenden')) };
  const t = (text) => tr(lang, text);
  const text = (message, ...lines) => ({ message: t(message), detail: lines.filter(Boolean).join('\n\n') });
  const firmware = flashing && t(N_('Firmware wird noch aufgespielt.'));
  if (tray) {
    const later = t(QUIT_LATER[platform] ?? QUIT_LATER.linux);
    const lines = network ? [t(N_('Der Netzwerkzugriff ist eingeschaltet. Andere Geräte können die OpenKNX Suite erreichen, solange sie läuft.')), later]
      : [`${flashing ? t(N_('Die OpenKNX Suite kann ohne Fenster weiterlaufen.')) : t(N_('Sie kann ohne Fenster weiterlaufen.'))} ${later}`];
    return { ...text(N_('Die OpenKNX Suite ganz beenden?'), firmware, ...lines), ...buttons, cancelId: 0 };
  }
  return {
    ...text(N_('Soll die OpenKNX Suite ohne Fenster weiterlaufen?'), firmware,
      network ? t(N_('Der Netzwerkzugriff ist eingeschaltet, aber der Desktop zeigt kein Symbol für die OpenKNX Suite an.')) : t(N_('Der Desktop zeigt kein Symbol für die OpenKNX Suite an.')),
      t(REOPEN), t(N_('Zum Beenden dann das letzte Fenster wieder schließen und hier „Beenden“ wählen.'))),
    ...buttons, cancelId: 1,
  };
}
