
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { N_ } from '../../../../shared/core/i18n.js';
import { nextAt, StoreError } from './base.js';
import { isMissing, readOrMissing, unreadableError } from '../read-safe.js';
import { onDropMemory } from './derive.js';
import { late } from './ctx.js';
import { commitStaged, discardStaged, PLAIN, rawPath, readBytes, SECRET, stageAtomic, writeAtomic } from './io.js';
import { resetLoaded } from './checks.js';
import { carryRuntime, changedInstances, isInstallationFile, normText, toBytes, toText } from './history-xml.js';
import { applyHunks, diffBytes } from './history-diff.js';
import { hashValues, setTodoIds, todoIdsOf } from './xml-read.js';

export const HISTORY_LIMITS = { steps: 200, bytes: 64 * 1024 * 1024, total: 256 * 1024 * 1024 };
const DROP_REASONS = new Set(['lock', 'delete', 'close', 'takeover']);

class Blob {
  constructor(raw, z = null) { this.raw = raw; this.z = z; this.len = raw ? raw.length : 0; this.sha = null; this.dead = false; this.failed = false; this.packing = false; this.keep = false; }
  get size() { return this.raw ? this.raw.length : this.z.length; }
}
const sha = (buf) => (buf ? crypto.createHash('sha1').update(buf).digest('base64') : '');
const shaOf = (b) => b.sha ?? (b.raw ? (b.sha = sha(b.raw)) : null);
function compact(buf) {
  if (!buf) return null;
  const b = new Blob(null, zlib.deflateSync(buf, { level: 1 }));
  b.len = buf.length;
  b.sha = sha(buf);
  return b;
}
const rawBlob = (buf) => (buf ? new Blob(buf) : null);
const inflate = (b) => (!b ? null : b.raw ?? zlib.inflateSync(b.z));
function sameBlob(a, b) {
  if (a === null || b === null) return a === b;
  if (a === b) return true;
  if (a.len !== b.len) return false;
  if (a.raw && b.raw) return a.raw.equals(b.raw);
  return shaOf(a) === shaOf(b);
}
const blobIs = (a, buf) => (!a ? !buf : !!buf && a.len === buf.length && (a.raw ? a.raw.equals(buf) : a.sha === sha(buf)));
const readRaw = readOrMissing;
const PACK_RATIO = 10;
const HUNK_COST = 24;
function bytesOf(H) {
  const seen = new Set();
  let n = 0;
  const add = (b) => { if (b && !seen.has(b)) { seen.add(b); n += b.raw && !b.failed && !b.keep ? Math.ceil(b.raw.length / PACK_RATIO) : b.size; } };
  for (const s of H.steps) {
    for (const e of s.files.values()) {
      if (e.kind === 'xml') { for (const d of [e.gap, e.fwd]) if (d) { add(d.blob); n += HUNK_COST * (d.list?.length ?? 0); } } else { add(e.before); add(e.after); }
    }
  }
  for (const ch of H.chains.values()) add(ch.shadow);
  return n;
}
const dead = (b) => { if (b) { b.dead = true; if (!b.packing) { b.raw = null; b.z = null; } } };
function kill(H) {
  if (!H) return;
  for (const s of H.steps) for (const e of s.files.values()) { if (e.kind === 'xml') { dead(e.gap?.blob); dead(e.fwd?.blob); } else { dead(e.before); dead(e.after); } }
  for (const ch of H.chains.values()) dead(ch.shadow);
}

const SMALL = 1024;
function dataBlob(buf) { const b = new Blob(buf); if (buf.length < SMALL) b.keep = true; return b; }
function makeDelta(oldBuf, newBuf) {
  if (oldBuf && newBuf) {
    let d = null;
    try { d = diffBytes(oldBuf, newBuf); } catch { d = null; }
    if (d) return { full: false, list: d.list, oldLen: oldBuf.length, newLen: newBuf.length, oldSha: sha(oldBuf), newSha: sha(newBuf), blob: dataBlob(d.data) };
  }
  const o = oldBuf ?? Buffer.alloc(0);
  const n = newBuf ?? Buffer.alloc(0);
  return { full: true, oldNull: !oldBuf, newNull: !newBuf, oldLen: o.length, newLen: n.length, oldSha: sha(oldBuf), newSha: sha(newBuf), blob: dataBlob(Buffer.concat([o, n])) };
}
export { makeDelta as _makeDelta, applyDelta as _applyDelta };
function applyDelta(base, d, forward) {
  const data = inflate(d.blob);
  let out;
  if (d.full) out = (forward ? d.newNull : d.oldNull) ? null : forward ? data.subarray(d.oldLen, d.oldLen + d.newLen) : data.subarray(0, d.oldLen);
  else {
    if (!base) throw new Error('Kein Stand für die Hunks');
    if (base.length !== (forward ? d.oldLen : d.newLen)) throw new Error('Grundstand passt nicht zum Delta');
    out = applyHunks(base, d.list, data, forward);
  }
  if ((out ? out.length : 0) !== (forward ? d.newLen : d.oldLen) || sha(out) !== (forward ? d.newSha : d.oldSha)) throw new Error('Ergebnis passt nicht zum Delta');
  return out;
}

