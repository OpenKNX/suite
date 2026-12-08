import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream';
import { browserOf } from './trusted-proxy.js';
import { peerAllowed, isLoopbackPeer, addressText } from './peer-filter.js';
import { givenOf, passwordMatches } from '../access/password-gate.js';
import { GATEWAY_HEADER, forwardedProto } from '../access/gateway.js';
import { TOKEN_HEADER, COOKIE_PREFIX } from '../access/local-token.js';
import { startPage, langOfAcceptLanguage, START_PATH, START_FILES } from './start-page.js';
import { errorPage, ERROR_CSP, homeHref } from './error-page.js';
import { ALL_APPS } from './config.js';

export const SESSION_COOKIE_PREFIX = 'openknx_suite_session';
export const sessionCookieName = (port) => `${SESSION_COOKIE_PREFIX}_${port}`;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 10_000;
export const SESSIONS_PER_ADDRESS = 20;
export const SESSION_WINDOW_MS = 10 * 60 * 1000;
export const HEALTH_PATH = '/_health';
export const HEALTH_CACHE_MS = 1500;
export const AUTH_PATH = '/api/auth';
export const AUTH_BODY_MAX = 4096;
export const START_CSP = "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const START_CACHE = 'no-cache';
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'expect']);
const NEVER_HOP = new Set(['authorization', 'x-authorization', 'cookie']);
const FROM_BROWSER_DROPPED = new Set([GATEWAY_HEADER, 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-prefix', 'x-forwarded-port', 'x-forwarded-server', 'x-real-ip', 'forwarded']);
const PLAIN = { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const connectionTokens = (h) => String(h ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const listOf = (v) => (Array.isArray(v) ? v : v !== undefined ? [v] : []);

const TOOL_NAMES = ALL_APPS;

const BAD_CHAIN_TEXT = 'Bad Request: invalid X-Forwarded-For from a trusted proxy';
const REFUSED_TEXT = 'Forbidden: your address is not allowed (OPENKNX_ALLOWED_PEERS)';
function reply(res, status, body = '', extra = {}) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, { ...PLAIN, ...extra });
  res.end(res.req?.method === 'HEAD' ? undefined : body);
}

const API_PATH = /^\/(?:[a-z]+\/)?api(?:\/|$)/;
export function wantsHtml(req) {
  const p = String(req?.url ?? '').split(/[?#]/)[0].replace(/\/{2,}/g, '/');
  if (API_PATH.test(p) || p === HEALTH_PATH) return false;
  const raw = req?.headers?.accept;
  const accept = String(Array.isArray(raw) ? raw.join(',') : raw ?? '').toLowerCase();
  if (accept.trim() === '') return true;
  const types = accept.split(',').map((x) => x.split(';')[0].trim());
  if (types.includes('text/html')) return true;
  if (types.includes('application/json') || types.includes('text/event-stream')) return false;
  return types.some((x) => x === '*/*' || x === 'text/*' || x === 'application/xhtml+xml');
}
function replyError(res, status, plain, extra = {}, opts = {}) {
  const req = res.req;
  if (res.headersSent || !req || !wantsHtml(req)) return reply(res, status, plain, extra);
  let body;
  try { body = errorPage({ status, ...opts, lang: langOfAcceptLanguage(req.headers['accept-language']), home: homeHref(req.url) }); } catch { return reply(res, status, plain, extra); }
  return reply(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': ERROR_CSP, 'Referrer-Policy': 'no-referrer', Vary: 'Accept-Language, Accept', 'Content-Length': String(Buffer.byteLength(body)), ...extra });
}

export function splitSessionCookie(header, name) {
  if (typeof header !== 'string' || header === '') return { token: null, rest: header };
  let token = null;
  const session = (piece) => {
    const eq = piece.indexOf('=');
    const k = (eq >= 0 ? piece.slice(0, eq) : piece).trim();
    if (k === name) { if (eq >= 0) token ??= piece.slice(eq + 1).trim(); return true; }
    return k === SESSION_COOKIE_PREFIX || k.startsWith(`${SESSION_COOKIE_PREFIX}_`);
  };
  const rest = [];
  for (const part of header.split(';')) {
    const pieces = part.split(',');
    const kept = pieces.filter((piece) => !session(piece));
    const p = kept.length === pieces.length ? part.trim() : kept.map((piece) => piece.trim()).filter(Boolean).join(', ');
    if (p) rest.push(p);
  }
  return { token, rest: rest.length ? rest.join('; ') : null };
}

export function requestPath(url) {
  const raw = String(url ?? '');
  if (!raw.startsWith('/')) return null;
  const q = raw.search(/[?#]/);
  const p = q < 0 ? raw : raw.slice(0, q);
  const query = q < 0 ? '' : raw.slice(q).replace(/#.*$/, '');
  for (const seg of p.split('/')) {
    let d = seg;
    try { d = decodeURIComponent(seg); } catch { return null; }
    if (d === '.' || d === '..') return null;
  }
  return { path: p, query };
}

export function rewriteLocation(loc, { prefix, port, origin }) {
  if (typeof loc !== 'string' || loc === '') return loc;
  const withPrefix = (p) => (p === prefix || p.startsWith(`${prefix}/`) || p.startsWith(`${prefix}?`) ? p : `${prefix}${p}`);
  if (loc.startsWith('/') && !loc.startsWith('//')) return withPrefix(loc);
  let u;
  try { u = new URL(loc); } catch { return loc; }
  const internal = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && (u.protocol === 'http:') && Number(u.port || 80) === Number(port);
  if (!internal) return loc;
  const rest = withPrefix(`${u.pathname}${u.search}${u.hash}`);
  return origin ? `${origin}${rest}` : rest;
}

export function createGateway({ apps = [], password = '', localToken = null, restarts = false, allowedProxies = [], allowedPeers = null, publicPort = '', startDir = null, versionInfo = null, now = () => Date.now(), sessionTtlMs = SESSION_TTL_MS, sessionMaxAgeMs = SESSION_MAX_AGE_MS, maxSessions = MAX_SESSIONS, sessionsPerAddress = SESSIONS_PER_ADDRESS, sessionWindowMs = SESSION_WINDOW_MS, healthTimeoutMs = 4000, healthCacheMs = HEALTH_CACHE_MS, request = http.request, log = () => {} } = {}) {
  const pw = typeof password === 'string' ? password : '';
  const cookieName = publicPort === '' || publicPort === null || publicPort === undefined ? SESSION_COOKIE_PREFIX : sessionCookieName(publicPort);
  const byName = new Map(apps.map((a) => [a.name, a]));
  const agent = new http.Agent({ keepAlive: true });
  const sessions = new Map();
  const startCache = new Map();
  const streams = new Set();
  const issued = new Map();

  function sessionValid(token) {
    if (!pw || !token) return false;
    const key = sha(token);
    const s = sessions.get(key);
    if (s === undefined) return false;
    const t = now();
    if (t - s.last > sessionTtlMs || t - s.created > sessionMaxAgeMs) { sessions.delete(key); return false; }
    sessions.delete(key); s.last = t; sessions.set(key, s);
    return true;
  }
  function newSession() {
    const t = now();
    for (const [k, s] of sessions) { if (t - s.last > sessionTtlMs) sessions.delete(k); else break; }
    while (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value);
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(sha(token), { created: t, last: t });
    return token;
  }
  function sessionAllowed(address) {
    const t = now();
    const key = address || '';
    for (const [k, list] of issued) { if (t - list[list.length - 1] >= sessionWindowMs) issued.delete(k); else break; }
    const recent = (issued.get(key) ?? []).filter((x) => t - x < sessionWindowMs);
    if (recent.length >= sessionsPerAddress) return false;
    recent.push(t);
    issued.delete(key); issued.set(key, recent);
    while (issued.size > maxSessions) issued.delete(issued.keys().next().value);
    return true;
  }
  const proxies = Array.isArray(allowedProxies) ? allowedProxies : [];
  const clientOf = (req) => browserOf(req.socket?.remoteAddress, req.headers, proxies);
  const cookieOf = (token, https) => `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/${https ? '; Secure' : ''}`;
  const confirmed = (body) => { try { return JSON.parse(body.toString('utf8'))?.ok === true; } catch { return false; } };

  function forward(req, res, app, rest, query, client) {
    const proto = (client.trusted ? forwardedProto(req.headers) : '') || (req.socket?.encrypted ? 'https' : 'http');
    const browser = client.address;
    const drop = new Set([...HOP, ...FROM_BROWSER_DROPPED, ...connectionTokens(req.headers.connection).filter((t) => !NEVER_HOP.has(t))]);
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!drop.has(k)) headers[k] = v;
    if (localToken) delete headers[TOKEN_HEADER.toLowerCase()];
    const { token, rest: cookies } = splitSessionCookie(headers.cookie, cookieName);
    const ownCookies = cookies && localToken ? cookies.split(';').filter((c) => !c.trim().startsWith(COOKIE_PREFIX)).join(';').trim() : cookies;
    if (ownCookies) headers.cookie = ownCookies; else delete headers.cookie;
    const given = givenOf(headers);
    const own = given.length > 0;
    if (!own && sessionValid(token)) headers.authorization = `Bearer ${encodeURIComponent(pw)}`;
    const login = req.method === 'GET' && rest === AUTH_PATH && own && pw !== '';
    if (login) headers['accept-encoding'] = 'identity';
    const matches = () => given.map((g) => passwordMatches(g, pw)).includes(true);
    Object.assign(headers, { [GATEWAY_HEADER]: app.secret, 'x-forwarded-for': browser, 'x-forwarded-proto': proto, 'x-forwarded-prefix': app.prefix });
    if (!browser) delete headers['x-forwarded-for'];

    let done = false;
    const up = request({ host: '127.0.0.1', port: app.port, method: req.method, path: `${rest}${query}`, headers, agent });
    const fail = (e) => {
      if (done) return;
      done = true;
      req.unpipe(up);
      req.resume();
      if (!res.headersSent) {
        if (restarts && e?.code === 'ECONNREFUSED') replyError(res, 503, 'Service Unavailable: the tool is starting', { Connection: 'close', 'Retry-After': '2' });
        else replyError(res, 502, 'Bad Gateway: the tool does not answer', { Connection: 'close' });
      }
      else res.destroy();
    };
    const pass = (down, status, out, head) => {
      res.writeHead(status, down.statusMessage, out);
      if (/^text[/]event-stream/i.test(String(out['content-type'] ?? ''))) { streams.add(res); res.once('close', () => streams.delete(res)); }
      res.flushHeaders();
      if (head?.length) res.write(head);
      pipeline(down, res, (e) => { done = true; if (e) { down.destroy(); res.destroy(); } });
    };
    const confirmLogin = (down, status, out) => {
      const declared = Number(down.headers['content-length']);
      if (Number.isFinite(declared) && declared > AUTH_BODY_MAX) { pass(down, status, out); return; }
      const chunks = [];
      let size = 0;
      let finished = false;
      const onEnd = () => {
        if (finished) return;
        finished = true;
        try {
          const body = Buffer.concat(chunks);
          const ok = confirmed(body);
          const right = matches();
          if (ok && right && !sessionValid(token) && sessionAllowed(browser)) out['set-cookie'] = [...listOf(out['set-cookie']), cookieOf(newSession(), proto === 'https')];
          res.writeHead(status, down.statusMessage, out);
          done = true;
          res.end(body);
        } catch (e) {
          log(`Error: gateway: ${e?.message ?? e}`);
          fail();
        }
      };
      const onData = (c) => {
        chunks.push(c);
        size += c.length;
        if (size <= AUTH_BODY_MAX) return;
        finished = true;
        down.off('data', onData);
        down.off('end', onEnd);
        down.pause();
        try { pass(down, status, out, Buffer.concat(chunks)); } catch { down.destroy(); fail(); }
      };
      down.on('data', onData);
      down.on('end', onEnd);
      down.on('error', () => { if (!finished) { finished = true; fail(); } });
      down.on('close', () => { if (!finished && !down.complete) { finished = true; fail(); } });
    };
    up.on('error', (e) => fail(e));
    up.on('response', (down) => {
      try {
        const status = down.statusCode ?? 502;
        const out = {};
        const dropDown = new Set([...HOP, ...connectionTokens(down.headers.connection)]);
        for (const [k, v] of Object.entries(down.headers)) if (!dropDown.has(k)) out[k] = v;
        if (out.location !== undefined) out.location = rewriteLocation(String(out.location), { prefix: app.prefix, port: app.port, origin: req.headers.host ? `${proto}://${req.headers.host}` : '' });
        if (login && status >= 200 && status < 300) confirmLogin(down, status, out);
        else pass(down, status, out);
      } catch (e) {
        log(`Error: gateway: ${e?.message ?? e}`);
        down.destroy();
        fail();
      }
    });
    res.on('close', () => { if (!res.writableFinished) up.destroy(); });
    req.on('error', () => up.destroy());
    req.pipe(up);
  }

  function startFile(name) {
    if (!Object.hasOwn(START_FILES, name) || !startDir) return null;
    try {
      const file = path.join(startDir, name);
      const st = fs.statSync(file);
      const key = `${st.mtimeMs}:${st.size}`;
      let hit = startCache.get(name);
      if (!hit || hit.key !== key) {
        const body = fs.readFileSync(file);
        hit = { key, body, etag: `"${crypto.createHash('sha256').update(body).digest('hex').slice(0, 16)}"` };
        startCache.set(name, hit);
      }
      return hit;
    } catch { return null; }
  }

  async function probe(app) {
    return new Promise((resolve) => {
      const r = request({ host: '127.0.0.1', port: app.port, method: 'GET', path: AUTH_PATH, headers: { host: `127.0.0.1:${app.port}`, [GATEWAY_HEADER]: app.secret }, agent, timeout: healthTimeoutMs }, (down) => {
        down.resume();
        resolve(down.statusCode >= 200 && down.statusCode < 300);
      });
      r.on('timeout', () => r.destroy(new Error('timeout')));
      r.on('error', () => resolve(false));
      r.end();
    });
  }
  let healthAt = -Infinity;
  let healthLast = false;
  let healthRunning = null;
  const health = () => {
    if (healthRunning) return healthRunning;
    if (now() - healthAt < healthCacheMs) return Promise.resolve(healthLast);
    healthRunning = Promise.all(apps.map(probe)).then((r) => r.every(Boolean), () => false).then((ok) => { healthLast = ok; healthAt = now(); healthRunning = null; return ok; });
    return healthRunning;
  };

  const refusedAt = new Map();
  const win = { at: -Infinity, lines: 0, more: 0 };
  function logLimited(text, line) {
    const t = now();
    if (t - win.at >= 60_000) {
      if (win.more > 0) log(`Refused: … ${win.more} more refused in the last minute`);
      win.at = t; win.lines = 0; win.more = 0;
    }
    for (const [k, at] of refusedAt) { if (t - at >= 60_000) refusedAt.delete(k); else break; }
    if (refusedAt.has(text)) return;
    if (refusedAt.size >= 1000) { win.more++; return; }
    refusedAt.set(text, t);
    if (win.lines >= 20) { win.more++; return; }
    win.lines++;
    log(line);
  }
  const logRefused = (address, unknown = 'unknown address') => { const text = (addressText(address) ?? unknown).slice(0, 45); logLimited(text, `Refused: address ${text} is not allowed (OPENKNX_ALLOWED_PEERS)`); };
  const logBadChain = (address) => { const text = (addressText(address) ?? 'unknown address').slice(0, 45); logLimited(`bad:${text}`, `Refused: invalid X-Forwarded-For from trusted proxy ${text}`); };
  const ownMachine = (socket) => {
    const r = socket?.remoteAddress;
    if (isLoopbackPeer(r)) return true;
    const a = addressText(r);
    return a !== null && a === addressText(socket?.localAddress);
  };
  const isHealth = (req) => (req.method === 'GET' || req.method === 'HEAD') && String(req.url ?? '').split('?')[0] === HEALTH_PATH;
  function peerStatus(req, given) {
    try {
      const client = given ?? clientOf(req);
      const own = req.socket?.remoteAddress;
      if (client.forwarded && !client.valid) { logBadChain(own); return 400; }
      if (!allowedPeers) return 200;
      if (client.forwarded) {
        if (peerAllowed(client.address, allowedPeers)) return 200;
        logRefused(client.address);
        return 403;
      }
      if (client.trusted) {
        if (isHealth(req) || peerAllowed(own, allowedPeers)) return 200;
        logRefused(own);
        return 403;
      }
      if (ownMachine(req.socket) || peerAllowed(own, allowedPeers)) return 200;
      logRefused(own);
      return 403;
    } catch {
      return 403;
    }
  }
  const refuse = (req, res, status) => {
    if (status === 400) return replyError(res, 400, BAD_CHAIN_TEXT, { Connection: 'close' });
    let address = '';
    try { const c = clientOf(req); address = c.valid ? c.address : ''; } catch { }
    return replyError(res, 403, REFUSED_TEXT, { Connection: 'close' }, { address });
  };
  const socketOk = (socket) => { try { return !allowedPeers || ownMachine(socket) || peerAllowed(socket?.remoteAddress, allowedPeers) || peerAllowed(socket?.remoteAddress, proxies); } catch { return false; } };

  function handle(req, res) {
    try {
      let client = null;
      try { client = clientOf(req); } catch { }
      const status = peerStatus(req, client);
      if (status !== 200) return refuse(req, res, status);
      if (req.httpVersion === '1.1' && !req.headers.host) return replyError(res, 400, 'Bad Request: Host header missing', { Connection: 'close' });
      if (localToken) {
        const hit = localToken.check(req.method, req.url, req.headers, publicPort);
        if (hit?.redirect) return reply(res, 302, '', { Location: hit.redirect, 'Set-Cookie': hit.setCookie, 'Cache-Control': 'no-store' });
        const r = localToken.check(req.method, String(req.url).replace(/^\/(?:editor|devices|virtual)(?=[/?#]|$)/, '') || '/', req.headers, publicPort);
        if (r) return replyError(res, 401, 'Unauthorized', { 'Cache-Control': 'no-store' }, { kind: 'token' });
      }
      const target = requestPath(req.url);
      if (!target) return replyError(res, 400, 'Bad Request');
      const { path: p, query } = target;
      const read = req.method === 'GET' || req.method === 'HEAD';
      const seg = /^\/([a-z]+)(\/.*)?$/.exec(p);
      const app = seg ? byName.get(seg[1]) : undefined;
      if (app && p.startsWith(`${app.prefix}/`)) return forward(req, res, app, `/${p.slice(app.prefix.length).replace(/^\/+/, '')}`, query, client);
      if (app && p === app.prefix) return reply(res, 301, '', { Location: `${app.name}/${query}` });
      if (seg && !app && TOOL_NAMES.includes(seg[1])) return replyError(res, 404, 'Not Found', {}, { kind: 'tool-off', tool: seg[1] });
      if (p === '/') {
        if (!read) return replyError(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
        const html = startPage({ apps: apps.map((a) => a.name), about: versionInfo?.(), lang: langOfAcceptLanguage(req.headers['accept-language']) });
        return reply(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': START_CSP, Vary: 'Accept-Language', 'Referrer-Policy': 'no-referrer' });
      }
      if (p.startsWith(START_PATH)) {
        const name = p.slice(START_PATH.length);
        const file = read ? startFile(name) : null;
        if (!read) return replyError(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
        if (!file) return replyError(res, 404, 'Not Found');
        const { body, etag } = file;
        const given = String(req.headers['if-none-match'] || '').split(',').map((t) => t.trim().replace(/^W\//, ''));
        if (given.includes(etag) || given.includes('*')) return reply(res, 304, '', { ETag: etag, 'Cache-Control': START_CACHE });
        return reply(res, 200, body, { 'Content-Type': START_FILES[name], 'Cache-Control': START_CACHE, ETag: etag, 'Content-Length': String(body.length) });
      }
      if (p === HEALTH_PATH) {
        if (!read) return replyError(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
        return health().then((ok) => reply(res, ok ? 200 : 503, ok ? 'OK' : 'Service Unavailable'), () => reply(res, 503, 'Service Unavailable'));
      }
      return replyError(res, 404, 'Not Found');
    } catch (e) {
      log(`Error: gateway: ${e?.message ?? e}`);
      return replyError(res, 500, 'Internal Server Error');
    }
  }

  return { handle, refuse, peerStatus, socketOk, health, cookieName, sessions: { size: () => sessions.size }, endStreams: () => { for (const r of [...streams]) r.destroy(); streams.clear(); }, close: () => agent.destroy() };
}

export function startGateway({ host = '0.0.0.0', port, ...opts }) {
  let gateway = null;
  const server = http.createServer((req, res) => (gateway ? gateway.handle(req, res) : replyError(res, 503, 'Service Unavailable')));
  server.requireHostHeader = false;
  server.requestTimeout = 0;
  server.on('checkContinue', (req, res) => {
    if (!gateway) return replyError(res, 503, 'Service Unavailable');
    const status = gateway.peerStatus(req);
    if (status !== 200) return gateway.refuse(req, res, status);
    res.writeContinue();
    gateway.handle(req, res);
  });
  server.on('checkExpectation', (req, res) => {
    if (!gateway) return replyError(res, 503, 'Service Unavailable');
    const status = gateway.peerStatus(req);
    if (status !== 200) return gateway.refuse(req, res, status);
    reply(res, 417, 'Expectation Failed', { Connection: 'close' });
  });
  server.on('clientError', (e, socket) => { if (gateway && !gateway.socketOk(socket)) { socket.destroy(); return; } if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else socket.destroy(); });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      const bound = server.address().port;
      gateway = createGateway({ ...opts, publicPort: bound });
      server.on('error', (e) => opts.log?.(`Error: gateway: ${e?.message ?? e}`));
      const close = () => new Promise((done) => { server.close(() => done()); server.closeIdleConnections(); gateway.endStreams(); });
      const closeAll = () => { server.closeAllConnections(); gateway.close(); };
      resolve({ server, port: bound, gateway, close, closeAll });
    });
  });
}
