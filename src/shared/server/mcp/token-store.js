import { MCP_TOKEN_MAX, MCP_TOKEN_NAME_MAX } from '../../core/mcp-token-client.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { writeFileAtomicDurable } from '../durable-write.js';

export const MCP_TOKEN_PREFIX = 'okx_mcp_';
export const MCP_TOKEN_BYTES = 32;
export const MCP_TOKEN_ID_BYTES = 9;
export { MCP_TOKEN_NAME_MAX, MCP_TOKEN_MAX };
export const LAST_USED_WRITE_MS = 10 * 60 * 1000;
const MIGRATED_NAME = 'MCP-Token';
const HASH = /^sha256:[0-9a-f]{64}$/;
const CONTROL = /[\p{Cc}\u2028\u2029]/u;

const sha256 = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest();
const iso = (ms) => new Date(ms).toISOString();
const textOrNull = (v) => v === null || v === undefined || typeof v === 'string';
const isObject = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const validHash = (h) => typeof h === 'string' && HASH.test(h);
const fold = (name) => name.normalize('NFC').toLowerCase();

export class McpTokenError extends Error {
  constructor(code) {
    super(`mcp token: ${code}`);
    this.name = 'McpTokenError';
    this.code = code;
  }
}

export function validTokenFile(o) {
  if (!isObject(o)) return false;
  if (o.version === 1) return (o.hash === null || validHash(o.hash)) && ['hint', 'createdAt', 'lastUsedAt', 'revokedAt'].every((k) => textOrNull(o[k]));
  return o.version === 2 && Array.isArray(o.tokens) && o.tokens.every((e) => isObject(e) && typeof e.id === 'string' && e.id !== '' && typeof e.name === 'string' && validHash(e.hash)
    && ['hint', 'createdAt', 'lastUsedAt'].every((k) => textOrNull(e[k])));
}

