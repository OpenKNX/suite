import crypto from 'node:crypto';
import { N_ } from '../../../shared/core/i18n.js';
import { McpError } from '../../../shared/server/mcp/protocol.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { isOnlineButton } from '../../../shared/core/param-items.js';
import { ToolError, resolveDevice } from './ids.js';
import { PROJECT_PROP, NOTE } from './common.js';
import { BUS_SOURCE } from './tools-zustand.js';
import { assertAllowed } from './lease.js';
import { busError, busFailed } from './tools-bus.js';
import { untrusted } from './params-set.js';
import { createButtonKit, createButtonSave } from './params-button.js';
import { sessionError, startOnlineRun } from './params-button-online.js';
import { createOnlineVm } from '../online-vm.js';

const SAVE_TRIES = 120;
const SAVE_GAP_MS = 250;
const ANSWER_RESERVED = 8192;
const NOTHING = 'Nothing was sent.';
const UNDO_NOTE = 'editor_history_undo takes back only the changes in the project, never what the script did on the device.';
const PARTIAL_NOTE = 'The run is incomplete: the script did not reach its end. What it had set until then is saved, like in the editor; its device commands are executed. Tell the user.';
const LOST_NOTE = 'The result was not saved in the project. The device commands are executed nevertheless. Tell the user.';

