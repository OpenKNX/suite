import { randomUUID } from 'node:crypto';
import { N_ } from '../../shared/core/i18n.js';
import { isLanguage } from '../../shared/core/ui-language.js';
import { gatewaySecretError, gatewaySecretOk, gatewayRefusal } from '../../shared/server/access/gateway.js';
import { checkHostAndOrigin } from '../../shared/server/access/host-guard.js';
import { createStaticFiles, createBuiltUi, LICENSES_FILE, LICENSES_TYPES } from '../../shared/server/static-files.js';
import { createNodeLanguageStore } from '../../shared/server/ui-language.js';
import { createDevHash, aboutVersion } from '../../shared/server/dev-version.js';
import { findMcpTokenRoute, mcpTokenPathKnown, mcpTokenRefusal, mcpTokenFailure } from '../../shared/server/mcp/token-http.js';
import { dataLayout } from '../../shared/repo/data-layout.mjs';
import { INSTRUCTIONS_MAX, INSTRUCTION_PARTS } from '../../shared/server/mcp/instructions.js';

const MAX_BODY = 64 * 1024;
const MAX_INSTRUCTIONS_BODY = 512 * 1024;
const PAGE = 'src/mcp/ui/index.html';
const ALLOW = ['src/mcp/ui/', 'src/shared/design/', 'src/shared/ui/', 'src/shared/core/', 'src/shared/assets/', 'src/shared/platform/', 'src/shared/device/'];
const FILES = ['src/shared/boot/splash.js', 'src/shared/boot/splash.css', LICENSES_FILE];

const json = (res, status, body, extra = {}) => {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(data);
};
const failure = (res, status, code, text, params = null, msg = text, extra = {}) => json(res, status, { error: { code, text, params, msg } }, extra);

class HttpError extends Error {
  constructor(status, code, text, params = null) { super(text); this.status = status; this.code = code; this.text = text; this.params = params; }
}
const notAllowed = () => new HttpError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));

function readJson(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reject(new HttpError(415, 'contentType', N_('Der Körper muss JSON sein (Content-Type application/json)')));
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > max) { over = true; chunks.length = 0; reject(new HttpError(413, 'tooLarge', N_('Die Anfrage ist zu groß'))); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new HttpError(400, 'badJson', N_('Der Körper ist kein gültiges JSON'))); }
    });
    req.on('error', reject);
  });
}

