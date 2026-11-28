import crypto from 'node:crypto';
import { N_, createI18n, uiLangForLang } from '../../core/i18n.js';

export const TOKEN_HEADER = 'X-OpenKNX-Token';
export const TOKEN_PARAM = 'token';
export const COOKIE_PREFIX = 'openknx_token_';
export const UNAUTHORIZED_TEXT = N_('Zugriff nur mit dem Token des Programms');

const API_RAW = /^\/api(\/|\?|#|$)/i;
const API_PATH = /^\/api(\/|$)/i;
const PAGE_PATH = /(\/|\.html?)$/i;

export const newToken = () => crypto.randomBytes(32).toString('base64url');

export const isApiRequest = (rawUrl, pathname) => API_RAW.test(String(rawUrl ?? '')) || API_PATH.test(String(pathname ?? ''));

const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest();

export function tokenMatches(given, token) {
  if (typeof given !== 'string' || given === '' || typeof token !== 'string' || token === '') return false;
  return crypto.timingSafeEqual(sha(given), sha(token));
}

export function isLoopbackHost(host) {
  const h = String(host ?? '').trim().toLowerCase();
  return h === 'localhost' || h === '::1' || h === '[::1]' || /^127(\.\d{1,3}){3}$/.test(h);
}

export function consoleUrl(host, port, token) {
  const h = String(host ?? '').includes(':') && !String(host).startsWith('[') ? `[${host}]` : host;
  return `http://${h || '127.0.0.1'}:${port}/?${TOKEN_PARAM}=${token}`;
}

const cookieName = (port) => `${COOKIE_PREFIX}${Number(port) || 0}`;

function cookieValue(header, name) {
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function cleanTarget(raw, url) {
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  url.searchParams.delete(TOKEN_PARAM);
  if (/^\/[\\/]/.test(url.pathname)) return null;
  return url.pathname + url.search;
}

export function createLocalToken({ token, browser = false } = {}) {
  if (typeof token !== 'string' || token === '') throw new Error('createLocalToken braucht ein Token');

  function check(method, rawUrl, headers = {}, localPort = 0) {
    const raw = String(rawUrl ?? '/');
    let url = null;
    try { url = new URL(raw, 'http://localhost'); } catch { }
    const pathname = url?.pathname ?? '';
    const api = isApiRequest(raw, pathname);
    const name = cookieName(localPort);

    if (browser && url && !api && (method === 'GET' || method === 'HEAD' || method === undefined) && url.searchParams.has(TOKEN_PARAM) && tokenMatches(url.searchParams.get(TOKEN_PARAM), token)) {
      const target = cleanTarget(raw, url);
      if (target) return { redirect: target, setCookie: `${name}=${token}; Path=/; HttpOnly; SameSite=Strict` };
    }
    if (tokenMatches(headers[TOKEN_HEADER.toLowerCase()], token)) return null;
    if (browser && tokenMatches(cookieValue(headers.cookie, name), token)) return null;
    if (api) return { status: 401, code: 'unauthorized', text: UNAUTHORIZED_TEXT, page: false };
    if (browser && PAGE_PATH.test(pathname)) return { status: 401, code: 'unauthorized', text: UNAUTHORIZED_TEXT, page: true };
    return null;
  }

  return { token, browser, cookieName, check };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function pageLang(acceptLanguage) {
  const tags = String(acceptLanguage ?? '').split(',').map((s) => s.split(';')[0].trim()).filter((s) => s && s !== '*');
  return uiLangForLang('', tags);
}

export function hintResponse(headers = {}) {
  const lang = pageLang(headers['accept-language']);
  const { t } = createI18n(lang);
  const title = t(N_('Adresse mit Token öffnen'));
  const text = t(N_('Dieses Programm schützt seine Schnittstelle mit einem Token. Bitte die Adresse öffnen, die das Programm beim Start in der Konsole ausgibt (sie enthält „?token=…“).'));
  const body = `<!doctype html>\n<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>`
    + '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3f3f3;font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#222}'
    + 'main{max-width:34em;margin:1em;padding:1.5em 2em;background:#fff;border-top:4px solid #449841;box-shadow:0 1px 4px rgba(0,0,0,.2)}h1{margin:0 0 .5em;font-size:1.3em;font-weight:600}p{margin:0}</style>'
    + `</head><body><main><h1>${esc(title)}</h1><p>${esc(text)}</p></main></body></html>\n`;
  return {
    status: 401,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" },
    body,
  };
}
