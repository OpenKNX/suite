import fs from 'node:fs';
import path from 'node:path';
import { backupMark } from '../../core/settings-backup.js';
import { DATA_FORMAT, dataLayout } from '../../repo/data-layout.mjs';
import { retrySync, sleepSync } from '../rename-retry.mjs';
import { checkTarget, stampOf } from './target.js';
import { clearStage, digestOf, listContent, stageProjects } from './content.js';
import { writeZipFile } from './zip-file.js';
import { aboutProject, isFileFault, projectZip } from './project-copy.js';
import { takeLock } from './lock.js';
import { readState, writeState } from './state.js';
import { adoptState, dueTermin, expiredEntries, sameDir } from './schedule.js';

const LIMITS = { staleMs: 30 * 60 * 1000, beatMs: 30 * 1000, pauseMs: 2000 };
const ATTEMPTS = 3;
const CODES = new Set(['contentBusy', 'unreachable', 'notWritable', 'diskFull', 'notAbsolute', 'network', 'insideData', 'targetEmpty', 'password', 'plainOfEncrypted', 'unknownFile']);
const PROBE = /^\.openknx-write-test-[0-9a-f]{12}$/;
const OWN_TMP = [/^openknx-suite-settings-\d{14}(-\d+)?\.zip\.tmp$/, /^openknx-editor-project-P[0-9A-Za-z]+-\d{14}(-\d+)?\.zip\.tmp$/];

const waiting = new Map();
let asked = 0;
let secret = null;
const port = process.parentPort;
const post = port ? (message) => port.postMessage(message) : (message) => { process.send(message, () => {}); };
const ask = (what, data) => new Promise((resolve) => { const id = ++asked; waiting.set(id, resolve); post({ ask: what, id, ...data }); });

const failure = (code) => Object.assign(new Error(`settings backup: ${code}`), { code });
const codeOf = (e) => (CODES.has(e?.code) ? e.code : 'writeFailed');
const messageOf = (e, project) => {
  const text = [e?.message ?? String(e), e?.cause?.message].filter(Boolean).join(': ');
  return (secret ? text.replaceAll(secret, '***') : text) + (project ? ` (${aboutProject(project)})` : e?.project ? ` (project ${e.project})` : '');
};
const inTarget = (dir, rel) => path.join(dir, ...rel.split('/'));
const gone = (file) => { try { fs.lstatSync(file); return false; } catch (e) { return e?.code === 'ENOENT' || e?.code === 'ENOTDIR'; } };
const isDir = (dir, stat = fs.lstatSync) => { try { return stat(dir).isDirectory(); } catch { return false; } };
const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

const notesOf = (shared) => { try { return readState(shared.settingsBackupState); } catch { throw failure('denied'); } };

function adopt(read, settings, at, held) {
  const state = adoptState(read, settings, at);
  return state !== read && held?.since && sameDir(held.dir, state.dir) && held.plan === state.plan ? { ...state, since: held.since } : state;
}

async function run(job) {
  const limits = { ...LIMITS, ...job.limits };
  const shared = dataLayout(job.dataDir).shared;
  const started = Date.now();
  const denied = (file) => ({ ok: false, code: 'busy', denied: path.basename(file) });
  let lock;
  try { lock = takeLock(shared.settingsBackupLock, { token: job.token, staleMs: limits.staleMs, now: () => job.at + (Date.now() - started) }); } catch (e) {
    if (e?.code === 'denied') return denied(shared.settingsBackupLock);
    throw e;
  }
  if (!lock) return { ok: false, code: 'busy' };
  try { return job.kind === 'note' ? note(job, shared) : await work(job, shared, limits, lock); } catch (e) {
    if (e?.code === 'lost') return { ok: false, code: 'stopped' };
    if (e?.code === 'denied') return denied(shared.settingsBackupState);
    throw e;
  } finally { lock.release(); }
}

function note({ at, settings, termin, force, step, code, held }, shared) {
  const state = adopt(notesOf(shared), settings, at, held);
  const failed = { at: new Date(at).toISOString(), code };
  if (step) state.stepFailed = { ...state.stepFailed, [step]: failed };
  else {
    state.failed = failed;
    if (!force && termin) state.handled = new Date(termin).toISOString();
  }
  writeState(shared.settingsBackupState, state);
  return { ok: true };
}

