import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { quoteExecArg } from '../../shared/desktop-kit/linux-desktop-entry.mjs';
import { writeFileAtomicDurable } from '../../shared/server/durable-write.js';
import { APP_ID, APP_NAME, BACKGROUND_ARG } from './launch.mjs';

export const RUN_NAME = APP_ID;
const LINUX_FILE = `${APP_ID}.desktop`;
const PLATFORM_OF = { installer: 'win32', deb: 'linux', rpm: 'linux', mac: 'darwin' };

export class AutostartError extends Error {
  constructor(code, message) { super(message); this.name = 'AutostartError'; this.code = code; }
}

export function linuxAutostartFile({ env = process.env, home = os.homedir() } = {}) {
  const config = env.XDG_CONFIG_HOME && path.posix.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.posix.join(home, '.config');
  return path.posix.join(config, 'autostart', LINUX_FILE);
}

export function linuxAutostartText(exe) {
  return `${[
    '[Desktop Entry]', 'Type=Application', `Name=${APP_NAME}`, `Exec=${quoteExecArg(exe)} ${BACKGROUND_ARG}`, `TryExec=${exe.replace(/\\/g, '\\\\')}`, `Icon=${APP_ID}`, 'Terminal=false', 'X-GNOME-Autostart-enabled=true',
  ].join('\n')}\n`;
}

export function linuxEntryActive(text) {
  const values = {};
  let group = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) { group = line; continue; }
    const m = group === '[Desktop Entry]' && /^([A-Za-z0-9-]+)\s*=\s*(.*)$/.exec(line);
    if (m) values[m[1]] = m[2];
  }
  return values.Exec !== undefined && values.Hidden !== 'true' && values['X-GNOME-Autostart-enabled'] !== 'false';
}

function windowsEntry({ app, exe }) {
  const args = [BACKGROUND_ARG];
  return {
    state: () => ({ enabled: (app.getLoginItemSettings({ path: exe, args }).launchItems ?? []).some((i) => i.name === RUN_NAME && i.scope === 'user' && i.enabled) }),
    set: (on) => app.setLoginItemSettings({ openAtLogin: on, name: RUN_NAME, path: exe, args, enabled: true }),
  };
}

function linuxEntry({ exe, env, home, fsApi }) {
  const file = linuxAutostartFile({ env, home });
  return {
    state() {
      try { return { enabled: linuxEntryActive(fsApi.readFileSync(file, 'utf8')) }; } catch (e) {
        if (e?.code === 'ENOENT') return { enabled: false };
        throw e;
      }
    },
    set(on) {
      if (on) writeFileAtomicDurable(file, linuxAutostartText(exe), { fsImpl: fsApi });
      else fsApi.rmSync(file, { force: true });
    },
  };
}

function macEntry({ app }) {
  return {
    state() {
      const { status } = app.getLoginItemSettings();
      const hint = !app.isInApplicationsFolder() ? 'applications-folder' : status === 'requires-approval' ? status : null;
      return { enabled: status === 'enabled', ...(hint ? { hint } : {}) };
    },
    set(on) {
      if (on && !app.isInApplicationsFolder()) throw new AutostartError('applications-folder', 'App liegt nicht im Ordner „Programme“');
      app.setLoginItemSettings({ openAtLogin: on });
    },
  };
}

const ENTRIES = { win32: windowsEntry, linux: linuxEntry, darwin: macEntry };

export function createAutostart({ distribution, customData = false, app, exe, platform = process.platform, env = process.env, home = os.homedir(), fsApi = fs, log = () => {} }) {
  const supported = !customData && Object.hasOwn(PLATFORM_OF, distribution ?? '') && PLATFORM_OF[distribution] === platform;
  const entry = supported ? ENTRIES[platform]({ app, exe, env, home, fsApi }) : null;
  const state = () => entry?.state() ?? null;
  function enabled() {
    try { return state()?.enabled === true; } catch (e) { log(`Autostart lesen: ${e?.message ?? e}`); return false; }
  }
  return {
    state,
    enabled,
    set(on) {
      if (!entry) throw new AutostartError('unsupported', 'Autostart nicht unterstützt');
      entry.set(on);
      const now = entry.state();
      if (now.enabled !== on && !(on && now.hint === 'requires-approval')) throw new AutostartError('not-applied', 'Das System hat die Änderung nicht übernommen');
      log(`Autostart ${on ? 'ein' : 'aus'}geschaltet${now.hint ? ` (${now.hint})` : ''}`);
      return now;
    },
    openedAtLogin: () => entry !== null && platform === 'darwin' && enabled() && app.getLoginItemSettings().wasOpenedAtLogin === true,
  };
}
