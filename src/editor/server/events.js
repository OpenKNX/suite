
import crypto from 'node:crypto';

export function createEvents({ boot, dev = false, pingMs = 20000 } = {}) {
  const clients = new Map();
  const byId = new Map();
  const closeListeners = [];
  let closed = false;
  let timer = null;
  let rev = 0;

  const ping = () => { for (const res of clients.keys()) res.write(': ping\n\n'); };
  const startTimer = () => {
    if (timer) return;
    timer = setInterval(ping, pingMs);
    timer.unref?.();
  };
  const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };

  const frame = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  const drop = (res) => {
    const id = clients.get(res);
    if (id === undefined) return;
    clients.delete(res);
    byId.delete(id);
    for (const fn of closeListeners) fn(id);
    if (!clients.size) stopTimer();
  };

  return {
    route(req, res) {
      if (closed) return res.status(503).end();
      res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      const client = crypto.randomBytes(16).toString('base64url');
      res.write(frame('hello', { boot, dev: !!dev, rev, client }));
      clients.set(res, client);
      byId.set(client, res);
      startTimer();
      res.on('close', () => drop(res));
    },
    send(type, data = {}) {
      if (type === 'reload') rev++;
      const text = frame(type, data);
      for (const res of clients.keys()) res.write(text);
    },
    sendTo(client, type, data = {}) {
      const res = byId.get(client);
      res?.write(frame(type, data));
      return !!res;
    },
    has: (client) => byId.has(client),
    onClose(fn) { closeListeners.push(fn); },
    closeAll() {
      closed = true;
      stopTimer();
      for (const res of [...clients.keys()]) { res.end(); drop(res); }
    },
    get size() { return clients.size; },
  };
}