export function createMcpTokenStore({ file, bakFile, now = () => Date.now(), random = (n) => crypto.randomBytes(n), rename = null, writeEveryMs = LAST_USED_WRITE_MS, log = () => {} } = {}) {
  if (!file || !bakFile) throw new Error('createMcpTokenStore: file und bakFile fehlen');
  let tokens = null;
  let damaged = false;
  let fileUsable = false;
  const written = new Map();
  const revoked = new Set();

  const newId = () => Buffer.from(random(MCP_TOKEN_ID_BYTES)).toString('base64url');
  const entry = (e) => ({ id: e.id, name: e.name, hash: e.hash, hint: e.hint ?? null, createdAt: e.createdAt ?? null, lastUsedAt: e.lastUsedAt ?? null });
  const fromFile = (v) => {
    if (v.version === 2) return v.tokens.map(entry);
    return v.hash ? [entry({ ...v, id: newId(), name: MIGRATED_NAME })] : [];
  };
  const remember = () => { written.clear(); for (const e of tokens) written.set(e.id, e.lastUsedAt); };

  const read = (f) => {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { missing: true } : { bad: true }; }
    try { const v = JSON.parse(text); return validTokenFile(v) ? { ok: true, value: v } : { bad: true }; } catch { return { bad: true }; }
  };

  function load() {
    if (tokens || damaged) return;
    const main = read(file);
    if (main.ok) { tokens = fromFile(main.value); fileUsable = true; } else {
      const bak = read(bakFile);
      if (bak.ok) {
        tokens = fromFile(bak.value);
        if (main.bad) log('Warning: mcp token: file damaged, using backup');
      } else if (main.missing && bak.missing) tokens = [];
      else { damaged = true; log('Error: mcp token: file and backup damaged; no token is valid until a new one is created'); return; }
    }
    remember();
  }

  function save(next) {
    const data = `${JSON.stringify({ version: 2, tokens: next }, null, 2)}\n`;
    writeFileAtomicDurable(file, data, { backup: fileUsable ? bakFile : null, ...(rename && { rename }) });
    fileUsable = true;
    tokens = next;
    damaged = false;
    remember();
    try {
      writeFileAtomicDurable(bakFile, data, { ...(rename && { rename }) });
    } catch (e) {
      log(`Warning: mcp token: could not update backup: ${e?.message ?? e}`);
    }
  }

  const trySave = () => { try { save(tokens); } catch (e) { log(`Warning: mcp token: could not save last use: ${e?.message ?? e}`); } };

  const publicEntry = ({ id, name, hint, createdAt, lastUsedAt }) => ({ id, name, hint, createdAt, lastUsedAt });
  const publicList = () => (damaged
    ? { tokens: [], damaged: true }
    : { tokens: tokens.map(publicEntry).sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))) });

  function cleanName(name) {
    const text = typeof name === 'string' ? name.trim() : '';
    if (!text) throw new McpTokenError('nameMissing');
    if (CONTROL.test(text)) throw new McpTokenError('nameInvalid');
    if ([...text].length > MCP_TOKEN_NAME_MAX) throw new McpTokenError('nameTooLong');
    return text;
  }
  const assertFree = (list, name, ownId = null) => {
    if (list.some((e) => e.id !== ownId && fold(e.name) === fold(name))) throw new McpTokenError('nameTaken');
  };
  const find = (id) => {
    const found = damaged ? null : tokens.find((e) => e.id === id);
    if (!found) throw new McpTokenError('notFound');
    return found;
  };

  return {
    list() { load(); return publicList(); },

    create(name) {
      load();
      const clean = cleanName(name);
      const current = damaged ? [] : tokens;
      if (current.length >= MCP_TOKEN_MAX) throw new McpTokenError('tooMany');
      assertFree(current, clean);
      if (damaged) {
        const stamp = iso(now()).replace(/[-:]/g, '').replace(/\..*$/, '');
        try { if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.damaged-${stamp}`); } catch (e) { log(`Warning: mcp token: could not keep damaged file: ${e?.message ?? e}`); }
      }
      const token = `${MCP_TOKEN_PREFIX}${Buffer.from(random(MCP_TOKEN_BYTES)).toString('base64url')}`;
      const made = { id: newId(), name: clean, hash: `sha256:${sha256(token).toString('hex')}`, hint: `${MCP_TOKEN_PREFIX}…${token.slice(-4)}`, createdAt: iso(now()), lastUsedAt: null };
      save([...current, made]);
      return { token, ...publicEntry(made), ...publicList() };
    },

    rename(id, name) {
      load();
      find(id);
      const clean = cleanName(name);
      assertFree(tokens, clean, id);
      save(tokens.map((e) => (e.id === id ? { ...e, name: clean } : e)));
      return publicList();
    },

    revoke(id) {
      load();
      find(id);
      save(tokens.filter((e) => e.id !== id));
      for (const fn of [...revoked]) { try { fn(id); } catch (e) { log(`Warning: mcp token: revoke listener failed: ${e?.message ?? e}`); } }
      return publicList();
    },

    has(id) { load(); return !damaged && tokens.some((e) => e.id === id); },

    onRevoke(fn) { revoked.add(fn); return () => revoked.delete(fn); },

    verify(bearer) {
      load();
      if (damaged || typeof bearer !== 'string' || !bearer.startsWith(MCP_TOKEN_PREFIX)) return null;
      const given = sha256(bearer);
      const hit = tokens.find((e) => crypto.timingSafeEqual(given, Buffer.from(e.hash.slice('sha256:'.length), 'hex')));
      if (!hit) return null;
      const t = now();
      hit.lastUsedAt = iso(t);
      const last = Date.parse(written.get(hit.id));
      if (!(t - last < writeEveryMs)) trySave();
      return { id: hit.id, name: hit.name };
    },

    flush() {
      if (!tokens || damaged || tokens.every((e) => e.lastUsedAt === written.get(e.id))) return;
      trySave();
    },
  };
}
