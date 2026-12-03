import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { AsyncLocalStorage } from 'node:async_hooks';
import { renameAsync } from '../fs-retry.js';
import { busmonFromCemi } from '../../core/busmonitor.js';
import { CEMI } from '../../../shared/core/cemi.js';
import { iaText } from '../../../shared/core/knxip.js';

export const TELEGRAM_LOG_NAME = 'telegram.log';
export const TELEGRAM_LOG_MAX_BYTES = 10 * 1024 * 1024;
export const NO_ACTION = '-';
const MAX_PENDING_BYTES = 4 * 1024 * 1024;
export const ACTION_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ROTATE_RETRY_MS = 60 * 1000;
const READ_WAIT_MS = 1000;
export const STALL_MS = 1000;
const STALL_TICK_MS = 250;

const upTo = (p, ms) => new Promise((resolve) => { const t = setTimeout(resolve, ms); t.unref?.(); Promise.resolve(p).then(() => { clearTimeout(t); resolve(); }, () => { clearTimeout(t); resolve(); }); });

const text = (v) => { try { return String(v ?? ''); } catch { return '?'; } };
const json = (v) => { try { return JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() : x)) ?? text(v); } catch { return text(v); } };
const clean = (v) => text(v).replace(/[\t\r\n]+/g, ' ');
const tabs = (cols) => cols.map(clean).join('\t');
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const gaText = (v) => `${(v >> 11) & 31}/${(v >> 8) & 7}/${v & 255}`;