async function work({ at, force, zip, steps, first, settings, held, version, dataDir, limits: given = {} }, shared, limits, lock) {
  const { dir } = settings;
  const iso = new Date(at).toISOString();
  const read = notesOf(shared);
  let state = adopt(read, settings, at, held);
  const save = (patch) => {
    if (!lock.refresh()) throw failure('lost');
    state = { ...state, ...patch }; writeState(shared.settingsBackupState, state); post({ type: 'state' });
  };
  if (state !== read) save({});

  let lastBeat = Date.now();
  const beat = () => { if (Math.abs(Date.now() - lastBeat) >= limits.beatMs) { lastBeat = Date.now(); lock.refresh(); post({ type: 'alive' }); } };
  const io = {
    ...fs,
    writeSync: (...args) => { beat(); return fs.writeSync(...args); },
    copyFileSync: (...args) => { beat(); return fs.copyFileSync(...args); },
  };
  const current = async () => {
    beat();
    const now = await ask('settings');
    secret = now?.password ?? secret;
    return now;
  };
  const failed = (step, e, project) => {
    if (e?.code === 'lost') throw e;
    const code = codeOf(e);
    post({ type: 'failed', step, code, message: messageOf(e, project) });
    return code;
  };

  let target;
  const reach = () => {
    target ??= (() => {
      const known = [...(state.settings ?? []).map((e) => e.path), ...Object.values(state.copied ?? {})];
      if (!force && known.length && isDir(dir, fs.statSync) && known.every((rel) => gone(inTarget(dir, rel)))) return { code: 'targetEmpty' };
      const checked = checkTarget(dir, { dataDir });
      if (!checked.ok) return { code: checked.code === 'missing' ? 'unreachable' : checked.code };
      if (first || zip || state.writing) removeLeftovers(dir, state.writing, limits.staleMs);
      return {};
    })();
    if (target.code) throw failure(target.code);
  };
  const write = async (sub, name, entries, password, mark, patchOf) => {
    save({ writing: `${sub}/${name}` });
    try {
      const rel = await writeZipFile(dir, sub, name, entries, { password, comment: mark ? backupMark({ ...mark, version }) : null, fsImpl: io });
      save({ ...patchOf(rel), writing: undefined });
      post({ type: 'saved', path: rel });
      return rel;
    } catch (e) { save({ writing: undefined }); throw e; }
  };

  const workDir = shared.settingsBackupWork;
  if (first) clearStage(workDir);
  const result = { ok: true, paths: [], termin: null };

  const termin = force ? null : dueTermin(state, settings, at);
  if (zip && (force || termin)) {
    const handled = termin && { handled: new Date(termin).toISOString() };
    try {
      post({ type: 'phase', step: null });
      reach();
      const made = await backup();
      if (made === null) return { ...result, ok: false, code: 'stopped' };
      if (made) result.paths.push(made);
      else save({ ...handled, failed: undefined });
    } catch (e) {
      result.ok = false;
      result.code = failed(null, e);
      save({ ...handled, failed: { at: iso, code: result.code } });
    }
    result.termin = termin;
    if (target && !target.code) tidy();

    async function backup() {
      const present = (state.settings ?? []).filter((e) => !gone(inTarget(dir, e.path)));
      for (let attempt = 1; ; attempt++) {
        const now = await current();
        if (!now || !sameDir(now.settings.dir, dir) || !now.password || (!force && now.settings.every === 'off')) return null;
        const { scope } = now.settings;
        try {
          const list = listContent(dataDir, scope, { fsImpl: io });
          if (!force && digestOf(list, { scope, fsImpl: io }) === present.at(-1)?.digest) return false;
          const staged = stageProjects(list, workDir, { fsImpl: io, pauseMs: given.pauseMs });
          const digest = digestOf(staged, { scope, fsImpl: io });
          return await write('settings', `openknx-suite-settings-${stampOf(new Date(at))}.zip`, staged, now.password, { type: 'settings', scope, created: iso, dataFormat: DATA_FORMAT },
            (rel) => ({ ...handled, settings: [...present, { path: rel, at: iso, digest, planned: !force }], lastOk: iso, failed: undefined }));
        } catch (e) {
          if (e?.code !== 'contentBusy' || attempt >= ATTEMPTS) throw e;
        } finally { clearStage(workDir); }
        sleepSync(limits.pauseMs);
      }
    }
  }

  function tidy() {
    const present = (state.settings ?? []).filter((e) => !gone(inTarget(dir, e.path)));
    if (!present.length) return;
    const removed = new Set(expiredEntries(present, settings.keepDays, at).filter((e) => {
      try { retrySync(() => fs.rmSync(inTarget(dir, e.path), { force: true })); return true; } catch { return false; }
    }));
    const left = present.filter((e) => !removed.has(e));
    if (left.length !== state.settings.length) save({ settings: left });
  }

  for (const id of steps) {
    post({ type: 'phase', step: id });
    const before = await current();
    if (!before || !sameDir(before.settings.dir, dir)) return { ...result, ok: false, code: 'stopped' };
    const answer = await ask('plan', { step: id, settings: before.settings, copied: state.copied ?? {} });
    let fault = null;
    const fail = (e, project) => {
      const code = failed(id, e, project);
      if (!fault || (isFileFault(fault.code) && !isFileFault(code))) fault = { at: iso, code, ...(isFileFault(code) && { ...(project?.name && { name: project.name }), created: project?.created }) };
    };
    const fitting = async () => {
      const now = await current();
      if (!now || !sameDir(now.settings.dir, dir)) return 'stopped';
      return ['copyProjects', 'encryptProjects'].some((f) => now.settings[f] !== before.settings[f]) ? null : now;
    };
    if (answer.code) fail(Object.assign(new Error(answer.message), { code: answer.code }));
    const orders = (answer.orders ?? []).filter((o) => !Object.hasOwn(state.copied ?? {}, o.key));
    try {
      if (orders.length) reach();
      for (const { key, project, ...order } of orders) {
        let now = await fitting();
        if (now === 'stopped') return { ...result, ok: false, code: 'stopped' };
        if (!now) break;
        try {
          const zip = project ? projectZip(project, { encryptProjects: before.settings.encryptProjects, fsImpl: io }) : order;
          if (!zip) continue;
          const { sub, name, entries, encrypt, mark } = zip;
          now = await fitting();
          if (now === 'stopped') return { ...result, ok: false, code: 'stopped' };
          if (!now) break;
          if (encrypt && !now.password) throw failure('password');
          result.paths.push(await write(sub, name, entries, encrypt ? now.password : null, mark, (rel) => ({ copied: { ...state.copied, [key]: rel } })));
        } catch (e) {
          fail(e, project);
          const code = codeOf(e);
          if (code === 'unreachable' || code === 'diskFull' || (code === 'notWritable' && !checkTarget(dir, { dataDir }).ok)) break;
        }
      }
    } catch (e) { fail(e); }
    if (fault) {
      result.ok = false;
      result.code ??= fault.code;
      save({ stepFailed: { ...state.stepFailed, [id]: fault } });
    } else if (state.stepFailed?.[id]) save({ stepFailed: { ...state.stepFailed, [id]: undefined } });
  }
  return result;
}