const DEVICE_PROP = { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address like "1.1.5" or the exact device name.' };
export const ONLINE_BUTTON_DEFS = [
  {
    name: 'editor_device_params_button_online',
    label: N_('Löst eine Online-Schaltfläche der Parameteransicht am echten Gerät aus.'),
    title: 'Press an online parameter button',
    description: `Presses a visible online button of the parameter view (online: true in buttons of editor_device_params_get with page): its script from the application program runs on the server, talks to the real device over the bus (for example reads a meter) and may change many parameters. The device must be programmed and a connection chosen. It starts at once, without a preview, even if linked group objects disappear and lose their links; what it does on the device depends on the script, so be sure that the user wants it. Returns a job_id: follow it with editor_job_get (progress; at the end changed, hidden_group_objects, shown_group_objects as in editor_device_params_button, complete, device_commands), stop it with editor_job_cancel. complete: false means the script did not reach its end; what it had set until then is saved all the same. The script runs exactly once; do not call again just because a result looks incomplete. ${UNDO_NOTE} The tool borrows the editing lock itself: end your own lease (editor_edit_end) before. Buttons without online: editor_device_params_button. ${NOTE}`,
    inputSchema: schema({
      project: PROJECT_PROP, device: DEVICE_PROP,
      button: { type: 'string', minLength: 1, maxLength: 300, description: 'Button id; with page also its text.' },
      page: { type: 'string', minLength: 1, maxLength: 200, description: 'Page id or title. Needed to address a button by its text.' },
      reason: { type: 'string', minLength: 1, maxLength: 200, description: 'Why, shown to the user in the editor (language of the user).' },
    }, ['project', 'device', 'button']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    queue: 'none',
  },
];

const WITHDRAWN = 'The permission was withdrawn: the user has switched off this function or MCP.';

const refuse = (text, options) => new ToolError(`${text} ${NOTHING}`, options);
function startError(e) {
  if (e instanceof ToolError) return e.message.includes(NOTHING) ? e : refuse(e.message, { untrusted: e.untrusted, failed: e.failed });
  const text = sessionError(e);
  return text === null ? busError(e) : refuse(text, { failed: busFailed(e.code) });
}

export function onlineButtonTools(ctx, { online = null, onlineTarget = null, lease = null, historyBusy = null, calcSpawn, onlineButtonTiming: timing = {} } = {}) {
  const { projects, projectOf, projectRef, readProject, guarded, jobs } = ctx;
  const kit = createButtonKit({ projects, calcSpawn, settingCharset: () => ctx.settingCharset?.() });
  const save = createButtonSave(ctx);
  let vm = null;
  const vmOf = () => (vm ??= createOnlineVm({ startChild: calcSpawn, computeMs: timing.computeMs, loadMs: timing.loadMs, memoryMb: timing.memoryMb }));

  const notProgramming = (prj, d) => { if (historyBusy?.(prj, [d.id])) throw refuse('The device is being programmed right now.'); };

  async function prepare(args) {
    if (!online || !onlineTarget || !lease) throw new ToolError('Online buttons are not available here.');
    const row = projectOf(args.project);
    const p = readProject(row);
    if (row.archived || p.archived) throw refuse('The project is archived and therefore read-only.');
    const d = resolveDevice(p.devices ?? [], args.device);
    const state = projects.stateId(row.id);
    const found = await kit.find(row.id, d.id, args);
    const { node } = found.item;
    if (!isOnlineButton(node)) throw untrusted(`Button ${found.name} does not work on the device (not online). ${NOTHING} Use editor_device_params_button for it.`);
    if (node.online !== 'ConnectionOriented') throw untrusted(`Button ${found.name} needs a connectionless access to the device, which the OpenKNX Editor does not support yet. ${NOTHING}`);
    if (!node.handler || !found.data.model.script) throw untrusted(`Button ${found.name} has no action that could be run. ${NOTHING}`);
    if (!d.address) throw refuse('The device has no individual address.');
    if (!d.loaded?.address || !d.loaded?.application) throw refuse('Online buttons need a programmed device: address and application of this device have not been programmed.');
    notProgramming(row.id, d);
    const target = guarded(() => onlineTarget(row.id, d.id));
    try { online.check({ project: row.id, address: target.address }); } catch (e) { throw startError(e); }
    return { row, d, state, found, target };
  }

  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  async function store(x, leaseId, run) {
    const result = kit.outcome(x.row.id, x.d.id, x.found, run, () => untrusted('The application has no room for that many module instances.'));
    const head = { device: { address: x.d.address, name: x.d.name ?? '', id: x.d.id }, button: result.button };
    const write = (prj) => save({ prj, read: () => projects.readProjectShared(prj) }, x.d, result, head, ANSWER_RESERVED);
    if (!result.changed.length) return write(x.row.id);
    const label = { key: N_('Online-Funktion „{name}“ (Gerätebefehle bleiben)'), params: { name: result.button.text } };
    for (let i = 1; ; i++) {
      try { return await lease.withLease(leaseId, label, write); } catch (e) {
        if (e?.code !== 'mcpBusy' || i >= SAVE_TRIES) throw e;
      }
      await pause(SAVE_GAP_MS);
    }
  }

  async function complete(job, x, leaseId, done) {
    let run = { error: 'The run ended unexpectedly.', updates: [], answered: 0, unanswered: 0 };
    let answer = null, notSaved = null;
    try {
      run = await done;
      answer = await store(x, leaseId, run);
    } catch (e) {
      if (!(e instanceof ToolError)) console.error(e);
      notSaved = e instanceof ToolError ? e.message : 'The result could not be saved.';
    } finally {
      try { lease.end(leaseId); } catch { }
    }
    const error = run.error ?? (run.lost ? 'The connection to the device was lost.' : null);
    const whole = !error && !run.canceled && !run.lost;
    const { notes = [], ...rest } = answer ?? { device: job.device, button: job.button };
    job.result = {
      state: whole && !notSaved ? 'done' : run.canceled && !run.lost && !notSaved ? 'cancelled' : 'error',
      ...rest, complete: whole, saved: !notSaved, device_commands: run.answered, ...(run.unanswered && { device_commands_unanswered: run.unanswered }),
      ...(error && { error: { message: error } }), ...(notSaved && { not_saved: notSaved }),
      notes: [...(whole || notSaved ? [] : [PARTIAL_NOTE]), ...(notSaved ? [LOST_NOTE] : []), ...notes, UNDO_NOTE],
    };
  }

  function view(job) {
    const row = projectOf(job.project);
    const { text, value } = job.progress;
    const percent = value !== null && value >= 0 ? Math.min(100, value) : null;
    const progress = text !== null || percent !== null ? { progress: { ...(text !== null && { text }), ...(percent !== null && { percent }) } } : {};
    return { job_id: job.id, kind: job.kind, project: projectRef(row), ...(job.result ?? { state: 'running', device: job.device, button: job.button, ...(job.stopping && { cancelling: true }) }), ...progress };
  }

  function stillGranted(prj, leaseId) {
    try { assertAllowed(); } catch (e) { throw e instanceof McpError ? new ToolError(WITHDRAWN) : e; }
    lease.projectOf(leaseId);
    if (projects.lockState(prj).locked || !projects.isOpen(prj)) throw new ToolError('The project is not open any more.');
  }

  async function press(args) {
    const x = await prepare(args);
    const { row, d, found } = x;
    const { leaseId } = await lease.begin({ prj: row.id, reason: args.reason ?? `Online button ${found.name} of device ${d.address}`, basedOn: x.state, exclusive: true });
    let run;
    try {
      const check = () => stillGranted(row.id, leaseId);
      check();
      notProgramming(row.id, d);
      run = await startOnlineRun({ online, vm: vmOf(), kit, timing }, { prj: row.id, target: x.target, found, check });
    } catch (e) {
      try { lease.end(leaseId); } catch { }
      throw startError(e);
    }
    const job = {
      id: crypto.randomBytes(12).toString('base64url'), kind: 'online_button', project: row.id, device: { address: d.address, name: d.name ?? '' }, button: { id: found.item.id, text: found.item.text },
      progress: run.progress, result: null, stopping: false,
      running: () => !job.result,
      stop() { job.stopping = true; run.cancel(); },
      cancel() { if (job.running()) job.stop(); return view(job); },
      view: () => view(job),
    };
    jobs.add(job);
    void complete(job, x, leaseId, run.done);
    return view(job);
  }

  return { handlers: { editor_device_params_button_online: press }, sources: { editor_device_params_button_online: BUS_SOURCE } };
}
