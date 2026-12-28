import { execFile } from 'node:child_process';

const NAME = 'org.kde.StatusNotifierWatcher';
const OBJECT = '/StatusNotifierWatcher';
const PROPERTY = 'IsStatusNotifierHostRegistered';
const PROGRAMS = [
  ['gdbus', ['call', '--session', '--timeout', '2', '--dest', NAME, '--object-path', OBJECT, '--method', 'org.freedesktop.DBus.Properties.Get', NAME, PROPERTY]],
  ['dbus-send', ['--session', '--print-reply', '--reply-timeout=2000', `--dest=${NAME}`, OBJECT, 'org.freedesktop.DBus.Properties.Get', `string:${NAME}`, `string:${PROPERTY}`]],
  ['busctl', ['--user', '--timeout=2', 'get-property', NAME, OBJECT, NAME, PROPERTY]],
];

export function trayHostPresent({ platform = process.platform, run = execFile } = {}) {
  if (platform !== 'linux') return true;
  const query = ([program, ...rest]) => new Promise((resolve) => {
    if (!program) { resolve(false); return; }
    run(program[0], program[1], { timeout: 3000 }, (err, stdout) => {
      if (err?.code === 'ENOENT') resolve(query(rest));
      else resolve(!err && /\btrue\b/.test(String(stdout)));
    });
  });
  return query(PROGRAMS);
}
