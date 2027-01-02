import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { browserOf } from './trusted-proxy.js';
import { peerAllowed, isLoopbackPeer, addressText } from './peer-filter.js';
import { givenOf, createPasswordGate, passwordMatches, refusal } from '../access/password-gate.js';
import { createI18n, uiLangForLang, N_ } from '../../core/i18n.js';
import { loginPage, LOGIN_CSP } from './login-page.js';
import { GATEWAY_HEADER, MCP_HEADER, MCP_TOKEN_ID_HEADER, NETWORK_HEADER, forwardedProto } from '../access/gateway.js';
import { SETTINGS_BACKUP_BODY_LIMIT, settingsBackupSub, flatFailure, bodyError } from '../settings-backup/http.js';
import { startPage, langOfAcceptLanguage, START_PATH, START_FILES } from './start-page.js';
import { errorPage, ERROR_CSP, homeHref } from './error-page.js';
import { applySecurityHeaders } from '../security-headers.js';
import { ALL_APPS } from './config.js';
import { checkHostAndOrigin, splitHost } from '../access/host-guard.js';
import { acceptWebSocket, refuseUpgrade } from './websocket-server.js';
import { createClientRegistry, CLIENT_PING_MS } from './client-registry.js';
import { discardBody } from './discard-body.js';
import { MCP_PATH, createMcpAccess, createMcpRoute, mcpBearer, toolEnabled, createMcpTransfer, MCP_TRANSFER_PREFIX } from './mcp-route.js';