function removeLeftovers(dir, writing, staleMs) {
  const remove = (file) => { try { retrySync(() => fs.rmSync(file, { force: true })); } catch { } };
  for (const name of names(dir)) if (PROBE.test(name)) remove(path.join(dir, name));
  const own = writing?.slice(0, -4);
  const sweep = (sub, pattern) => {
    for (const name of names(inTarget(dir, sub))) {
      if (!pattern.test(name)) continue;
      const rel = `${sub}/${name}`;
      const file = inTarget(dir, rel);
      const mine = own !== undefined && rel.startsWith(own) && /^(-\d+)?\.zip\.tmp$/.test(rel.slice(own.length));
      let old = false;
      try { old = Date.now() - fs.statSync(file).mtimeMs > staleMs; } catch { }
      if (mine || old) remove(file);
    }
  };
  sweep('settings', OWN_TMP[0]);
  for (const project of names(inTarget(dir, 'editor/projects'))) if (isDir(inTarget(dir, `editor/projects/${project}`))) sweep(`editor/projects/${project}`, OWN_TMP[1]);
}

async function onMessage({ job, id, answer }) {
  if (!job) { waiting.get(id)?.(answer); waiting.delete(id); return; }
  let result;
  try { result = job.kind === 'check' ? checkTarget(job.dir, { dataDir: job.dataDir }) : await run(job); } catch (e) {
    post({ type: 'failed', step: null, code: codeOf(e), message: messageOf(e) });
    result = { ok: false, code: codeOf(e), crashed: true };
  }
  const end = { type: 'end', result };
  if (port) post(end); else process.send(end, () => { if (process.connected) process.disconnect(); });
}
if (port) port.on('message', (e) => { void onMessage(e.data); });
else {
  process.on('message', (m) => { void onMessage(m); });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => {});
  process.on('disconnect', () => process.exit(0));
}