export function createMcpHandler({ dataRoot, gatewaySecret, publicPort = null, allowedHosts = [], uiDir = null, root = null, about = null, dev = false, heartbeatMs = 20000, err = (t) => console.error(t), extra = {} } = {}) {
  if (!dataRoot) throw new Error('createMcpHandler: dataRoot fehlt');
  const bad = gatewaySecretError(gatewaySecret);
  if (bad) throw Object.assign(new Error(bad), { code: 'GATEWAY_CONFIG' });
  if (!uiDir && !root) throw new Error('createMcpHandler: uiDir oder root fehlt');
  const { mcpToken = null, callLog = null, instructions = null } = extra;
  const boot = randomUUID();
  const streams = new Set();
  let running = false;
  let closed = false;
  let files = null;
  let language = null;
  let devHash = null;
  const off = [];

  function send(message) {
    const text = `data: ${JSON.stringify(message)}\n\n`;
    for (const res of [...streams]) { if (res.writableNeedDrain) { streams.delete(res); res.end(); } else res.write(text); }
  }

  function events(req, res) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    streams.add(res);
    const beat = setInterval(() => { if (!res.writableNeedDrain) res.write(': keepalive\n\n'); }, heartbeatMs);
    beat.unref?.();
    res.once('close', () => { clearInterval(beat); streams.delete(res); });
  }

  async function tokenRoute(req, res, route) {
    const hit = findMcpTokenRoute(req.method, route);
    if (!hit) throw notAllowed();
    const body = req.method === 'POST' || req.method === 'PATCH' ? await readJson(req) : undefined;
    try {
      return json(res, hit.route.status, hit.route.run(mcpToken, { id: hit.params.id, body }));
    } catch (e) {
      const f = mcpTokenFailure(e);
      return failure(res, f.status, f.body.code ?? 'internal', f.body.text, f.body.params ?? null, f.body.error);
    }
  }

  async function languageRoute(req, res) {
    const both = (lang) => ({ lang, descriptionInName: language.getDescription() === true });
    if (req.method === 'GET') return json(res, 200, both(language.get()));
    if (req.method !== 'PUT') throw notAllowed();
    const body = await readJson(req);
    const lang = body?.lang;
    const hasDesc = body?.descriptionInName !== undefined;
    if ((!hasDesc || lang !== undefined) && !isLanguage(lang)) throw new HttpError(400, 'invalid', N_('Ungültige Sprache.'));
    if (hasDesc && typeof body.descriptionInName !== 'boolean') throw new HttpError(400, 'invalid', N_('Ungültiger Wert.'));
    try {
      if (lang !== undefined) language.set(lang);
      if (hasDesc) language.setDescription(body.descriptionInName);
    } catch (e) { if (e?.name === 'LanguageError') throw new HttpError(e.status, 'invalid', e.text); throw e; }
    return json(res, 200, both(language.get()));
  }

  async function logSettingsRoute(req, res) {
    if (req.method === 'GET') return json(res, 200, callLog.settings());
    if (req.method !== 'PUT') throw notAllowed();
    const body = await readJson(req);
    try { return json(res, 200, callLog.setDays(body?.days)); } catch (e) {
      if (e?.code === 'invalid') throw new HttpError(400, 'invalid', N_('Ungültiger Wert.'));
      throw e;
    }
  }

  async function instructionsRoute(req, res, store) {
    const answer = ({ text, revision, updated_at, updated_by, previous }) => json(res, 200, { text, revision, max_length: INSTRUCTIONS_MAX, updated_at, updated_by, previous });
    if (req.method === 'GET' || req.method === 'HEAD') return answer(store.get());
    if (req.method !== 'PUT') throw notAllowed();
    const body = await readJson(req, MAX_INSTRUCTIONS_BODY);
    try { return answer(store.set({ text: body?.text, revision: body?.revision, by: { kind: 'user', name: '' } })); } catch (e) {
      if (e?.name !== 'InstructionsError') throw e;
      if (e.code === 'conflict') throw new HttpError(e.status, e.code, N_('Der Text wurde inzwischen geändert.'));
      if (e.code === 'tooLong') throw new HttpError(e.status, e.code, N_('Der Text darf höchstens {n} Zeichen lang sein.'), { n: INSTRUCTIONS_MAX });
      if (e.code === 'unsaved') throw new HttpError(e.status, e.code, N_('Der Text konnte nicht gespeichert werden.'));
      throw new HttpError(e.status, e.code, N_('Ungültiger Wert.'));
    }
  }

  async function api(req, res, route) {
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (mcpToken && mcpTokenPathKnown(route)) return tokenRoute(req, res, route);
    const part = instructions && INSTRUCTION_PARTS.find((p) => route === `/api/instructions/${p}`);
    if (part) return instructionsRoute(req, res, instructions[part]);
    if (route === '/api/language') return languageRoute(req, res);
    if (route === '/api/log') {
      if (!read) throw notAllowed();
      return json(res, 200, { entries: callLog?.list() ?? [] });
    }
    if (route === '/api/log/settings' && callLog) return logSettingsRoute(req, res);
    if (route === '/api/log/events') { if (req.method !== 'GET') throw notAllowed(); return events(req, res); }
    if (route === '/api/auth' && read) return json(res, 200, { required: false, ok: true });
    if (route === '/api/about') {
      if (!read) throw notAllowed();
      return json(res, 200, { ...aboutVersion(about?.version, devHash, about?.shownVersion), buildTime: about?.buildTime ?? null, desktop: false, suite: true, boot });
    }
    return failure(res, 404, 'notFound', N_('Unbekannte Adresse {path}'), { path: route }, `Unknown address ${route}`);
  }

  const crashed = (req, res, e) => {
    req.resume();
    if (res.headersSent) { res.destroy(); return; }
    if (e instanceof HttpError) { failure(res, e.status, e.code, e.text, e.params, e.text, e.status === 413 ? { Connection: 'close' } : {}); return; }
    err(`Error: ${e?.message ?? e}`);
    failure(res, 500, 'internal', N_('Interner Fehler: {reason}'), { reason: e?.code ?? e?.name ?? 'Error' }, 'Internal error');
  };

  function handler(req, res) {
    if (!running || closed) { res.statusCode = 503; res.setHeader('Connection', 'close'); res.end(); return; }
    try {
      if (!gatewaySecretOk(req.headers, gatewaySecret)) { const r = gatewayRefusal(); req.resume(); failure(res, r.status, r.code, r.text); return; }
      const refused = mcpTokenRefusal(req.headers);
      if (refused) { req.resume(); json(res, refused.status, refused.body); return; }
      if (checkHostAndOrigin(req.method, req.headers, allowedHosts, publicPort)) { req.resume(); failure(res, 403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt')); return; }
      const route = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (route.startsWith('/api/')) { api(req, res, route).catch((e) => crashed(req, res, e)); return; }
      if (files.serve(req, res, route)) return;
      failure(res, 404, 'notFound', N_('Unbekannte Adresse {path}'), { path: route }, `Unknown address ${route}`);
    } catch (e) { crashed(req, res, e); }
  }

  return {
    handler,
    async start() {
      if (running || closed) return;
      files = uiDir ? createBuiltUi(uiDir) : createStaticFiles({ root, allow: ALLOW, files: FILES, fileTypes: LICENSES_TYPES, pages: { '/': PAGE, '/index.html': PAGE }, revalidate: true });
      const layout = dataLayout(dataRoot).shared;
      language = createNodeLanguageStore({ file: layout.language, bak: layout.languageBak });
      devHash = about?.version ? null : createDevHash({ cwd: root ?? dataRoot, live: dev });
      if (callLog) off.push(callLog.on(send));
      if (instructions) for (const part of INSTRUCTION_PARTS) off.push(instructions[part].on((s) => send({ kind: 'instructions', part, revision: s.revision })));
      if (mcpToken?.access) off.push(mcpToken.access.onChange(() => send({ kind: 'access' })));
      running = true;
    },
    async close() {
      closed = true;
      for (const fn of off.splice(0)) fn();
      for (const res of streams) res.end();
      streams.clear();
    },
    ready: () => running && !closed,
  };
}