const ROUTE_LABELS = [
  ['PUT', /^\/devices\/([^/]+)\/state$/, N_('Parameter geändert'), 'device'],
  ['POST', /^\/devices\/([^/]+)\/duplicate$/, N_('Gerät dupliziert'), 'device'],
  ['POST', /^\/devices\/([^/]+)\/reconstruct$/, N_('Gerät aus dem Gerät übernommen'), 'device'],
  ['POST', /^\/devices\/([^/]+)\/application\/jobs$/, N_('Applikation gewechselt'), 'device'],
  ['POST', /^\/devices\/([^/]+)\/links/, N_('Verknüpfung geändert'), 'device'],
  ['DELETE', /^\/devices\/([^/]+)\/links/, N_('Verknüpfung entfernt'), 'device'],
  ['PATCH', /^\/devices\/([^/]+)\/links/, N_('Verknüpfung geändert'), 'device'],
  ['PATCH', /^\/devices\/([^/]+)\/coms/, N_('Kommunikationsobjekt geändert'), 'device'],
  ['PATCH', /^\/devices\/([^/]+)\/tunnels/, N_('Tunnel geändert'), 'device'],
  ['POST', /^\/devices\/([^/]+)\/certificate$/, N_('Gerätezertifikat geändert'), 'device'],
  ['POST', /^\/devices$/, N_('Gerät hinzugefügt'), 'device'],
  ['DELETE', /^\/devices\/([^/]+)$/, N_('Gerät gelöscht'), 'device'],
  ['PATCH', /^\/devices\/([^/]+)$/, N_('Gerät geändert'), 'device'],
  ['POST', /^\/keyring\/import$/, N_('Schlüsselbund importiert'), 'project'],
  ['POST', /^\/certificates$/, N_('Gerätezertifikat hinzugefügt'), 'project'],
  ['DELETE', /^\/certificates\//, N_('Gerätezertifikat entfernt'), 'project'],
  ['POST', /^\/group-addresses\/import$/, N_('Gruppenadressen importiert'), 'project'],
  ['POST', /^\/group-addresses/, N_('Gruppenadresse geändert'), 'groupAddress'],
  ['PATCH', /^\/group-addresses/, N_('Gruppenadresse geändert'), 'groupAddress'],
  ['PUT', /^\/group-addresses/, N_('Gruppenadressen geändert'), 'project'],
  ['DELETE', /^\/group-addresses/, N_('Gruppenadresse gelöscht'), 'groupAddress'],
  ['POST', /^\/topology/, N_('Topologie geändert'), 'topology'],
  ['PATCH', /^\/topology/, N_('Topologie geändert'), 'topology'],
  ['DELETE', /^\/topology/, N_('Topologie geändert'), 'topology'],
  ['POST', /^\/buildings/, N_('Gebäude geändert'), 'space'],
  ['PATCH', /^\/buildings/, N_('Gebäude geändert'), 'space'],
  ['DELETE', /^\/buildings/, N_('Gebäude geändert'), 'space'],
  ['POST', /^\/functions/, N_('Funktion geändert'), 'function'],
  ['PATCH', /^\/functions/, N_('Funktion geändert'), 'function'],
  ['DELETE', /^\/functions/, N_('Funktion geändert'), 'function'],
  ['POST', /^\/trades/, N_('Gewerk geändert'), 'trade'],
  ['PATCH', /^\/trades/, N_('Gewerk geändert'), 'trade'],
  ['PUT', /^\/trades/, N_('Gewerk geändert'), 'trade'],
  ['DELETE', /^\/trades/, N_('Gewerk geändert'), 'trade'],
  ['POST', /^\/todos/, N_('Aufgabe geändert'), 'todo'],
  ['PATCH', /^\/todos/, N_('Aufgabe geändert'), 'todo'],
  ['DELETE', /^\/todos/, N_('Aufgabe geändert'), 'todo'],
  ['PUT', /^\/cover$/, N_('Projektbild geändert'), 'project'],
  ['DELETE', /^\/cover$/, N_('Projektbild entfernt'), 'project'],
  ['POST', /^\/catalog/, N_('Projektkatalog geändert'), 'catalog'],
  ['DELETE', /^\/catalog/, N_('Projektkatalog geändert'), 'catalog'],
  ['PATCH', /^\/?$/, N_('Projekteigenschaften geändert'), 'project'],
];
const DEFAULT_LABEL = N_('Änderung');
const UNRECORDED = /^\/attachments(\/|$)/;

function clean(v, depth = 0) {
  if (typeof v === 'string') return v.slice(0, 300);
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return v;
  if (depth >= 4) return null;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => clean(x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 20).map(([k, x]) => [k.slice(0, 40), clean(x, depth + 1)]));
  return null;
}
export function parseStepHeader(value) {
  if (typeof value !== 'string' || !value || value.length > 2800) return {};
  try {
    const j = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!j || typeof j !== 'object') return {};
    const out = {};
    if (j.label && typeof j.label.key === 'string') out.label = { key: j.label.key.slice(0, 300), params: clean(j.label.params && typeof j.label.params === 'object' ? j.label.params : {}) };
    if (j.object && typeof j.object === 'object') out.object = clean(j.object);
    if (j.jump && typeof j.jump === 'object') out.jump = clean(j.jump);
    return out;
  } catch { return {}; }
}

