export const DISCARD_MAX_BYTES = 32 * 1024 * 1024;
export const DISCARD_MAX_MS = 10_000;

const announcesBody = (headers = {}) => Number(headers['content-length']) > 0 || headers['transfer-encoding'] !== undefined;

export function discardBody(req, done, { maxBytes = DISCARD_MAX_BYTES, maxMs = DISCARD_MAX_MS } = {}) {
  if (req.complete || req.destroyed || !announcesBody(req.headers)) { done(); return; }
  let seen = 0;
  const finish = () => {
    clearTimeout(timer);
    req.off('data', count);
    for (const ev of ['end', 'close', 'error']) req.off(ev, finish);
    req.on('error', () => {});
    done();
  };
  const count = (c) => { seen += c.length; if (seen > maxBytes) finish(); };
  const timer = setTimeout(finish, maxMs);
  timer.unref?.();
  for (const ev of ['end', 'close', 'error']) req.on(ev, finish);
  req.on('data', count);
  req.resume();
}
