import fs from 'node:fs';
import path from 'node:path';
import { DATA_FORMAT, dataLayout } from '../repo/data-layout.mjs';
import { renameRetrySync } from './rename-retry.mjs';
import { lockHeld, processAlive } from './profile-lock.js';

export const SERVER_LOG_NAME = 'server.log';
const OLD_SERVER_LOG_NAME = 'suite.log';

const pathFor = (p) => (/^[A-Za-z]:|\\/.test(p) ? path.win32 : path.posix);

export function suiteAreaPlaces(root, legacy = false) {
  const P = pathFor(root);
  if (legacy) {
    const old = P.join(root, 'suite');
    const d = P.join(old, 'desktop');
    const logsDir = P.join(old, 'logs');
    return {
      legacy: true, home: old, browser: P.join(d, 'browser'), window: P.join(d, 'window.json'), themeDir: d, update: P.join(d, 'update'),
      sessions: P.join(old, 'sessions.json'), updateCheck: P.join(old, 'update-check.json'), updateInstall: P.join(old, 'update-install.json'),
      logsDir, log: P.join(logsDir, OLD_SERVER_LOG_NAME),
    };
  }
  const l = dataLayout(root);
  return {
    legacy: false, home: l.shared.dir, browser: l.shared.desktop.browser, window: l.shared.desktop.window, themeDir: P.dirname(l.shared.theme), update: l.shared.desktop.update,
    sessions: l.shared.sessions, updateCheck: l.shared.updateCheck, updateInstall: l.shared.updateInstall,
    logsDir: l.logs.dir, log: l.logs.server,
  };
}

function isNewer(root, fsImpl) {
  try { return JSON.parse(fsImpl.readFileSync(dataLayout(root).version, 'utf8')).format > DATA_FORMAT; } catch { return false; }
}

function mover(fsImpl, log) {
  const rename = renameRetrySync(fsImpl.renameSync.bind(fsImpl));
  const names = (dir) => { try { return fsImpl.readdirSync(dir); } catch { return []; } };
  const move = (from, to) => {
    try {
      if (!fsImpl.existsSync(from) || fsImpl.existsSync(to)) return false;
      fsImpl.mkdirSync(pathFor(to).dirname(to), { recursive: true });
      rename(from, to);
      log(`Data folder: moved ${from} to ${to}`);
      return true;
    } catch (e) {
      log(`Warning: ${from} cannot be moved to ${to} (${e?.code ?? e?.message ?? e}) – it stays where it is`);
      return false;
    }
  };
  const moveMatching = (from, to, pattern, newName = (n) => n) => {
    for (const n of names(from)) if (pattern.test(n)) move(pathFor(from).join(from, n), pathFor(to).join(to, newName(n)));
  };
  const removeEmpty = (dir) => { try { fsImpl.rmdirSync(dir); } catch { } };
  return { move, moveMatching, removeEmpty };
}

const TOOL_LOGS = {
  editor: [[['editor', 'logs'], 'editor'], [['editor', 'logs'], 'telegram']],
  devices: [[['devices', 'logs'], 'devices'], [['devices'], 'flash']],
  virtual: [[['virtual', 'logs'], 'virtual']],
};

function moveToolLogs(root, programs, m) {
  const P = pathFor(root);
  const logs = dataLayout(root).logs.dir;
  for (const program of programs) {
    for (const [parts, name] of TOOL_LOGS[program] ?? []) m.moveMatching(P.join(root, ...parts), logs, new RegExp(`^${name}\\.log(\\.\\d+)?$`));
    m.removeEmpty(P.join(root, program, 'logs'));
  }
}

export function takeOverToolLogs({ root, programs = Object.keys(TOOL_LOGS), fsImpl = fs, log = () => {} }) {
  try {
    if (!isNewer(root, fsImpl)) moveToolLogs(root, programs, mover(fsImpl, log));
  } catch (e) { log(`Warning: old log files cannot be moved (${e?.message ?? e})`); }
}

export function takeOverSuiteData({ root, platform = process.platform, fsImpl = fs, isAlive = processAlive, log = () => {} }) {
  const to = suiteAreaPlaces(root);
  try {
    if (isNewer(root, fsImpl)) return to;
    const m = mover(fsImpl, log);
    const from = suiteAreaPlaces(root, true);
    const P = pathFor(root);
    const oldDesktop = P.dirname(from.window);
    if (fsImpl.existsSync(from.home)) {
      if (fsImpl.existsSync(from.browser)) {
        const running = lockHeld(from.browser, { platform, fsImpl, isAlive });
        if (running || (!m.move(from.browser, to.browser) && !fsImpl.existsSync(to.browser))) {
          log(`Data folder: the previous version seems to be running – ${from.home} is used for this start`);
          return from;
        }
      }
      const desktop = P.dirname(to.window);
      m.move(from.window, to.window);
      m.moveMatching(oldDesktop, desktop, /^window-.+\.json$/);
      m.move(from.update, to.update);
      m.moveMatching(oldDesktop, to.themeDir, /^theme\.json(\.bak)?$/);
      m.moveMatching(from.home, P.dirname(to.sessions), /^(sessions|update-check|update-install)\.json(\.bak)?$/);
      m.moveMatching(from.logsDir, to.logsDir, /^suite\.log(\.\d+)?$/, (n) => n.replace(OLD_SERVER_LOG_NAME, SERVER_LOG_NAME));
      m.removeEmpty(from.logsDir);
      m.removeEmpty(oldDesktop);
      m.removeEmpty(from.home);
    }
    moveToolLogs(root, Object.keys(TOOL_LOGS), m);
  } catch (e) { log(`Warning: the data folder cannot be updated (${e?.message ?? e})`); }
  return to;
}
