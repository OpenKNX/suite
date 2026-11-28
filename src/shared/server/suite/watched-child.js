import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

export function watchedChild({ watch, root, file, args = [], env, watchPaths, graceMs = 26000 }) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  let ended = false;
  let stopping = false;
  const watcher = watch({
    cwd: root, pfade: watchPaths, kind: [file, ...args], env, stdio: ['ignore', 'pipe', 'pipe'], stoppFristMs: graceMs,
    log: (m) => child.stdout.write(`${m}\n`),
    onStart: (p) => { p.stdout?.pipe(child.stdout, { end: false }); p.stderr?.pipe(child.stderr, { end: false }); },
  });
  const finish = () => {
    if (ended) return;
    ended = true;
    child.stdout.end();
    child.stderr.end();
    setImmediate(() => { child.emit('exit', 0, null); child.emit('close', 0, null); });
  };
  child.kill = (signal) => {
    if (ended) return true;
    if (signal === 'SIGKILL') { try { watcher.hart?.(); } catch { } return true; }
    if (stopping) return true;
    stopping = true;
    Promise.resolve(watcher.stoppe(graceMs)).catch(() => {}).finally(finish);
    return true;
  };
  child.watcher = watcher;
  return child;
}
