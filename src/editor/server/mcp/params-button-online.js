import { acceptWrite, copyValues, denied, eventRequest, replyError, updatesOf, MAX_PROTOCOL_TEXT, MAX_WRITES } from '../../../shared/core/calc/script-write.js';
import { assignHistory } from '../../../shared/core/logic.js';
import { acceptProgress, codeError } from '../../core/online-run.js';
import { HEARTBEAT_MS, OnlineError } from '../knxip/online.js';
import { onlineRefusal } from '../knxip/online-routes.js';
import { enT } from './common.js';

const GRACE_MS = 3000;
const SETTLE_MS = 10000;
const CALC_BUDGET_MS = 120000;
const COMMANDS = new Set(['invokeFunctionProperty', 'readFunctionProperty']);
const SENDING = new Set(['connect', ...COMMANDS]);
const MAYBE_SENT = new Set(['ended', 'noReply', 'closed', 'connectionLost', 'refused', 'busError']);
const HALT_HINT = 'The run was stopped here; device commands sent before are executed.';
const BAD_WRITE = 'The script made an invalid write access.';

const textOf = (e) => (e.key ? enT(e.key, e.params) : String(e.message ?? e)).trim().slice(0, 500);
export const sessionError = (e) => (e instanceof OnlineError ? onlineRefusal(e, enT).body.message : null);

export async function startOnlineRun({ online, vm, kit, timing = {} }, { prj, target, found, check = () => {} }) {
  const { model, values } = found.data;
  const { node } = found.item;
  const { active, session: calc, state: halt, writer: writerFor } = kit.runtime(prj, found, { hint: HALT_HINT, budget: CALC_BUDGET_MS });
  let id = null, token, handle = null, beat = null;

  const progress = { text: null, value: null };
  const base = copyValues(values), copy = copyValues(values);
  const writer = writerFor(copy);
  const effects = [];
  let queue = Promise.resolve();
  let writes = 0, chars = 0, answered = 0, unanswered = 0;
  let over = false, broken = null, canceled = false, lost = false, grace = null, withdrawn = null, open = false;
  const running = () => online.get(id)?.state === 'running';

  const stop = (e) => { if (over || broken) return; broken = e; handle.kill(e); };
  const cancel = () => {
    if (over || canceled) return;
    canceled = true;
    online.cancel(id);
    grace = setTimeout(() => handle.kill(), timing.graceMs ?? GRACE_MS);
  };

  function valid() {
    if (withdrawn) return false;
    try { check(); return true; } catch (e) { withdrawn = e; cancel(); return false; }
  }

  function write(m) {
    const w = acceptWrite(model, m.ref, m.v, m.x);
    chars += typeof m.v === 'string' ? m.v.length : 0;
    if (!w || m.n !== ++writes || writes > MAX_WRITES || chars > MAX_PROTOCOL_TEXT) { stop(new Error(BAD_WRITE)); return; }
    queue = queue.then(async () => {
      const fx = await writer.write(...w);
      const wire = writer.wire(fx);
      effects.push(fx);
      if (halt.halted) { stop(halt.halted); return; }
      if (!over && !broken) online.effect(id, m.n, wire);
    }).catch(stop);
  }
  const onMessage = (m) => {
    if (over || broken) return;
    if (m.type === 'progress') Object.assign(progress, acceptProgress(m));
    else if (m.type === 'write') write(m);
  };
  async function onCall(op, args) {
    const before = running();
    const command = COMMANDS.has(op);
    if (SENDING.has(op) && !valid()) return onlineRefusal(new OnlineError(410, 'ended'), enT);
    open = command;
    try {
      const r = await online.call(token, op, args);
      if (command) answered++;
      return { status: 200, body: { ok: true, ...r } };
    } catch (e) {
      if (command && open && before && MAYBE_SENT.has(e?.code)) unanswered++;
      if (!(e instanceof OnlineError)) console.error(e);
      return onlineRefusal(e, enT);
    } finally { open = false; }
  }
  try {
    ({ id, token } = await online.start({ project: prj, address: target.address, mode: node.online, mask: target.mask }));
    check();
    handle = vm.start({ script: model.script, request: eventRequest(model, base, node, active), onMessage, onCall });
    beat = setInterval(() => {
      online.heartbeat(id);
      if (!running()) { lost = true; cancel(); } else valid();
    }, timing.heartbeatMs ?? HEARTBEAT_MS);
  } catch (e) {
    over = true;
    handle?.kill();
    calc?.close();
    if (id !== null) await online.end(id).catch(() => {});
    throw e;
  }

  async function finish() {
    const outcome = await handle.done;
    over = true;
    clearInterval(beat);
    clearTimeout(grace);
    const settle = setTimeout(() => calc?.close(), SETTLE_MS);
    await queue;
    clearTimeout(settle);
    calc?.close();
    lost ||= !running();
    try { await online.end(id); } catch (e) { console.warn(`MCP: Online-Sitzung nicht sauber beendet (${e?.code ?? e?.name}).`); }
    if (open) unanswered++;
    open = false;
    const failure = broken ?? outcome.error ?? replyError(outcome.result, codeError);
    const error = failure && denied(failure, effects);
    return {
      updates: updatesOf(effects, base, copy), history: { start: assignHistory(base), end: assignHistory(copy) },
      error: withdrawn ? textOf(withdrawn) : error && !(canceled && error.limit === 'stopped') ? textOf(error) : null, canceled, lost, answered, unanswered,
    };
  }
  return { progress, cancel, done: finish() };
}
