import { Readable } from 'node:stream';

export function internalRequest(route, path, { body, raw, method = 'POST', headers = {} } = {}) {
  const data = raw ?? (body === undefined ? null : Buffer.from(JSON.stringify(body)));
  const req = Readable.from(data === null ? [] : [data]);
  Object.assign(req, { method, url: path, headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...headers }, socket: {} });
  return new Promise((resolve, reject) => {
    let status = 200;
    const res = {
      headersSent: false, writableEnded: false,
      setHeader() {}, on() {}, off() {},
      writeHead(s) { status = s; this.headersSent = true; },
      end(out) {
        this.writableEnded = true;
        let parsed = null;
        try { parsed = out ? JSON.parse(String(out)) : null; } catch { parsed = null; }
        resolve({ status, data: parsed });
      },
    };
    try {
      if (!route(req, res, new URL(path, 'http://internal'))) reject(new Error(`no route for ${path}`));
    } catch (e) { reject(e); }
  });
}
