import crypto from 'node:crypto';
import { fmtBytes } from '../../core/format.js';
import { ToolError } from './protocol.js';
import { discardBody } from '../suite/discard-body.js';

export const TEMPFILE_MAX = 64 * 1024 * 1024;
export const TEMPFILE_TOTAL_MAX = 256 * 1024 * 1024;
export const TEMPFILE_COUNT_MAX = 64;
export const TEMPFILE_PER_TOKEN = 32;
export const ADDRESS_MS = 10 * 60 * 1000;
export const KEEP_MS = 24 * 60 * 60 * 1000;
export const UPLOAD_MS = 20 * 60 * 1000;
export const UPLOADS_PARALLEL = 3;
export const DOWNLOAD_TRIES = 3;
export const NAME_MAX = 120;
const REDACTED_KEEP = 256;

const UNKNOWN = 'Unknown or expired tempfile_id (see tempfile_list).';
const FULL = 'The temporary storage is full; see tempfile_list and delete a file with tempfile_delete, or wait until one expires.';
const hashOf = (data) => crypto.createHash('sha256').update(data).digest('hex');
const refused = (text) => new ToolError(text);

export function tempfileName(name) {
  const s = String(name ?? '');
  if (!s || s.length > NAME_MAX || s === '.' || s === '..' || /[\\/]|[\p{Cc}\p{Cf}]/u.test(s)) throw refused(`Invalid file_name: give only a file name (no path, no control characters, at most ${NAME_MAX} characters).`);
  return s;
}