export const SESSION_COOKIE_PREFIX = 'openknx_suite_session';
export const sessionCookieName = (port) => `${SESSION_COOKIE_PREFIX}_${port}`;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_KEEP_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_RENEW_MS = 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 10_000;
export const SESSIONS_PER_ADDRESS = 20;
export const SESSION_WINDOW_MS = 10 * 60 * 1000;
export const HEALTH_PATH = '/_health';
export const HEALTH_CACHE_MS = 1500;
export const AUTH_PATH = '/api/auth';
export const UPDATE_PATH = '/_update';
export const LANGUAGE_PATH = '/_language';
export const SETTINGS_BACKUP_GATEWAY_PATH = '/_settings-backup';
const isBackupPath = (p) => p === SETTINGS_BACKUP_GATEWAY_PATH || p.startsWith(`${SETTINGS_BACKUP_GATEWAY_PATH}/`);
export const CLIENTS_PATH = '/_clients';
const UPDATE_ACTIONS = ['download', 'cancel', 'install'];
const NO_INSTALL = { possible: false, state: 'idle', percent: 0, error: null, installing: false, refused: null };
export const START_CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const START_CACHE = 'no-cache';
const NEVER_HOP = new Set(['authorization', 'x-authorization', 'cookie']);
const FROM_BROWSER_DROPPED = new Set([GATEWAY_HEADER, MCP_HEADER, MCP_TOKEN_ID_HEADER, NETWORK_HEADER, 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-prefix', 'x-forwarded-port', 'x-forwarded-server', 'x-real-ip', 'forwarded']);
const PLAIN = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' };

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const connectionTokens = (h) => String(h ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
export const newGatewaySecret = () => crypto.randomBytes(32).toString('base64url');
const HANDLER_KEEP = new Set(['host', 'connection', 'content-length', 'content-type', 'transfer-encoding', 'expect', 'upgrade']);

const DISABLED_UPDATE = { enabled: false, channel: '', distribution: '', current: '', latest: null, newer: 0, listUrl: 'https://github.com/OpenKNX/suite/releases', checkedAt: null, checking: false, error: null };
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
  if (API_PATH.test(p) || p === HEALTH_PATH || p === LANGUAGE_PATH || isBackupPath(p) || p === UPDATE_PATH || p.startsWith(`${UPDATE_PATH}/`)) return false;
  const raw = req?.headers?.accept;
  const accept = String(Array.isArray(raw) ? raw.join(',') : raw ?? '').toLowerCase();
  if (accept.trim() === '') return true;
  const types = accept.split(',').map((x) => x.split(';')[0].trim());
  if (types.includes('text/html')) return true;
  if (types.includes('application/json') || types.includes('text/event-stream')) return false;
  return types.some((x) => x === '*/*' || x === 'text/*' || x === 'application/xhtml+xml');
}
function renewsCookie(req) {
  const p = String(req.url ?? '').split(/[?#]/)[0].replace(/\/{2,}/g, '/');
  return API_PATH.test(p) || p === LANGUAGE_PATH || isBackupPath(p) || p === UPDATE_PATH || p.startsWith(`${UPDATE_PATH}/`) || /text\/html/i.test(String(req.headers.accept ?? ''));
}
function addSetCookie(res, headers, cookie) {
  const isCookie = (k) => String(k).toLowerCase() === 'set-cookie';
  if (Array.isArray(headers)) {
    const flat = Array.isArray(headers[0]) ? headers.flat() : headers;
    if (flat.some((k, i) => i % 2 === 0 && isCookie(k))) return [...flat, 'Set-Cookie', cookie];
    res.appendHeader('Set-Cookie', cookie);
    return flat;
  }
  const key = headers && Object.keys(headers).find(isCookie);
  if (key) return { ...headers, [key]: [].concat(headers[key], cookie) };
  res.appendHeader('Set-Cookie', cookie);
  return headers;
}
function replyError(res, status, plain, extra = {}, opts = {}) {
  const req = res.req;
  if (res.headersSent || !req || !wantsHtml(req)) return reply(res, status, plain, extra);
  let body;
  try { body = errorPage({ status, ...opts, lang: langOfAcceptLanguage(req.headers['accept-language']), home: homeHref(req.url) }); } catch { return reply(res, status, plain, extra); }
  return reply(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': ERROR_CSP, Vary: 'Accept-Language, Accept', 'Content-Length': String(Buffer.byteLength(body)), ...extra });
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

export function rewriteLocation(loc, { prefix }) {
  if (typeof loc !== 'string' || loc === '') return loc;
  if (!loc.startsWith('/') || loc.startsWith('//')) return loc;
  return loc === prefix || loc.startsWith(`${prefix}/`) || loc.startsWith(`${prefix}?`) ? loc : `${prefix}${loc}`;
}

export function createGateway({ apps = [], password = '', loginFirst = false, throttle = true, allowedProxies = [], allowedPeers = null, publicPort = '', startDir = null, versionInfo = null, updateCheck = null, updateInstall = null, language = null, settingsBackup = null, allowedHosts = [], now = () => Date.now(), sessionTtlMs = SESSION_TTL_MS, sessionMaxAgeMs = SESSION_MAX_AGE_MS, sessionKeepTtlMs = SESSION_KEEP_TTL_MS, maxSessions = MAX_SESSIONS, sessionsPerAddress = SESSIONS_PER_ADDRESS, sessionWindowMs = SESSION_WINDOW_MS, healthCacheMs = HEALTH_CACHE_MS, sessionStore = null, networkAccess = false, mcpTokens = null, mcpTempfiles = null, mcpInstructions = null, mcpLog = null, clientPingMs = CLIENT_PING_MS, log = () => {} } = {}) {
  const pw = typeof password === 'string' ? password : '';
  const cookieName = publicPort === '' || publicPort === null || publicPort === undefined ? SESSION_COOKIE_PREFIX : sessionCookieName(publicPort);
  apps = apps.map((a) => (typeof a.handler === 'function' && !a.secret ? { ...a, secret: newGatewaySecret() } : a));
  const byName = new Map(apps.map((a) => [a.name, a]));
  loginFirst = Boolean(loginFirst) || apps.some((a) => typeof a.handler === 'function');
  const sessions = new Map();
  const startCache = new Map();
  const streams = new Set();
  let userGate = null;
  const windowRequests = new WeakSet();
  const fromNetwork = (req) => networkAccess && !isLoopbackPeer(req.socket?.remoteAddress);
  const clients = createClientRegistry({ now, pingMs: clientPingMs });
  const issued = new Map();

  const store = pw ? sessionStore : null;
  const keyOf = store ? store.id : sha;
  const snapshot = () => [...sessions].map(([id, { created, last, keep }]) => ({ id, created, last, keep }));
  const expired = (s, t) => (s.keep ? t - s.last > sessionKeepTtlMs : t - s.last > sessionTtlMs || t - s.created > sessionMaxAgeMs);
  if (store) {
    const t = now();
    const kept = store.load().filter((s) => s.created <= s.last && s.last <= t && !expired(s, t)).sort((a, b) => a.last - b.last);
    for (const { id, ...s } of kept.slice(-maxSessions)) sessions.set(id, s);
  }
  function sessionValid(token) {
    if ((!pw && !userGate) || !token) return false;
    const key = keyOf(token);
    const s = sessions.get(key);
    if (s === undefined) return false;
    const t = now();
    if (expired(s, t)) { sessions.delete(key); return false; }
    sessions.delete(key); s.last = t; sessions.set(key, s);
    store?.later(snapshot);
    return true;
  }
  const sessionAlive = (key) => { const s = sessions.get(key); return s !== undefined && !expired(s, now()); };
  function newSession(keep = false) {
    const t = now();
    for (const [k, s] of sessions) if (expired(s, t)) sessions.delete(k);
    while (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value);
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(keyOf(token), { created: t, last: t, ...(keep && { keep, renewed: t }) });
    store?.save(snapshot);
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
  const cookieOf = (token, https, keep = false) => `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/${https ? '; Secure' : ''}${keep ? `; Max-Age=${Math.floor(sessionKeepTtlMs / 1000)}` : ''}`;
  const isHttps = (req, client) => ((client.trusted ? forwardedProto(req.headers) : '') || (req.socket?.encrypted ? 'https' : 'http')) === 'https';
  function renewCookie(req, res, token, client) {
    const key = keyOf(token);
    if (!sessions.get(key)?.keep || !renewsCookie(req)) return;
    const real = res.writeHead;
    const https = isHttps(req, client);
    res.writeHead = function writeHead(status, msg, headers) {
      if (typeof msg !== 'string') { headers = msg; msg = undefined; }
      const s = sessions.get(key);
      const t = now();
      if (s && !(t - s.renewed < SESSION_RENEW_MS)) { s.renewed = t; headers = addSetCookie(res, headers, cookieOf(token, https, true)); }
      return msg === undefined ? real.call(res, status, headers) : real.call(res, status, msg, headers);
    };
  }

  function targetOf(p, query) {
    const seg = /^\/([a-z]+)\//.exec(p);
    const app = seg ? byName.get(seg[1]) : undefined;
    return app && p.startsWith(`${app.prefix}/`) ? { app, url: `/${p.slice(app.prefix.length).replace(/^\/+/, '')}${query}` } : null;
  }

  function invoke(req, res, { app, url }, client, viaMcp = false) {
    const proto = (client.trusted ? forwardedProto(req.headers) : '') || (req.socket?.encrypted ? 'https' : 'http');
    const browser = client.address;
    const h = req.headers;
    for (const t of connectionTokens(h.connection)) if (!NEVER_HOP.has(t) && !HANDLER_KEEP.has(t)) delete h[t];
    for (const k of FROM_BROWSER_DROPPED) delete h[k];
    const { token, rest: cookies } = splitSessionCookie(h.cookie, cookieName);
    if (cookies) h.cookie = cookies; else delete h.cookie;
    if (viaMcp) {
      delete h.authorization; delete h['x-authorization'];
      h[MCP_HEADER] = '1';
      if (req.mcpToken) h[MCP_TOKEN_ID_HEADER] = `${req.mcpToken.id} ${encodeURIComponent(req.mcpToken.name ?? '')}`;
    } else if (pw && givenOf(h).length === 0 && sessionValid(token)) h.authorization = `Bearer ${encodeURIComponent(pw)}`;
    Object.assign(h, { [GATEWAY_HEADER]: app.secret, 'x-forwarded-for': browser, 'x-forwarded-proto': proto, 'x-forwarded-prefix': app.prefix });
    if (!browser) delete h['x-forwarded-for'];
    if (fromNetwork(req)) h[NETWORK_HEADER] = '1';
    req.url = url;
    if (typeof req.originalUrl === 'string') req.originalUrl = url;
    wrapResponse(res, (loc) => rewriteLocation(loc, { prefix: app.prefix }));
    const failed = (e) => {
      log(`Error: gateway: ${app.name}: ${e?.message ?? e}`);
      if (!res.headersSent) replyError(res, 500, 'Internal Server Error');
      else res.destroy();
    };
    try {
      const r = app.handler(req, res);
      if (r && typeof r.then === 'function') r.then(undefined, failed);
    } catch (e) { failed(e); }
  }

  function wrapResponse(res, location) {
    const real = res.writeHead;
    const lowerKey = (o, name) => Object.keys(o).find((k) => k.toLowerCase() === name);
    const pairsOf = (headers) => (Array.isArray(headers[0]) ? headers : headers.flatMap((v, i) => (i % 2 === 0 ? [[v, headers[i + 1]]] : [])));
    res.writeHead = function writeHead(status, msg, headers) {
      if (typeof msg !== 'string') { headers = msg; msg = undefined; }
      if (res.hasHeader('location')) res.setHeader('location', location(String(res.getHeader('location'))));
      let type = '';
      if (Array.isArray(headers)) {
        if (Array.isArray(headers[0])) headers = headers.map(([k, v]) => (String(k).toLowerCase() === 'location' ? [k, location(String(v))] : [k, v]));
        else headers = headers.map((v, i) => (i % 2 === 1 && String(headers[i - 1]).toLowerCase() === 'location' ? location(String(v)) : v));
        type = String(pairsOf(headers).find(([k]) => String(k).toLowerCase() === 'content-type')?.[1] ?? '');
      } else if (headers && typeof headers === 'object') {
        const k = lowerKey(headers, 'location');
        if (k !== undefined) headers = { ...headers, [k]: location(String(headers[k])) };
        const c = lowerKey(headers, 'content-type');
        if (c !== undefined) type = String(headers[c]);
      }
      if (!type) type = String(res.getHeader('content-type') ?? '');
      if (/^text[/]event-stream/i.test(type)) { streams.add(res); res.once('close', () => streams.delete(res)); }
      return msg === undefined ? real.call(res, status, headers) : real.call(res, status, msg, headers);
    };
  }

  const gate = createPasswordGate({ password: pw, now, throttle });
  function credentials(req, client, headers = req.headers) {
    if (!networkAccess) return gate.state(client.address, headers);
    const given = givenOf(headers);
    if (!given.length) return { state: 'missing' };
    const local = !fromNetwork(req);
    if (local && pw !== '' && given.map((g) => passwordMatches(g, pw)).includes(true)) { windowRequests.add(req); return { state: 'ok' }; }
    if (userGate) return userGate.state(client.address, headers);
    return local ? gate.state(client.address, headers) : { state: 'wrong' };
  }
  function setUserPassword(matches) {
    if (!networkAccess) return;
    userGate = matches ? createPasswordGate({ matches, now }) : null;
    sessions.clear();
    store?.save(snapshot, { revoke: true });
    for (const res of [...streams]) if (!windowRequests.has(res.req)) { res.destroy(); streams.delete(res); }
    clients.dropWhere((c) => !c.ownWindow);
  }
  const LOGIN_PATH = '/_login';
  const LOGOUT_PATH = '/_logout';
  const SMALL_BODY_MAX = 4096;
  const authLang = (req) => langOfAcceptLanguage(req.headers['x-openknx-lang'] ?? req.headers['accept-language']);
  const authJson = (req, res, r) => {
    const f = refusal(r);
    const { t } = createI18n(authLang(req));
    const body = JSON.stringify({ error: t(f.text, f.params), code: f.code, ...(f.retryAfter ? { retryAfter: f.retryAfter } : {}) });
    return reply(res, f.status, body, { 'Content-Type': 'application/json; charset=utf-8', ...(f.status === 401 ? { 'WWW-Authenticate': 'Bearer' } : { 'Retry-After': String(f.retryAfter) }) });
  };
  const sendLogin = (req, res, status, { next = '', error = '', params = {}, extra = {}, keep = false } = {}) => {
    const body = loginPage({ lang: langOfAcceptLanguage(req.headers['accept-language']), next, error, params, remember: store ? keep : null, home: homeHref(req.url) });
    return reply(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LOGIN_CSP, Vary: 'Accept-Language', 'Content-Length': String(Buffer.byteLength(body)), ...extra });
  };
  const safeNext = (n) => {
    const s = String(n ?? '');
    if (s.length > 2048 || !/^[A-Za-z0-9\-._~!$&'()*+,;=:@%/?]*$/.test(s) || s.startsWith('/')) return '';
    return requestPath(`/${s}`) ? s : '';
  };
  const passwordHeaders = (given) => (given ? { authorization: `Bearer ${encodeURIComponent(given)}` } : {});
  const isForm = (req) => /^application\/x-www-form-urlencoded\b/i.test(String(req.headers['content-type'] ?? ''));
  function smallBody(req, res, done, max = SMALL_BODY_MAX) {
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > max) { over = true; chunks.length = 0; discardBody(req, () => { if (!res.destroyed) done(null); }); } else chunks.push(c);
    });
    req.on('error', () => { if (!over) res.destroy(); });
    req.on('end', () => { if (!over) done(Buffer.concat(chunks).toString('utf8')); });
  }
  function loginPost(req, res, client, asked = null) {
    if (req.method !== 'POST') return reply(res, 303, '', { Location: './' });
    const tooMuch = () => discardBody(req, () => { if (!res.destroyed) replyError(res, 400, 'Bad Request', { Connection: 'close' }); });
    if (!isForm(req)) return tooMuch();
    smallBody(req, res, (body) => {
      try {
        if (body === null) return replyError(res, 400, 'Bad Request', { Connection: 'close' });
        const form = new URLSearchParams(body);
        const next = asked ?? safeNext(form.get('next'));
        const keep = Boolean(store) && form.get('remember') === '1';
        const r = credentials(req, client, passwordHeaders(form.get('password') ?? ''));
        if (r.state === 'blocked') { const f = refusal(r); return sendLogin(req, res, 429, { next, keep, error: f.text, params: f.params, extra: { 'Retry-After': String(f.retryAfter) } }); }
        if (r.state !== 'ok') return sendLogin(req, res, 401, { next, keep, error: N_('Falsches Passwort.') });
        if (!sessionAllowed(client.address)) return sendLogin(req, res, 429, { next, keep, error: N_('Zu viele Anmeldungen von dieser Adresse. Bitte später erneut versuchen.') });
        return reply(res, 303, '', { Location: `${homeHref(req.url)}${next}`, 'Set-Cookie': cookieOf(newSession(keep), isHttps(req, client), keep) });
      } catch (e) {
        log(`Error: gateway: ${e?.message ?? e}`);
        return replyError(res, 500, 'Internal Server Error');
      }
    });
  }
  function logoutPost(req, res, client, token) {
    if (req.method !== 'POST') return replyError(res, 405, 'Method Not Allowed', { Allow: 'POST' });
    if (checkHostAndOrigin(req.method, req.headers, allowedHosts, publicPort)) return replyError(res, 403, 'Forbidden');
    if (token && sessions.delete(keyOf(token))) store?.save(snapshot, { revoke: true });
    if (token) clients.dropWhere((c) => c.session === keyOf(token));
    return reply(res, 204, '', { 'Set-Cookie': `${cookieOf('', isHttps(req, client))}; Max-Age=0` });
  }
  function ownAuthorized(req, p, query) {
    const t = targetOf(p, query);
    try { return t?.app.ownAuth?.({ method: req.method, originalUrl: t.url, headers: req.headers }) === true; } catch { return false; }
  }
  const mcpAccess = mcpTokens ? createMcpAccess({ tokens: mcpTokens, now }) : null;
  const mcpRoute = mcpAccess ? createMcpRoute({ apps, access: mcpAccess, isActive: mcpTokens.access ? () => mcpTokens.access.active() : null, functions: mcpTokens.access ? () => mcpTokens.access.view() : null, tempfiles: mcpTempfiles, instructions: mcpInstructions && mcpTokens.access ? { store: mcpInstructions, allowed: () => mcpTokens.access.current('instructions').actions } : null, versionInfo, updateCheck, callLog: mcpLog, allowedHosts, publicPort, log }) : null;
  const mcpTransfer = mcpAccess && mcpTempfiles ? createMcpTransfer({ tempfiles: mcpTempfiles, allowedHosts, publicPort, now }) : null;
  const VIA_MCP = 'mcp';
  const mcpJson = (res, status, body, extra = {}) => reply(res, status, JSON.stringify(body), { 'Content-Type': 'application/json; charset=utf-8', ...extra });
  const mcpRefuse = (req, res, ...answer) => discardBody(req, () => { if (!res.destroyed) mcpJson(res, ...answer); });
  function mcpRest(req, res, p, query, client) {
    const r = mcpAccess.check(client.address, req.headers);
    if (r.state !== 'ok') { const f = mcpAccess.refusal(r); mcpRefuse(req, res, f.status, f.body, f.headers); return false; }
    const t = targetOf(p, query);
    if (!t || !toolEnabled(t.app)) { mcpRefuse(req, res, 403, { error: 'Forbidden: route not available with an MCP token.', code: 'mcpForbidden' }); return false; }
    req.mcpToken = r.token;
    return VIA_MCP;
  }

  function admitted(req, res, p, query, client) {
    if (mcpAccess && mcpBearer(req.headers)) return mcpRest(req, res, p, query, client);
    if (!loginFirst || (pw === '' && !fromNetwork(req))) return true;
    if (p === HEALTH_PATH || p.startsWith(START_PATH)) return true;
    if (p === LOGIN_PATH) { loginPost(req, res, client); return false; }
    if (ownAuthorized(req, p, query)) return true;
    const { token } = splitSessionCookie(req.headers.cookie, cookieName);
    if (p === LOGOUT_PATH) { logoutPost(req, res, client, token); return false; }
    const given = givenOf(req.headers);
    const seg = /^\/([a-z]+)(\/.*)$/.exec(p);
    const authPath = seg && byName.has(seg[1]) && seg[2].replace(/\/{2,}/g, '/') === AUTH_PATH && (req.method === 'GET' || req.method === 'HEAD');
    if (authPath) {
      let ok = sessionValid(token) && given.length === 0;
      const extra = { 'Content-Type': 'application/json; charset=utf-8' };
      if (given.length) {
        const r = credentials(req, client);
        if (r.state === 'blocked') { authJson(req, res, r); return false; }
        ok = r.state === 'ok';
        if (ok && !sessionValid(token) && sessionAllowed(client.address)) extra['Set-Cookie'] = cookieOf(newSession(), isHttps(req, client));
      } else if (ok) renewCookie(req, res, token, client);
      reply(res, 200, JSON.stringify({ required: true, ok, ...(ok && !given.length && { session: true }) }), extra);
      return false;
    }
    if (given.length) {
      const r = credentials(req, client);
      if (r.state === 'ok') return true;
      authJson(req, res, r);
      return false;
    }
    const asked = () => safeNext(`${p.slice(1)}${query}`);
    if (req.method === 'POST' && isForm(req) && wantsHtml(req)) { loginPost(req, res, client, asked()); return false; }
    if (sessionValid(token)) { renewCookie(req, res, token, client); return true; }
    if ((req.method === 'GET' || req.method === 'HEAD') && wantsHtml(req)) sendLogin(req, res, 401, { next: asked() });
    else authJson(req, res, { state: 'missing' });
    return false;
  }

  const updateState = () => { try { return updateCheck?.state() ?? null; } catch { return null; } };

  function pageLang(req) {
    let chosen = '';
    try { chosen = language?.get() ?? ''; } catch { }
    return chosen ? uiLangForLang(chosen) : langOfAcceptLanguage(req.headers['accept-language']);
  }
  function languageRoute(req, res) {
    const json = (value, status = 200, extra = {}) => reply(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8', ...extra });
    if (req.method === 'GET' || req.method === 'HEAD') return json({ lang: language.get() });
    if (req.method !== 'PUT') return replyError(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD, PUT' });
    if (checkHostAndOrigin(req.method, req.headers, allowedHosts, publicPort)) return replyError(res, 403, 'Forbidden');
    const fail = (status, code, text, extra) => {
      const asked = req.headers['x-openknx-lang'];
      return json({ error: createI18n(asked ? langOfAcceptLanguage(asked) : pageLang(req)).t(text), code }, status, extra);
    };
    return smallBody(req, res, (body) => {
      try {
        let lang;
        try { lang = JSON.parse(body)?.lang; } catch { }
        try { return json({ lang: language.set(lang) }); } catch (e) {
          if (e?.name === 'LanguageError') return fail(e.status, e.status === 400 ? 'invalid' : 'unreadable', e.text, body === null ? { Connection: 'close' } : {});
          log(`Error: gateway: language: ${e?.message ?? e}`);
          return fail(500, 'failed', N_('Die Sprache konnte nicht gespeichert werden.'));
        }
      } catch (e) {
        log(`Error: gateway: ${e?.message ?? e}`);
        return replyError(res, 500, 'Internal Server Error');
      }
    });
  }

  async function backupRoute(req, res, sub) {
    try {
      if (checkHostAndOrigin(req.method, req.headers, allowedHosts, publicPort)) return replyError(res, 403, 'Forbidden');
      const body = () => new Promise((resolve, reject) => {
        if (!/^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] ?? ''))) { discardBody(req, () => reject(bodyError('contentType'))); return; }
        smallBody(req, res, (text) => { try { if (text === null) reject(bodyError('tooLarge')); else resolve(JSON.parse(text)); } catch { reject(bodyError('badJson')); } }, SETTINGS_BACKUP_BODY_LIMIT);
      });
      const r = await settingsBackup.http.handle({ method: req.method, sub, headers: req.headers, network: fromNetwork(req), body });
      const asked = req.headers['x-openknx-lang'];
      const out = r.error ? flatFailure(r.error, createI18n(asked ? langOfAcceptLanguage(asked) : pageLang(req)).t) : r.body;
      return reply(res, r.status, JSON.stringify(out), { 'Content-Type': 'application/json; charset=utf-8', ...r.headers });
    } catch (e) {
      log(`Error: gateway: ${e?.message ?? e}`);
      return replyError(res, 500, 'Internal Server Error');
    }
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
    if (typeof app.ready !== 'function') return true;
    try { return (await app.ready()) === true; } catch { return false; }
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
    applySecurityHeaders(req, res);
    if (status === 400) return replyError(res, 400, BAD_CHAIN_TEXT, { Connection: 'close' });
    let address = '';
    try { const c = clientOf(req); address = c.valid ? c.address : ''; } catch { }
    return replyError(res, 403, REFUSED_TEXT, { Connection: 'close' }, { address });
  };
  const socketOk = (socket) => { try { return !allowedPeers || ownMachine(socket) || peerAllowed(socket?.remoteAddress, allowedPeers) || peerAllowed(socket?.remoteAddress, proxies); } catch { return false; } };

  function logHost(req, hint) {
    const name = splitHost(req.headers.host)?.name ?? '';
    const text = /^[a-z0-9._-]{1,80}$/.test(name) ? name : 'unknown host name';
    logLimited(`host:${text}`, `Refused: host name ${text} is not allowed (${hint})`);
  }
  const NO_PASSWORD_HINT = 'set OPENKNX_ALLOWED_HOSTS or use a password';

  const foreignHost = (req) => (pw === '' && !fromNetwork(req)
    ? checkHostAndOrigin('GET', req.headers, allowedHosts, publicPort, { localNamesOnly: true })
    : null);
  function refuseHost(req, res, refused) {
    if (wantsHtml(req)) return replyError(res, refused.status, 'Forbidden');
    const { t } = createI18n(authLang(req));
    return reply(res, refused.status, JSON.stringify({ error: t(refused.text), code: refused.code }), { 'Content-Type': 'application/json; charset=utf-8' });
  }

  function handle(req, res) {
    try {
      applySecurityHeaders(req, res);
      let client = null;
      try { client = clientOf(req); } catch { }
      const status = peerStatus(req, client);
      if (status !== 200) return refuse(req, res, status);
      if (req.httpVersion === '1.1' && !req.headers.host) return replyError(res, 400, 'Bad Request: Host header missing', { Connection: 'close' });
      const target = requestPath(req.url);
      if (!target) return replyError(res, 400, 'Bad Request');
      const { path: p, query } = target;
      const refused = foreignHost(req);
      if (refused && !(p === HEALTH_PATH && (req.method === 'GET' || req.method === 'HEAD') && ownMachine(req.socket))) { logHost(req, NO_PASSWORD_HINT); return refuseHost(req, res, refused); }
      if (mcpRoute && p === MCP_PATH) return mcpRoute.handle(req, res, client, { https: isHttps(req, client) });
      if (mcpTransfer && p.startsWith(MCP_TRANSFER_PREFIX)) return mcpTransfer.handle(req, res, client, p);
      const admission = admitted(req, res, p, query, client);
      if (!admission) return undefined;
      const read = req.method === 'GET' || req.method === 'HEAD';
      const seg = /^\/([a-z]+)(\/.*)?$/.exec(p);
      const app = seg ? byName.get(seg[1]) : undefined;
      const tool = targetOf(p, query);
      if (tool) {
        if (allowedHosts.length && (tool.app.name !== 'editor' || API_PATH.test(p)) && checkHostAndOrigin('GET', req.headers, allowedHosts, publicPort)) logHost(req, 'OPENKNX_ALLOWED_HOSTS');
        return invoke(req, res, tool, client, admission === VIA_MCP);
      }
      if (app && p === app.prefix) return reply(res, 301, '', { Location: `${app.name}/${query}` });
      if (seg && !app && TOOL_NAMES.includes(seg[1])) return replyError(res, 404, 'Not Found', {}, { kind: 'tool-off', tool: seg[1] });
      if (p === '/') {
        if (!read) return replyError(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
        const html = startPage({ apps: apps.map((a) => a.name), about: versionInfo?.(), update: updateState(), lang: pageLang(req) });
        return reply(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': START_CSP, Vary: 'Accept-Language' });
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
      if (p === LANGUAGE_PATH && language) return languageRoute(req, res);
      const backupSub = settingsBackup ? settingsBackupSub(p, SETTINGS_BACKUP_GATEWAY_PATH) : null;
      if (backupSub !== null) return backupRoute(req, res, backupSub);
      if (p === UPDATE_PATH || p === `${UPDATE_PATH}/check` || UPDATE_ACTIONS.some((x) => p === `${UPDATE_PATH}/${x}`)) {
        const sub = p === UPDATE_PATH ? '' : p.slice(UPDATE_PATH.length + 1);
        if (sub ? req.method !== 'POST' : !read) return replyError(res, 405, 'Method Not Allowed', { Allow: sub ? 'POST' : 'GET, HEAD' });
        if (sub && checkHostAndOrigin(req.method, req.headers, allowedHosts, publicPort)) return replyError(res, 403, 'Forbidden');
        const json = (st, code = 200) => reply(res, code, JSON.stringify(st), { 'Content-Type': 'application/json; charset=utf-8' });
        const install = () => { try { return updateInstall?.state() || NO_INSTALL; } catch { return NO_INSTALL; } };
        const full = (st) => ({ ...st, install: install() });
        if (UPDATE_ACTIONS.includes(sub)) {
          if (!updateInstall?.possible) return json({ error: 'not-possible' }, 409);
          try { updateInstall[sub]({ remote: fromNetwork(req) }); } catch (e) { return json({ error: String(e?.code ?? 'failed') }, 409); }
          return json(full(updateCheck ? updateCheck.state() : DISABLED_UPDATE));
        }
        if (!updateCheck) return json(full(DISABLED_UPDATE));
        if (!sub) return json(full(updateCheck.state()));
        const includeTest = new URLSearchParams(query).get('test') === '1';
        return Promise.resolve(updateCheck.check({ force: true, includeTest })).then((st) => json(full(st)), () => json(full(updateCheck.state())));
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

  function clientAccess(req, client) {
    const always = { session: null, ownWindow: false, authorized: () => true };
    if (mcpAccess && mcpBearer(req.headers)) return { refused: { state: 'wrong' } };
    if (!loginFirst || (pw === '' && !fromNetwork(req))) return always;
    if (givenOf(req.headers).length) {
      const r = credentials(req, client);
      return r.state === 'ok' ? { ...always, ownWindow: windowRequests.has(req) } : { refused: r };
    }
    const { token } = splitSessionCookie(req.headers.cookie, cookieName);
    const session = token ? keyOf(token) : null;
    const authorized = () => session !== null && sessionAlive(session);
    return authorized() ? { session, ownWindow: false, authorized } : { refused: { state: 'missing' } };
  }
  function upgrade(req, socket, head) {
    try {
      const client = clientOf(req);
      const status = peerStatus(req, client);
      if (status !== 200) return refuseUpgrade(socket, status, status === 400 ? BAD_CHAIN_TEXT : REFUSED_TEXT);
      const target = requestPath(req.url);
      if (!target || (req.httpVersion === '1.1' && !req.headers.host)) return refuseUpgrade(socket, 400);
      if (foreignHost(req)) { logHost(req, NO_PASSWORD_HINT); return refuseUpgrade(socket, 403); }
      if (target.path !== CLIENTS_PATH) return refuseUpgrade(socket, 404);
      if (!req.headers.origin || checkHostAndOrigin('POST', req.headers, allowedHosts, publicPort)) return refuseUpgrade(socket, 403);
      const access = clientAccess(req, client);
      if (access.refused) {
        const f = refusal(access.refused);
        return refuseUpgrade(socket, f.status, undefined, f.status === 401 ? { 'WWW-Authenticate': 'Bearer' } : { 'Retry-After': String(f.retryAfter) });
      }
      let entry = null;
      const conn = acceptWebSocket(req, socket, head, { onText: (t) => entry?.onText(t), onPong: () => entry?.onPong(), onClose: () => entry?.onClose() });
      if (!conn) return undefined;
      entry = clients.add(conn, { ...access, address: client.address, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300) });
      if (!entry) conn.close(1013);
      return undefined;
    } catch (e) {
      log(`Error: gateway: ${e?.message ?? e}`);
      return socket.destroy();
    }
  }

  return { handle, refuse, peerStatus, socketOk, health, cookieName, secretOf: (name) => byName.get(name)?.secret ?? null, sessions: { size: () => sessions.size }, setUserPassword, upgrade, clients: { list: clients.list, onChange: clients.onChange }, endClients: () => clients.closeAll(), endStreams: () => { for (const r of [...streams]) r.destroy(); streams.clear(); }, flush: () => store?.flush(), close: () => store?.flush() };
}

export function startGateway({ host = '0.0.0.0', port, fallbackPort = false, ...opts }) {
  let gateway = null;
  function newServer() {
    const server = http.createServer({ shouldUpgradeCallback: (req) => /\bwebsocket\b/i.test(req.headers.upgrade ?? '') }, (req, res) => {
      if (gateway) return gateway.handle(req, res);
      applySecurityHeaders(req, res);
      return replyError(res, 503, 'Service Unavailable');
    });
    server.requireHostHeader = false;
    server.requestTimeout = 0;
    server.on('checkContinue', (req, res) => {
      applySecurityHeaders(req, res);
      if (!gateway) return replyError(res, 503, 'Service Unavailable');
      const status = gateway.peerStatus(req);
      if (status !== 200) return gateway.refuse(req, res, status);
      res.writeContinue();
      gateway.handle(req, res);
    });
    server.on('checkExpectation', (req, res) => {
      applySecurityHeaders(req, res);
      if (!gateway) return replyError(res, 503, 'Service Unavailable');
      const status = gateway.peerStatus(req);
      if (status !== 200) return gateway.refuse(req, res, status);
      reply(res, 417, 'Expectation Failed', { Connection: 'close' });
    });
    server.on('clientError', (e, socket) => { if (gateway && !gateway.socketOk(socket)) { socket.destroy(); return; } if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else socket.destroy(); });
    const upgraded = new Set();
    server.on('upgrade', (req, socket, head) => {
      upgraded.add(socket);
      socket.once('close', () => upgraded.delete(socket));
      if (gateway) gateway.upgrade(req, socket, head); else refuseUpgrade(socket, 503);
    });
    const closeHttp = server.closeAllConnections;
    server.closeAllConnections = () => { closeHttp.call(server); for (const socket of upgraded) socket.destroy(); };
    return server;
  }
  const server = newServer();
  const listenOn = (p, h) => new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(p, h, () => { server.off('error', fail); ok(); });
  });
  return (async () => {
    let fellBack = false;
    try {
      await listenOn(port, host);
    } catch (e) {
      if (!fallbackPort || e?.code !== 'EADDRINUSE') throw e;
      fellBack = true;
      await listenOn(0, '127.0.0.1');
    }
    const bound = server.address().port;
    gateway = createGateway({ ...opts, publicPort: bound });
    server.on('error', (e) => opts.log?.(`Error: gateway: ${e?.message ?? e}`));
    const extra = new Set();
    const createServer = () => {
      const s = newServer();
      s.on('listening', () => extra.add(s));
      s.on('close', () => extra.delete(s));
      return s;
    };
    const close = async () => {
      gateway.flush();
      const ended = [server, ...extra].map((s) => new Promise((done) => { s.close(() => done()); s.closeIdleConnections(); }));
      gateway.endStreams();
      gateway.endClients();
      await Promise.all(ended);
    };
    const closeAll = () => { for (const s of [server, ...extra]) s.closeAllConnections(); gateway.close(); };
    return { server, port: bound, host: fellBack ? '127.0.0.1' : host, fellBack, gateway, createServer, close, closeAll };
  })();
}
