import { StringDecoder } from 'node:string_decoder';

export function superviseApps({ apps, spawn, out = (t) => console.log(t), err = (t) => console.error(t), graceMs = 28000, timers = { setTimeout, clearTimeout }, onStop = () => {} }) {
  const alive = new Map();
  let exitCode = 0;
  let stopping = false;
  let killTimer = null;
  let settle;
  const done = new Promise((resolve) => { settle = resolve; });

  const finish = () => { if (!alive.size) { if (killTimer) timers.clearTimeout(killTimer); settle(exitCode); } };

  function stop(reason) {
    if (stopping) return;
    stopping = true;
    try { onStop(); } catch { }
    if (reason) out(`Stopping all tools (${reason}) …`);
    for (const child of alive.values()) { try { child.kill('SIGTERM'); } catch { } }
    if (alive.size) {
      killTimer = timers.setTimeout(() => { for (const [name, child] of alive) { err(`[${name}] did not stop in time – killed`); exitCode ||= 1; try { child.kill('SIGKILL'); } catch { } } }, graceMs);
      killTimer?.unref?.();
    }
    finish();
  }

  function pipe(stream, name, write) {
    if (!stream) return;
    let rest = '';
    const decoder = new StringDecoder('utf8');
    stream.on('data', (chunk) => {
      rest += typeof chunk === 'string' ? chunk : decoder.write(chunk);
      const lines = rest.split(/\r?\n/);
      rest = lines.pop();
      for (const l of lines) write(`[${name}] ${l}`);
    });
    stream.on('end', () => { rest += decoder.end(); if (rest) write(`[${name}] ${rest}`); rest = ''; });
  }

  for (const app of apps) {
    if (stopping) break;
    let child;
    try { child = spawn(app); } catch (e) {
      err(`[${app.name}] could not start: ${e?.message ?? e}`);
      exitCode ||= 1;
      stop();
      continue;
    }
    alive.set(app.name, child);
    pipe(child.stdout, app.name, out);
    pipe(child.stderr, app.name, err);
    child.on('error', (e) => {
      err(`[${app.name}] error: ${e?.message ?? e}`);
      if (alive.delete(app.name)) { if (!stopping) { exitCode ||= 1; stop(); } else finish(); }
    });
    let ended = null;
    child.on('exit', (code, signal) => { ended = { code, signal }; });
    child.on('close', (code, signal) => {
      if (!alive.delete(app.name)) return;
      const { code: c, signal: sig } = ended ?? { code, signal };
      if (!stopping) {
        err(`[${app.name}] ended unexpectedly (${sig ? `signal ${sig}` : `exit code ${c}`})`);
        exitCode = c || 1;
        stop('a tool ended');
      } else {
        if (c) exitCode ||= c;
        finish();
      }
    });
  }
  finish();
  const fail = (code, reason) => { exitCode ||= code || 1; stop(reason); };
  return { done, stop, fail, running: () => [...alive.keys()] };
}