export function createTempFiles({ enabled = () => false, hasToken = null, now = () => Date.now(), random = crypto.randomBytes, limits = {} } = {}) {
  const L = { file: TEMPFILE_MAX, total: TEMPFILE_TOTAL_MAX, count: TEMPFILE_COUNT_MAX, perToken: TEMPFILE_PER_TOKEN, addressMs: ADDRESS_MS, keepMs: KEEP_MS, uploadMs: UPLOAD_MS, parallel: UPLOADS_PARALLEL, tries: DOWNLOAD_TRIES, ...limits };
  const entries = new Map();
  const redacted = new Set();
  let receiving = 0;
  let timer = null;

  const digest = (secret) => crypto.createHash('sha256').update(String(secret)).digest();
  const newSecret = () => Buffer.from(random(32)).toString('base64url');
  const inUse = (e) => e.held || e.downloads > 0 || e.receiving || e.state === 'loading';

  function allowed(e) {
    try {
      if (enabled() !== true) return false;
      if (e.token !== null && hasToken && !hasToken(e.token)) return false;
      return e.keep ? e.keep() === true : true;
    } catch { return false; }
  }
  function drop(e) {
    entries.delete(e.id);
    e.data = null; e.ticket = null; e.gone = true; e.watch = null;
  }
  function prune() {
    const t = now();
    for (const e of [...entries.values()]) {
      if (e.watch) {
        let ok;
        try { ok = e.watch(); } catch { ok = false; }
        if (ok !== undefined) { e.watch = null; e.held = false; if (ok) { drop(e); continue; } }
      }
      if (!allowed(e) || (!inUse(e) && e.expiresAt <= t)) { drop(e); continue; }
      if (e.ticket && e.ticket.expiresAt <= t && !e.receiving) e.ticket = null;
    }
    if (!entries.size && timer) { clearInterval(timer); timer = null; }
  }
  function arm() {
    if (timer) return;
    timer = setInterval(() => { try { prune(); } catch { } }, 1000);
    timer.unref?.();
  }

  const stateOf = (e) => (e.state === 'waiting' ? 'waiting_for_upload' : e.state === 'loading' ? 'loading' : e.held || e.downloads > 0 ? 'in_use' : 'ready');
  const view = (e) => ({
    tempfile_id: e.id, file_name: e.name, size: e.size, sha256: e.sha256, origin: e.origin.kind,
    ...(e.origin.device !== undefined && { device: e.origin.device }), ...(e.origin.path !== undefined && { path: e.origin.path }),
    ...(e.redacted && { redacted: true }), state: stateOf(e), expires_at: new Date(e.expiresAt).toISOString(),
  });

  function create(token, props) {
    prune();
    const all = [...entries.values()];
    if (all.length >= L.count || all.filter((e) => e.token === token).length >= L.perToken) throw refused(FULL);
    const e = { id: `tf_${Buffer.from(random(9)).toString('base64url')}`, token, created: now(), data: null, ticket: null, held: false, downloads: 0, receiving: false, received: 0, watch: null, keep: null, gone: false, redacted: false, ...props };
    if (!allowed(e)) throw refused('The temporary storage is not available: no tool is allowed for MCP.');
    entries.set(e.id, e);
    arm();
    return e;
  }
  const used = () => [...entries.values()].reduce((n, e) => n + (e.data?.length ?? e.received ?? 0), 0);
  const roomFor = (size) => {
    if (size > L.file) throw refused(`The file is too large (at most ${fmtBytes(L.file, 'en-US', { bytes: true })}).`);
    if (used() + size > L.total) throw refused(FULL);
  };

  function own(token, id) {
    prune();
    const e = entries.get(String(id));
    if (!e || e.token !== token) throw refused(UNKNOWN);
    return e;
  }
  function ready(token, id) {
    const e = own(token, id);
    if (e.state === 'waiting') throw refused('Nothing has been uploaded for this tempfile_id yet.');
    if (e.state === 'loading') throw refused('This file is still being read (see tempfile_list).');
    return e;
  }
  const content = (e) => ({ id: e.id, name: e.name, size: e.size, sha256: e.sha256, origin: e.origin.kind, redacted: e.redacted, data: e.data });

  function setData(e, data, isRedacted) {
    e.data = data; e.size = data.length; e.sha256 = hashOf(data); e.state = 'ready'; e.expiresAt = e.created + L.keepMs; e.redacted = isRedacted;
    if (isRedacted) { redacted.add(e.sha256); if (redacted.size > REDACTED_KEEP) redacted.delete(redacted.values().next().value); }
  }

  const send = (res, status, body, extra = {}) => {
    if (res.headersSent || res.destroyed) { res.destroy(); return; }
    const text = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': String(Buffer.byteLength(text)), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...extra });
    res.end(text);
  };
  const reject = (req, res, status, error, extra) => discardBody(req, () => send(res, status, { error }, extra));

  function receive(e, ticket, req, res) {
    if (req.method !== 'PUT') return reject(req, res, 405, 'Method Not Allowed', { Allow: 'PUT' });
    if (e.receiving) return reject(req, res, 409, 'An upload to this address is already running.');
    if (receiving >= L.parallel) return reject(req, res, 503, 'Too many uploads at once, try again in a moment.', { 'Retry-After': '5' });
    const announced = e.size;
    const declared = req.headers['content-length'] === undefined ? null : Number(req.headers['content-length']);
    if (declared !== null && declared !== announced) return reject(req, res, declared > announced ? 413 : 400, 'The size differs from the announced size.', { Connection: 'close' });
    e.receiving = true;
    receiving += 1;
    let chunks = [];
    let size = 0;
    let done = false;
    const finish = () => { if (done) return false; done = true; clearTimeout(deadline); e.receiving = false; e.received = 0; receiving -= 1; return true; };
    const abort = (status, error) => { if (!finish()) return; chunks = []; send(res, status, { error }, { Connection: 'close' }); req.resume(); };
    const deadline = setTimeout(() => { abort(408, 'The upload took too long.'); req.destroy(); }, L.uploadMs);
    deadline.unref?.();
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > announced) { abort(413, 'More data than announced.'); return; }
      e.received = size;
      if (used() > L.total) { abort(507, FULL); return; }
      chunks.push(c);
    });
    req.on('error', () => { if (finish()) res.destroy(); });
    req.on('close', () => { if (!req.complete && finish()) chunks = []; });
    req.on('end', () => {
      if (!finish()) return undefined;
      prune();
      if (e.gone || e.ticket !== ticket) return send(res, 404, { error: 'Unknown or expired address.' });
      const data = Buffer.concat(chunks);
      chunks = [];
      if (data.length !== announced) return send(res, 400, { error: 'The size differs from the announced size.' });
      if (hashOf(data) !== e.sha256) return send(res, 422, { error: 'The SHA-256 differs from the announced one; nothing was stored.' });
      e.ticket = null;
      setData(e, data, redacted.has(e.sha256));
      return send(res, 200, { ok: true, tempfile_id: e.id, size: e.size, sha256: e.sha256 });
    });
    return undefined;
  }

  function deliver(e, ticket, req, res) {
    if (req.method !== 'GET') return reject(req, res, 405, 'Method Not Allowed', { Allow: 'GET' });
    ticket.tries += 1;
    if (ticket.tries >= L.tries) e.ticket = null;
    e.downloads += 1;
    let open = true;
    const end = () => { if (open) { open = false; e.downloads -= 1; } };
    res.on('finish', () => { if (e.ticket === ticket) e.ticket = null; end(); });
    res.on('close', end);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream', 'Content-Length': String(e.data.length), 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(e.name)}`,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    });
    res.end(e.data);
    return undefined;
  }

  return {
    announce(token, { name, size, sha256 }) {
      const clean = tempfileName(name);
      prune();
      roomFor(size);
      const at = now() + L.addressMs;
      const e = create(token, { name: clean, size, sha256: sha256.toLowerCase(), origin: { kind: 'upload' }, state: 'waiting', expiresAt: at });
      const secret = newSecret();
      e.ticket = { hash: digest(secret), expiresAt: at, tries: 0, up: true };
      return { entry: view(e), secret };
    },
    reserve(token, { name, origin, keep = null }) {
      const clean = String(name ?? '').replace(/[\p{Cc}\p{Cf}\\/]/gu, '').slice(0, NAME_MAX) || 'file';
      const e = create(token, { name: clean, size: null, sha256: null, origin, keep, state: 'loading', expiresAt: now() + L.keepMs });
      return {
        id: e.id,
        fill(data, { redacted: isRedacted = false } = {}) {
          prune();
          if (e.gone) throw refused('The temporary file was discarded.');
          try { roomFor(data.length); } catch (err) { drop(e); throw err; }
          setData(e, data, isRedacted);
          return view(e);
        },
        fail() { drop(e); },
      };
    },
    ticket(token, id) {
      const e = ready(token, id);
      const secret = newSecret();
      e.ticket = { hash: digest(secret), expiresAt: now() + L.addressMs, tries: 0, up: false };
      return { entry: view(e), secret, expiresAt: new Date(e.ticket.expiresAt).toISOString() };
    },
    list(token) { prune(); return [...entries.values()].filter((e) => e.token === token).map(view); },
    get: (token, id) => content(ready(token, id)),
    hold(token, id) {
      const e = ready(token, id);
      if (e.held) throw refused('This temporary file is in use by a running operation.');
      e.held = true;
      return {
        ...content(e),
        release() { e.held = false; },
        done() { drop(e); },
        watch(fn) { e.watch = fn; arm(); },
      };
    },
    remove(token, id) {
      const e = own(token, id);
      if (inUse(e)) throw refused('This temporary file is in use and cannot be deleted now.');
      drop(e);
    },
    wasRedacted: (sha256) => redacted.has(sha256),
    claim(secret) {
      prune();
      const given = digest(secret);
      let hit = null;
      for (const e of entries.values()) if (e.ticket && crypto.timingSafeEqual(e.ticket.hash, given)) hit = e;
      if (!hit) return null;
      const ticket = hit.ticket;
      return { serve: (req, res) => (ticket.up ? receive(hit, ticket, req, res) : deliver(hit, ticket, req, res)) };
    },
    prune,
    close() { if (timer) clearInterval(timer); timer = null; entries.clear(); },
  };
}