export function fieldCols(fields = {}) {
  return Object.entries(fields).filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${typeof v === 'object' ? json(v) : text(v)}`);
}

export function errorFields(e) {
  if (!e) return null;
  if (e instanceof Error) {
    const out = { name: e.name !== 'Error' ? e.name : undefined, code: e.code, message: e.message, detail: e.detail, params: e.params, status: e.status };
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== ''));
  }
  return typeof e === 'object' ? { ...e } : { message: text(e) };
}

export function describeCemi(cemi) {
  const b = Uint8Array.from(cemi ?? []);
  const code = b[0];
  const msg = code === CEMI.L_DATA_REQ ? 'req' : code === CEMI.L_DATA_IND ? 'ind' : code === CEMI.L_DATA_CON ? 'con' : `0x${(code ?? 0).toString(16).padStart(2, '0')}`;
  const out = { msg, src: '-', dst: '-', service: '-', transport: '-', hex: hex(b) };
  if (![CEMI.L_DATA_REQ, CEMI.L_DATA_IND, CEMI.L_DATA_CON].includes(code)) return out;
  if (code === CEMI.L_DATA_CON && b.length > 2 + b[1]) out.msg = (b[2 + b[1]] & 1) === 1 ? 'con:error' : 'con:ok';
  const copy = Uint8Array.from(b);
  copy[0] = CEMI.L_DATA_IND;
  const d = busmonFromCemi(copy);
  if (!d) return out;
  out.src = iaText(d.src);
  out.dst = d.group ? (d.dst === 0 ? 'broadcast' : gaText(d.dst)) : iaText(d.dst);
  out.service = d.serviceName ?? (Number.isInteger(d.apci) ? `APCI_0x${d.apci.toString(16)}` : '-');
  out.transport = d.transport ? `${d.transport}${d.seq !== null && d.seq !== undefined ? ` seq=${d.seq}` : ''}` : '-';
  return out;
}

const defaultIo = () => ({
  async size(file) { try { return (await fs.promises.stat(file)).size; } catch { return 0; } },
  async append(file, text) {
    try { await fs.promises.appendFile(file, text); } catch (e) {
      if (e?.code !== 'ENOENT') throw e;
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.appendFile(file, text);
    }
  },
  rename: (from, to) => renameAsync(from, to, { maxMs: 2000, log: () => {} }),
});

const exists = async (file) => { try { await fs.promises.access(file); return true; } catch { return false; } };

export function createTelegramLog({ file, enabled = () => false, info = () => ({}), now = () => new Date(), io = defaultIo(), maxBytes = TELEGRAM_LOG_MAX_BYTES, flushMs = 250, readWaitMs = READ_WAIT_MS, warn = () => {}, newId = () => crypto.randomBytes(6).toString('base64url'), stallMs = STALL_MS, stallTickMs = STALL_TICK_MS, clock = () => performance.now() } = {}) {
  if (!file) throw new Error('createTelegramLog: file fehlt');
  let buffer = [];
  let bufferBytes = 0;
  let pending = 0;
  let dropped = 0;
  let timer = null;
  let chain = Promise.resolve();
  let size = null;
  let headerDone = false;
  let warned = false;
  let rotateAfter = 0;
  let wasOn = false;
  const open = [];
  const context = new AsyncLocalStorage();
  const peers = new Map();

  const on = () => {
    let v = false;
    try { v = enabled() === true; } catch { v = false; }
    if (v && !wasOn) headerDone = false;
    wasOn = v;
    return v;
  };
  const stamp = () => now().toISOString();
  let stallTimer = null;
  let lastTick = 0;
  function watchStalls() {
    if (stallTimer || !(stallMs > 0)) return;
    lastTick = clock();
    stallTimer = setInterval(() => {
      try {
        const t = clock();
        const gap = t - lastTick;
        lastTick = t;
        if (gap - stallTickMs >= stallMs) for (const a of open) put([stamp(), a.id, 'NOTE', 'stall', `ms=${Math.round(gap)}`]);
      } catch { }
    }, stallTickMs);
    stallTimer.unref?.();
  }
  const stopStalls = () => { if (stallTimer && !open.length) { clearInterval(stallTimer); stallTimer = null; } };
  const currentId = () => open.at(-1)?.id ?? NO_ACTION;
  const live = (a) => (a && !a.ended && open.includes(a) ? a : null);
  const contextId = () => live(context.getStore())?.id ?? currentId();
  const peerOf = (cemi, out) => {
    try {
      const b = cemi;
      if (!b || b.length < 2) return null;
      const o = 2 + b[1];
      if (b.length < o + 6) return null;
      const group = !!(b[o + 1] & 0x80);
      const dst = (b[o + 4] << 8) | b[o + 5];
      const src = (b[o + 2] << 8) | b[o + 3];
      if (group) return `g:${dst}`;
      return out || b[0] === CEMI.L_DATA_CON ? `i:${dst}` : `i:${src}`;
    } catch { return null; }
  };
  const frameId = (cemi, out) => { const k = peerOf(cemi, out); const a = k ? live(peers.get(k)) : null; return a ? a.id : contextId(); };

  function headerLine(extra = {}, at = stamp()) {
    let i = {};
    try { i = info() ?? {}; } catch { }
    return `${tabs([at, NO_ACTION, 'HEAD', 'HEAD', ...fieldCols({ editor: i.version ?? 'Entwicklungsstand', build: i.buildTime, platform: i.platform, node: i.node, ...extra })])}\n`;
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!buffer.length) return chain;
    const text = buffer.join('');
    const bytes = bufferBytes;
    buffer = [];
    bufferBytes = 0;
    pending += bytes;
    chain = chain.then(() => writeChunk(text)).catch(() => {}).then(() => { pending -= bytes; });
    return chain;
  }

  async function writeChunk(text) {
    try {
      if (size === null) size = await io.size(file);
      let out = text;
      if (size >= maxBytes && now().getTime() >= rotateAfter) {
        try {
          await io.rename(file, `${file}.1`);
          size = 0;
          out = headerLine({ rotated: 1 }) + text;
        } catch (e) {
          rotateAfter = now().getTime() + ROTATE_RETRY_MS;
          if (!warned) { warned = true; try { warn(`telegram.log: ${e?.message ?? e}`); } catch { } }
        }
      }
      if (size >= 3 * maxBytes) return;
      if (dropped > 0) { out += `${tabs([stamp(), NO_ACTION, 'NOTE', 'dropped', `lines=${dropped}`])}\n`; dropped = 0; }
      await io.append(file, out);
      size += Buffer.byteLength(out);
      warned = false;
    } catch (e) {
      size = null;
      if (!warned) { warned = true; try { warn(`telegram.log: ${e?.message ?? e}`); } catch { } }
    }
  }

  function put(cols) {
    try {
      if (!on()) { headerDone = false; return; }
      if (pending + bufferBytes > MAX_PENDING_BYTES) { dropped++; return; }
      let line = '';
      if (!headerDone) { headerDone = true; line += headerLine({}, cols[0]); }
      line += `${tabs(cols)}\n`;
      buffer.push(line);
      bufferBytes += line.length;
      if (bufferBytes >= 64 * 1024) flush();
      else if (!timer) { timer = setTimeout(flush, flushMs); timer.unref?.(); }
    } catch { }
  }

  function op(id, event, fields) { try { put([stamp(), id, 'OP', event, ...fieldCols(fields)]); } catch { } }

  function begin(meta = {}) {
    let id;
    let fields = {};
    try { ({ id = newId(), ...fields } = meta ?? {}); } catch { id = text(Math.random()); }
    const a = { id, ended: false, outcome: null };
    open.push(a);
    const within = (fn) => context.run(a, fn);
    op(id, 'begin', fields);
    watchStalls();
    return {
      id,
      device: (event, f) => op(id, event, f),
      note: (event, f) => { try { put([stamp(), id, 'NOTE', event, ...fieldCols(f)]); } catch { } },
      result: (outcome) => { a.outcome = outcome; },
      within,
      end(outcome = a.outcome ?? { result: 'ok' }) {
        if (a.ended) return;
        a.ended = true;
        const i = open.indexOf(a);
        if (i >= 0) open.splice(i, 1);
        for (const [k, v] of [...peers]) if (v === a) peers.delete(k);
        stopStalls();
        try {
          const { error, ...rest } = outcome ?? {};
          const e = errorFields(error);
          op(id, 'end', { ...rest, ...(e && { code: e.code, error: e }) });
        } catch { }
      },
    };
  }

  async function run(meta, fn) {
    const action = begin(meta);
    return action.within(async () => {
      try {
        const r = await fn(action);
        action.end();
        return r;
      } catch (e) {
        action.end(e?.name === 'AbortError' ? { result: 'cancelled' } : { result: 'error', error: e });
        throw e;
      }
    });
  }

  async function files() {
    await upTo(flush(), readWaitMs);
    const list = [];
    for (const f of [`${file}.1`, file]) if (await exists(f)) list.push(f);
    return list;
  }

  async function* linesOf(list) {
    for (const f of list) {
      const input = fs.createReadStream(f, { encoding: 'utf8' });
      const rl = readline.createInterface({ input, crlfDelay: Infinity });
      try { for await (const line of rl) if (line) yield line; } finally { rl.close(); input.destroy(); }
    }
  }

  async function actions() {
    const byId = new Map();
    let head = null;
    for await (const line of linesOf(await files())) {
      const c = line.split('\t');
      if (c[2] === 'HEAD') { head = line; continue; }
      const id = c[1];
      if (!id || id === NO_ACTION) continue;
      let a = byId.get(id);
      if (!a) { a = { id, kind: null, device: null, product: null, app: null, project: null, startedAt: c[0], finishedAt: null, result: null, code: null, error: null, lines: 0, open: false, head }; byId.set(id, a); }
      a.lines++;
      if (c[2] !== 'OP') continue;
      const kv = Object.fromEntries(c.slice(4).map((x) => { const i = x.indexOf('='); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]; }));
      if (c[3] === 'begin') { a.startedAt = c[0]; a.head = head; for (const k of ['kind', 'device', 'product', 'app', 'project']) a[k] = kv[k] ?? null; }
      else if (c[3] === 'end') { a.finishedAt = c[0]; a.result = kv.result ?? null; a.code = kv.code ?? null; a.error = kv.error ?? null; }
    }
    for (const a of open) byId.get(a.id) && (byId.get(a.id).open = true);
    return [...byId.values()].reverse();
  }

  async function pushTo(out, text) {
    if (out.destroyed || out.writableEnded) throw Object.assign(new Error('Empfänger beendet'), { name: 'AbortError' });
    if (out.write(text)) return;
    await new Promise((resolve) => { const done = () => { out.off('drain', done); out.off('close', done); resolve(); }; out.on('drain', done); out.on('close', done); });
  }

  async function writeAll(out) {
    let total = 0;
    for (const f of await files()) {
      if (out.destroyed) break;
      await new Promise((resolve, reject) => {
        const rs = fs.createReadStream(f);
        const stop = () => { rs.destroy(); resolve(); };
        out.once('close', stop);
        rs.on('data', (chunk) => { total += chunk.length; if (!out.write(chunk)) { rs.pause(); out.once('drain', () => rs.resume()); } });
        rs.on('end', () => { out.off('close', stop); resolve(); });
        rs.on('error', (e) => { out.off('close', stop); rs.destroy(); reject(e); });
      });
    }
    return total;
  }

  async function writeAction(idOrEntry, out) {
    const id = typeof idOrEntry === 'object' && idOrEntry ? idOrEntry.id : String(idOrEntry);
    if (!ACTION_ID_RE.test(id)) return null;
    const entry = typeof idOrEntry === 'object' && idOrEntry ? idOrEntry : (await actions()).find((a) => a.id === id);
    if (!entry) return null;
    try {
      await pushTo(out, `${entry.head ?? headerLine({ note: 'header-missing' }).trimEnd()}\n`);
      for await (const line of linesOf(await files())) {
        if (line.split('\t', 3)[1] === id) await pushTo(out, `${line}\n`);
      }
    } catch (e) { if (e?.name !== 'AbortError') throw e; }
    return entry;
  }

  function actionFileName(entry) {
    const when = String(entry.startedAt ?? '').slice(0, 19).replace(/[-:]/g, '').replace('T', '-') || 'unbekannt';
    const part = (v, fallback) => (String(v ?? '').split(',')[0].replace(/[^A-Za-z0-9._-]/g, '_') || fallback);
    return `telegram-${when}-${part(entry.device, 'bus')}-${part(entry.kind, 'aktion')}.log`;
  }

  return {
    enabled: on,
    file,
    frame({ dir, cemi, conn = '', own = '' }) {
      try {
        if (!on()) { headerDone = false; return; }
        const d = describeCemi(cemi);
        put([stamp(), frameId(cemi, dir === 'out'), 'FRAME', dir === 'out' ? '→' : '←', d.msg, conn, own || '-', d.src, d.dst, d.service, d.transport, d.hex]);
      } catch { }
    },
    conn(event, conn = '', fields = {}) { try { put([stamp(), contextId(), 'CONN', event, conn, ...fieldCols(fields)]); } catch { } },
    note(cemi) {
      try {
        const a = live(context.getStore());
        const k = a ? peerOf(cemi, true) : null;
        if (k) peers.set(k, a);
      } catch { }
    },
    begin, run,
    flush,
    async status() {
      const list = await files();
      let bytes = 0;
      for (const f of list) { try { bytes += (await fs.promises.stat(f)).size; } catch { } }
      return { enabled: on(), path: file, exists: list.length > 0, size: bytes, files: list.length };
    },
    actions, writeAll, writeAction, actionFileName,
  };
}