function createdIds(body) {
  if (!body || typeof body !== 'object') return [];
  if (Array.isArray(body)) return body.flatMap(createdIds);
  const id = body.id ?? body.attachment?.id ?? body.attachment?.name;
  return typeof id === 'string' || typeof id === 'number' ? [String(id)] : [];
}

export function createHistory(ctx) {
  const { histories } = ctx;
  const limits = { ...HISTORY_LIMITS, ...(ctx.historyLimits ?? {}) };
  const { boxOf, dirOf, readXmlProject, xmlDeviceState, writeView, refreshSummary, restoreRawFiles, dropRawCaches } = late(ctx, 'boxOf', 'dirOf', 'readXmlProject', 'xmlDeviceState', 'writeView', 'refreshSummary', 'restoreRawFiles', 'dropRawCaches');
  const als = new AsyncLocalStorage();
  let seq = 0;
  const pending = new Set();

  const holderIs = (prj, win) => !!win && ctx.editHolder?.(prj)?.win === win;
  const histOf = (prj, win) => { const H = histories.get(prj); return H && H.win === win ? H : null; };
  const newHist = (win) => ({ win, era: 0, rev: 0, steps: [], chains: new Map(), cursor: -1, cleared: null, dropped: 0, bytes: 0, seq: 0, used: Date.now() });

  function scope(info, res, next) {
    const { prj, win } = info;
    if (!holderIs(prj, win) || UNRECORDED.test(info.sub)) return next();
    const route = ROUTE_LABELS.find(([m, re]) => m === info.method && re.test(info.sub));
    const [, , label, kind] = route ?? [];
    const id = route ? route[1].exec(info.sub)?.[1] : undefined;
    const sc = {
      prj, win, op: info.op ?? `r${++seq}`, done: false, step: null, merging: false, touched: new Set(), loadedReset: new Set(), cleared: null, dropped: 0, ownLabel: !!info.step?.label,
      meta: {
        label: info.step?.label ?? { key: label ?? DEFAULT_LABEL, params: {} },
        object: info.step?.object ?? (kind ? { kind, ...(id && { id }) } : null),
        jump: info.step?.jump ?? null,
      },
    };
    if (sc.meta.jump?.selectCreated) {
      const json = res.json;
      res.json = function captured(body) { if (this.statusCode < 400) sc.created = createdIds(body); return json.call(this, body); };
    }
    const writeHead = res.writeHead;
    res.writeHead = function patched(...args) {
      try {
        finish(sc);
        const h = headerOf(sc);
        if (h && !this.headersSent) this.setHeader('X-OpenKNX-History', JSON.stringify(h));
      } catch { }
      return writeHead.apply(this, args);
    };
    res.once('close', () => { try { finish(sc); } catch { } });
    return als.run(sc, next);
  }
  const loadedReset = (prj, ids) => { const sc = als.getStore(); if (sc && !sc.done && sc.prj === prj) for (const id of ids) sc.loadedReset.add(id); };
  const exit = (fn) => als.exit(fn);
  const active = (prj) => { const sc = als.getStore(); return sc && !sc.done && sc.prj === prj && holderIs(prj, sc.win) ? sc : null; };
  const setLabel = (prj, label) => {
    const sc = active(prj);
    if (!sc || sc.ownLabel || sc.merging) return;
    sc.meta.label = label;
    if (sc.step) sc.step.label = label;
  };

  function stepOf(sc) {
    if (sc.step) return sc.step;
    let H = histories.get(sc.prj);
    if (H && H.win !== sc.win) { kill(H); histories.delete(sc.prj); H = null; }
    sc.era = H?.era ?? 0;
    const last = H?.steps[H.cursor];
    if (last && H.cursor === H.steps.length - 1 && last.op === sc.op) {
      sc.step = last;
      sc.merging = true;
      if (!last.todos) last.todos = { before: todoIdsOf(sc.prj), after: null };
    } else {
      sc.step = { id: null, op: sc.op, era: sc.era, at: new Date().toISOString(), label: sc.meta.label, object: sc.meta.object, jump: sc.meta.jump, files: new Map(), bytes: 0, todos: { before: todoIdsOf(sc.prj), after: null } };
    }
    return sc.step;
  }
  function recordXml(prj, items) {
    const sc = active(prj);
    if (!sc) return;
    const step = stepOf(sc);
    for (const it of items) {
      const key = `project/${it.name}`;
      const e = step.files.get(key);
      if (e) { e.pa = it.after; if (e.fwd) e.reopen = true; continue; }
      step.files.set(key, { kind: 'xml', name: it.name, key, pb: it.before, pa: it.after, gap: null, fwd: null, reopen: false });
    }
    step.changedIds = null;
  }
  const recording = (prj) => !!active(prj);
  function readRawOrAbort(abs) {
    try { return readRaw(abs); } catch (e) {
      throw unreadableError('historyUnreadable', N_('Eine Projektdatei ist gerade nicht lesbar ({detail}) – die Änderung wurde nicht ausgeführt, bitte erneut versuchen.'), { detail: String(e?.code ?? e?.message ?? e) });
    }
  }
  function touchFile(prj, abs, { loose = false } = {}) {
    const sc = active(prj);
    if (!sc) return;
    const rel = path.relative(dirOf(prj), abs).split(path.sep).join('/');
    const key = `file/${rel}`;
    const step = stepOf(sc);
    if (!step.files.has(key)) step.files.set(key, { kind: 'file', rel, abs, loose, before: compact(readRawOrAbort(abs)), after: null });
    sc.touched.add(key);
  }

  function finish(sc) {
    if (sc.done) return;
    sc.done = true;
    const step = sc.step;
    if (!step) return;
    if (sc.created?.length && step.jump && typeof step.jump === 'object') {
      const all = [...(step.createdIds ?? []), ...sc.created];
      step.createdIds = all;
      step.jump = { ...step.jump, created: all.length === 1 ? all[0] : all };
    }
    if (step.todos) {
      step.todos.after = todoIdsOf(sc.prj);
      if (JSON.stringify(step.todos.before) === JSON.stringify(step.todos.after)) step.todos = null;
    }
    try {
      for (const key of sc.touched) {
        const e = step.files.get(key);
        if (e) e.after = compact(readRaw(e.abs));
      }
    } catch {
      clear(sc.prj, 'replaced', sc);
      return;
    }
    let H = histories.get(sc.prj);
    if (sc.merging && !(H && H.win === sc.win && H.steps.includes(step))) { sc.step = null; return; }
    try {
      for (const [key, e] of [...step.files]) {
        if (e.kind === 'xml') {
          if (!e.pa) continue;
          if (e.reopen) e.pb = reconstructBefore(H, key, e);
          if (e.pb && e.pb.equals(e.pa)) { if (e.reopen) unchain(H, key, e); step.files.delete(key); }
        } else if (e.loose ? (e.before === null) === (e.after === null) : sameBlob(e.before, e.after)) step.files.delete(key);
      }
    } catch {
      clear(sc.prj, 'replaced', sc);
      return;
    }
    if (!step.files.size) {
      if (sc.merging) sc.step = null;
      if (H) { H.bytes = bytesOf(H); for (const ch of H.chains.values()) schedulePack(sc.prj, ch.shadow); }
      return;
    }
    if (!H) { H = newHist(sc.win); histories.set(sc.prj, H); }
    if (!sc.merging) {
      H.steps.length = H.cursor + 1;
      for (const [key] of H.chains) if (!chainOf(H, key).list.length) { dead(H.chains.get(key).shadow); H.chains.delete(key); }
      releaseKeep(H);
      step.id = `s${++H.seq}`;
      H.steps.push(step);
      H.cursor = H.steps.length - 1;
    }
    for (const [key, e] of step.files) if (e.kind === 'xml' && e.pa) seal(H, key, e);
    step.changedIds = null;
    H.bytes = bytesOf(H);
    H.cleared = null;
    H.rev++;
    H.used = Date.now();
    enforce(sc.prj, H, sc);
    if (histories.get(sc.prj) === H && H.steps.includes(step)) schedule(sc.prj, H, step);
  }

  function chainOf(H, key, cursor = H.cursor) {
    const list = [];
    let pos = 0;
    H.steps.forEach((s, i) => {
      const e = s.files.get(key);
      if (e && e.kind === 'xml' && e.fwd) { list.push(e); if (i <= cursor) pos++; }
    });
    return { list, pos };
  }
  function seal(H, key, e) {
    const ch = H.chains.get(key);
    if (e.reopen) {
      e.fwd = makeDelta(e.pb, e.pa);
    } else {
      const first = !ch || !chainOf(H, key).list.length;
      let gap = null;
      if (!first && !(ch.shadow ? blobIs(ch.shadow, e.pb) : !e.pb)) gap = makeDelta(inflate(ch.shadow), e.pb);
      e.gap = gap;
      e.fwd = makeDelta(e.pb, e.pa);
    }
    if (ch) dead(ch.shadow);
    H.chains.set(key, { shadow: rawBlob(e.pa) });
    e.keepBefore = e.pb;
    e.pb = null;
    e.pa = null;
    e.reopen = false;
  }
  function releaseKeep(H, except = null) { for (const s of H.steps) if (s !== except) for (const e of s.files.values()) if (e.kind === 'xml') e.keepBefore = null; }
  function reconstructBefore(H, key, e) {
    const ch = H.chains.get(key);
    const { list, pos } = chainOf(H, key);
    if (!ch || list[list.length - 1] !== e || pos !== list.length) throw new Error('Kette passt nicht');
    if (e.keepBefore) return e.keepBefore;
    return applyDelta(inflate(ch.shadow), e.fwd, false);
  }
  function unchain(H, key, e) {
    const { list } = chainOf(H, key);
    const ch = H.chains.get(key);
    if (ch) dead(ch.shadow);
    if (list.length <= 1) { H.chains.delete(key); return; }
    const state = e.gap ? applyDelta(e.pb, e.gap, false) : e.pb;
    H.chains.set(key, { shadow: rawBlob(state) });
  }
  function dropStep(prj, H) {
    const s = H.steps[0];
    if (!s) return;
    for (const e of s.files.values()) {
      if (e.kind !== 'xml' || !e.fwd) continue;
      const { list, pos } = chainOf(H, e.key);
      const ch = H.chains.get(e.key);
      if (!ch || list[0] !== e) continue;
      if (list.length === 1) { dead(ch.shadow); H.chains.delete(e.key); continue; }
      const next = list[1];
      if (pos <= 1) {
        let t = inflate(ch.shadow);
        if (pos === 0) t = applyDelta(t, e.fwd, true);
        if (next.gap) t = applyDelta(t, next.gap, true);
        dead(ch.shadow);
        ch.shadow = rawBlob(t);
        schedulePack(prj, ch.shadow);
      }
      next.gap = null;
    }
  }

  function schedule(prj, H, step) {
    for (const e of step.files.values()) {
      if (e.kind === 'xml') { schedulePack(prj, e.gap?.blob); schedulePack(prj, e.fwd?.blob); } else { schedulePack(prj, e.before); schedulePack(prj, e.after); }
    }
    for (const ch of H.chains.values()) schedulePack(prj, ch.shadow);
  }
  function schedulePack(prj, b) { if (b && b.raw && !b.packing && !b.failed && !b.keep && !b.dead) pack(prj, b); }
  function pack(prj, b) {
    b.packing = true;
    const raw = b.raw;
    const settled = new Promise((resolve) => {
      zlib.deflate(raw, { level: 1, chunkSize: 1024 * 1024 }, (err, z) => {
        try { exit(() => packed(prj, b, raw, err, z)); } catch { } finally { resolve(); }
      });
    });
    const done = settled.then(() => { pending.delete(done); });
    pending.add(done);
  }
  function packed(prj, b, raw, err, z) {
    b.packing = false;
    if (b.dead) { b.raw = null; b.z = null; return; }
    if (err || !z) b.failed = true;
    else { shaOf(b); b.z = z; b.raw = null; }
    const H = histories.get(prj);
    if (H) { H.bytes = bytesOf(H); enforce(prj, H, null); }
  }
  function stats(prj) {
    const H = histories.get(prj);
    if (!H) return { steps: 0, bytes: 0, full: 0, fullFiles: [] };
    const fullFiles = [];
    for (const s of H.steps) for (const e of s.files.values()) if (e.kind === 'xml' && (e.fwd?.full || e.gap?.full)) fullFiles.push(e.name);
    return { steps: H.steps.length, bytes: bytesOf(H), full: fullFiles.length, fullFiles };
  }
  async function idle() { while (pending.size) await Promise.all([...pending]); }
  const ABORT = Symbol('abbruch');
  function enforce(prj, H, sc) { try { enforceLimits(prj, H, sc); } catch (e) { if (e !== ABORT) throw e; } }
  function enforceLimits(prj, H, sc) {
    let dropped = 0;
    const dropOldest = () => {
      if (H.cursor < 0) { clear(prj, 'limit', sc); throw ABORT; }
      try { dropStep(prj, H); } catch { clear(prj, 'limit', sc); throw ABORT; }
      H.steps.shift(); H.cursor = Math.max(-1, H.cursor - 1); H.bytes = bytesOf(H); dropped++;
    };
    while (H.steps.length > limits.steps || (H.bytes > limits.bytes && H.steps.length > 1)) dropOldest();
    if (H.bytes > limits.bytes) { clear(prj, 'limit', sc); return; }
    let total = [...histories.values()].reduce((n, x) => n + x.bytes, 0);
    while (total > limits.total) {
      const [other] = [...histories.entries()].filter(([k, x]) => k !== prj && x.steps.length).sort((a, b) => a[1].used - b[1].used);
      if (other) { total -= other[1].bytes; clear(other[0], 'limit', null); } else if (H.steps.length > 1) { dropOldest(); total = [...histories.values()].reduce((n, x) => n + x.bytes, 0); } else { clear(prj, 'limit', sc); break; }
    }
    if (dropped) { H.dropped += dropped; if (sc) sc.dropped += dropped; else H.noticeDropped = (H.noticeDropped ?? 0) + dropped; H.rev++; }
  }
  function headerOf(sc) {
    const H = histories.get(sc.prj);
    const reset = sc.loadedReset?.size ? { loadedReset: [...sc.loadedReset] } : {};
    if (!H || H.win !== sc.win) return { rev: 0, ...(sc.cleared && { cleared: sc.cleared }), ...reset };
    const cleared = sc.cleared ?? H.noticeCleared;
    const dropped = (sc.dropped || 0) + (H.noticeDropped ?? 0);
    H.noticeCleared = null;
    H.noticeDropped = 0;
    const inList = sc.step?.id && H.steps.includes(sc.step);
    return { rev: H.rev, ...(inList && { step: sc.step.id }), ...(cleared && { cleared }), ...(dropped && { dropped }), ...reset };
  }

  function clear(prj, reason, sc = als.getStore()) {
    const open = sc && sc.prj === prj && sc.step ? sc : null;
    if (open) { open.step = null; open.touched.clear(); }
    let H = histories.get(prj);
    if (DROP_REASONS.has(reason)) { kill(H); histories.delete(prj); return; }
    if (!H && open) { H = newHist(open.win); histories.set(prj, H); }
    if (!H || (!H.steps.length && !open)) return;
    kill(H);
    H.steps = [];
    H.chains = new Map();
    H.cursor = -1;
    H.bytes = 0;
    H.cleared = reason;
    H.rev++;
    if (sc && sc.prj === prj) sc.cleared = reason;
    else if (reason === 'limit') H.noticeCleared = reason;
  }
  function ownerChanged(prj, win) { const H = histories.get(prj); if (H && H.win !== win) { kill(H); histories.delete(prj); } }
  const drop = (prj) => { kill(histories.get(prj)); histories.delete(prj); };
  const programmed = (prj) => { const H = histories.get(prj); if (H) H.era++; };
  onDropMemory((prj, reason) => clear(prj, reason ?? 'replaced'));

  function list(prj, win) {
    const H = histOf(prj, win);
    if (!H) return { rev: 0, steps: [], cursor: -1 };
    H.used = Date.now();
    return { rev: H.rev, steps: H.steps.map((s) => ({ id: s.id, at: s.at, label: s.label, object: s.object, jump: s.jump })), cursor: H.cursor, ...(H.cleared && { cleared: H.cleared }), ...(H.dropped && { dropped: H.dropped }) };
  }

  const moved = () => new StoreError(409, 'Der Verlauf hat sich geändert – bitte neu laden.', { code: 'historyMoved' });
  const stale = () => new StoreError(409, 'Der Stand des Projekts passt nicht mehr zu diesem Schritt – er wurde nicht zurückgenommen.', { code: 'historyStale' });
  const busyErr = () => new StoreError(409, 'An einem betroffenen Gerät läuft gerade eine Programmierung.', { code: 'historyBusy' });

  function xmlStates(H, key, e, dir, run, cursor) {
    if (!e.fwd) throw stale();
    const { list, pos } = chainOf(H, key, cursor);
    if (list[dir === 'undo' ? pos - 1 : pos] !== e) throw stale();
    let cur;
    if (run.has(key)) cur = run.get(key);
    else { const ch = H.chains.get(key); if (!ch) throw stale(); cur = inflate(ch.shadow); }
    try {
      if (dir === 'undo') {
        const before = applyDelta(cur, e.fwd, false);
        return { before, after: cur, exp: cur, tgt: before, next: e.gap ? applyDelta(before, e.gap, false) : before };
      }
      const before = e.gap ? applyDelta(cur, e.gap, true) : cur;
      const after = applyDelta(before, e.fwd, true);
      return { before, after, exp: before, tgt: after, next: after };
    } catch { throw stale(); }
  }
  function idsFrom(pairs) {
    const ids = new Set();
    const params = new Set();
    for (const { e, st } of pairs) {
      if (!isInstallationFile(e.name)) continue;
      for (const id of changedInstances(toText(st.before) ?? '', toText(st.after) ?? '', params)) ids.add(id);
    }
    ids.params = params;
    return ids;
  }
  const xmlPairs = (H, step, dir, run, cursor) => [...step.files.values()].filter((e) => e.kind === 'xml').map((e) => ({ e, st: xmlStates(H, e.key, e, dir, run, cursor) }));
  function planIds(H, plan) {
    const run = new Map();
    let cursor = H.cursor;
    const last = plan.findLastIndex((x) => !x.step.changedIds);
    for (let n = 0; n <= last; n++) {
      const { step, dir } = plan[n];
      const pairs = xmlPairs(H, step, dir, run, cursor);
      cursor += dir === 'undo' ? -1 : 1;
      if (!step.changedIds) step.changedIds = idsFrom(pairs);
      for (const { e, st } of pairs) run.set(e.key, st.next);
    }
    return new Set(plan.flatMap((x) => [...x.step.changedIds]));
  }
  const paramIdsOf = (plan) => new Set(plan.flatMap((x) => [...(x.step.changedIds?.params ?? [])]));

  function rollBackFiles(prj, box, files, xmlWrites) {
    try {
      for (const w of xmlWrites) {
        let now = null;
        try { now = readBytes(box, rawPath(box, `project/${w.name}`)); } catch (e) { if (!isMissing(e)) return; }
        if ((now === null) !== (w.prev === null) || (now !== null && Buffer.compare(now, w.prev) !== 0)) return;
      }
    } catch { return; }
    for (const f of files.slice().reverse()) {
      try {
        if (f.prev === null) fs.rmSync(f.abs, { force: true });
        else { fs.mkdirSync(path.dirname(f.abs), { recursive: true }); writeAtomic(f.abs, f.prev, PLAIN, SECRET); }
      } catch (e) { console.warn(`Rückgängig: ${path.basename(f.abs)} ließ sich nach einem Fehler nicht auf den Stand davor zurücksetzen (${e?.code ?? e?.message}).`); }
    }
    try { dropRawCaches(prj); } catch { }
  }

  function applyOne(prj, H, step, dir, prime = null, run = new Map()) {
    const box = boxOf(prj);
    const before = dir === 'undo';
    const writes = [];
    const filePlans = [];
    const nexts = [];
    const pairs = xmlPairs(H, step, dir, run, H.cursor);
    if (!step.changedIds) step.changedIds = idsFrom(pairs);
    if (prime?.changedEts) for (const id of step.changedIds) prime.changedEts.add(id);
    for (const e of step.files.values()) {
      if (e.kind === 'xml') {
        const st = pairs.find((x) => x.e === e).st;
        let cur = null;
        try { cur = readBytes(box, rawPath(box, `project/${e.name}`)); } catch { cur = null; }
        const inst = isInstallationFile(e.name);
        const exp = st.exp;
        if ((cur === null) !== (exp === null)) throw stale();
        if (cur !== null && normText(toText(cur), inst) !== normText(toText(exp), inst)) throw stale();
        const tgt = st.tgt;
        let bytes = tgt;
        if (inst && tgt && cur) {
          const r = carryRuntime({ target: toText(tgt), current: toText(cur), expected: toText(exp), before: toText(st.before), after: toText(st.after), restoreFlags: step.era === H.era });
          if (r.stale) throw stale();
          bytes = toBytes(r.text);
        }
        if (bytes === null) throw stale();
        writes.push({ name: e.name, bytes, prev: cur });
        nexts.push([e.key, st.next]);
      } else {
        const tgtZ = before ? e.before : e.after;
        const expZ = before ? e.after : e.before;
        let cur;
        try { cur = readRaw(e.abs); } catch { throw stale(); }
        const exp = inflate(expZ);
        const ok = e.loose ? (cur === null) === (exp === null) : cur === null || exp === null ? cur === exp : Buffer.compare(cur, exp) === 0;
        if (!ok) throw stale();
        filePlans.push({ abs: e.abs, bytes: inflate(tgtZ), prev: cur });
      }
    }
    const written = [];
    const todosPrev = step.todos ? todoIdsOf(prj) : null;
    const staged = [];
    let staging = null;
    try {
      for (const f of filePlans) {
        if (f.bytes === null) continue;
        staging = f;
        fs.mkdirSync(path.dirname(f.abs), { recursive: true });
        stageAtomic(f.abs, f.bytes, PLAIN, SECRET);
        staged.push(f);
      }
    } catch (err) {
      for (const f of [...staged, staging]) if (f) discardStaged(f.abs);
      throw err;
    }
    try {
      for (const f of filePlans) {
        written.push(f);
        if (f.bytes === null) fs.rmSync(f.abs, { force: true });
        else commitStaged(f.abs);
      }
      if (step.todos) setTodoIds(prj, before ? step.todos.before : step.todos.after);
      if (writes.length) restoreRawFiles(prj, writes, prime ?? {});
      else { dropRawCaches(prj); refreshSummary(prj); }
    } catch (err) {
      for (const f of filePlans) if (f.bytes !== null) discardStaged(f.abs);
      if (written.length) rollBackFiles(prj, box, written, writes);
      if (todosPrev) setTodoIds(prj, todosPrev);
      for (const k of [...(ctx.cache?.keys() ?? [])]) if (k.startsWith(`${prj}/`)) ctx.cache.delete(k);
      throw err;
    }
    for (const k of [...(ctx.cache?.keys() ?? [])]) if (k.startsWith(`${prj}/`)) ctx.cache.delete(k);
    ctx.openProjects?.add(prj); ctx.writtenProjects?.add(prj);
    return nexts;
  }

  const modelIdOfEts = (p) => new Map(p.devices.filter((d) => d.ets?.id).map((d) => [d.ets.id, d]));
  function settle(prj, etsIds, preDevices, koPre = null, koReset = null) {
    const postDevices = modelIdOfEts(readXmlProject(prj));
    const devices = new Map();
    for (const etsId of etsIds) {
      const now1 = postDevices.get(etsId);
      if (!now1) { const was = preDevices.get(etsId); if (was) devices.set(was.id, { id: was.id, changedAt: null, removed: true }); continue; }
      let changedAt = null;
      if (now1.appId) {
        try {
          const st = xmlDeviceState(prj, now1);
          if (st) {
            const at = nextAt(st.savedAt, st.changedAt);
            writeView(prj, now1.id, undefined, { stamp: { at, hash: hashValues(st.values) } });
            const pre = koPre?.get(etsId);
            if (pre && now1.loaded?.groups && hashValues(pre.values) !== hashValues(st.values) && ctx.activeComsChanged(prj, now1, pre.values, st.values, st.lang)) koReset?.push(now1.id);
            changedAt = at;
          }
        } catch { }
      }
      devices.set(now1.id, { id: now1.id, changedAt });
    }
    return devices;
  }

  function planTo(H, target) {
    const out = [];
    let c = H.cursor;
    while (c > target) out.push({ step: H.steps[c--], dir: 'undo' });
    while (c < target) out.push({ step: H.steps[++c], dir: 'redo' });
    return out;
  }
  function move(prj, win, target, { busy } = {}) {
    const H = histOf(prj, win);
    if (!H) throw moved();
    releaseKeep(H);
    const plan = planTo(H, target);
    if (!plan.length) return { rev: H.rev, cursor: H.cursor, jump: null, changed: { project: false, devices: [] } };
    const pre = readXmlProject(prj);
    const preDevices = modelIdOfEts(pre);
    if (busy) {
      const modelIds = new Map(pre.devices.filter((d) => d.ets?.id).map((d) => [d.ets.id, d.id]));
      const ids = new Set();
      for (const etsId of planIds(H, plan)) ids.add(modelIds.get(etsId) ?? etsId);
      if (ids.size && busy(prj, [...ids])) throw busyErr();
    }
    let jump = null;
    let applied = 0;
    const etsApplied = new Set();
    const koPre = new Map();
    try {
      planIds(H, plan);
      for (const etsId of paramIdsOf(plan)) {
        const dev = preDevices.get(etsId);
        if (dev?.appId && dev.loaded?.groups) { const st = xmlDeviceState(prj, dev); if (st) koPre.set(etsId, { values: st.values }); }
      }
    } catch { }
    const result = () => {
      H.used = Date.now();
      const koReset = [];
      const devices = [...settle(prj, etsApplied, preDevices, koPre, koReset).values()];
      if (koReset.length) {
        const p = ctx.readProject(prj);
        let any = false;
        for (const id of koReset) { const d = p.devices.find((x) => x.id === id); if (d?.loaded?.groups) { d.loaded = { ...d.loaded }; resetLoaded(d, 'groups'); any = true; } }
        if (any) ctx.saveProject(p, { touch: false });
      }
      for (const x of devices) if (x.removed) { try { ctx.dropFactsFiles?.(prj, x.id); } catch { } }
      ctx.refreshFacts?.(prj, devices.filter((x) => !x.removed).map((x) => x.id));
      return { rev: H.rev, cursor: H.cursor, jump, changed: { project: true, devices } };
    };
    const run = new Map();
    try {
      for (const { step, dir } of plan) {
        const nexts = applyOne(prj, H, step, dir, { prior: pre, changedEts: etsApplied }, run);
        for (const [key, buf] of nexts) run.set(key, buf);
        applied++;
        H.cursor += dir === 'undo' ? -1 : 1;
        H.rev++;
        jump = step.jump ?? null;
      }
    } catch (e) {
      if (!applied || !(e instanceof StoreError)) throw e;
      let partial = {};
      try { partial = result(); } catch { }
      throw new StoreError(e.status, e.text, { ...e.extra, ...partial }, e.params);
    } finally {
      for (const [key, buf] of run) {
        const ch = H.chains.get(key);
        if (!ch) continue;
        dead(ch.shadow);
        ch.shadow = rawBlob(buf);
        schedulePack(prj, ch.shadow);
      }
      H.bytes = bytesOf(H);
    }
    return result();
  }
  const indexOf = (H, id) => H.steps.findIndex((s) => s.id === id);
  function undo(prj, win, id, opts) {
    const H = histOf(prj, win);
    if (!H || H.cursor < 0 || H.steps[H.cursor].id !== id) throw moved();
    return move(prj, win, H.cursor - 1, opts);
  }
  function redo(prj, win, id, opts) {
    const H = histOf(prj, win);
    if (!H || H.cursor + 1 >= H.steps.length || H.steps[H.cursor + 1].id !== id) throw moved();
    return move(prj, win, H.cursor + 1, opts);
  }
  function goto(prj, win, id, opts) {
    const H = histOf(prj, win);
    if (!H) throw moved();
    const target = id === null || id === undefined ? -1 : indexOf(H, id);
    if (target < -1 || (id !== null && id !== undefined && target < 0)) throw moved();
    return move(prj, win, target, opts);
  }

  return {
    historyScope: scope, historyExit: exit, historyLabel: setLabel, historyRecording: recording, historyRecordXml: recordXml, historyTouchFile: touchFile, historyClear: clear,
    historyOwner: ownerChanged, historyDrop: drop, historyProgrammed: programmed, historyLoadedReset: loadedReset, historyIdle: idle, historyStats: stats, historyState: (prj) => histories.get(prj), historyList: list, historyUndo: undo, historyRedo: redo, historyGoto: goto,
  };
}
