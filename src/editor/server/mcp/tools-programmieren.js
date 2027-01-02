import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PROGRAM_JOBS } from '../../../shared/core/program-jobs.js';
import { serialOffer } from '../../../shared/core/ia-program.js';
import { deviceName, deviceLabel } from '../../../shared/core/device-label.js';
import { isDummyApp } from '../../../shared/core/project-info.js';
import { ToolError, parsePa, resolveDevice } from './ids.js';
import { PROJECT_PROP, NOTE } from './common.js';
import { BUS_SOURCE } from './tools-zustand.js';
import { messageOf, busError, busFailed } from './tools-bus.js';
import { DeviceBusError } from '../knxip/device-bus.js';
import { callContext } from './lease.js';
import { createForce } from './confirm.js';
import { FORCE_PROP } from '../../../shared/server/mcp/confirm.js';

const WATCH_MS = 250;
const OPEN = new Set(['queued', 'preparing', 'running', 'ask']);
const PROGRAM_SCOPES = { changed: 'prog-partial', address_and_application: 'prog-ia-full', application: 'prog-app', address: 'prog-ia', overwrite_address: 'prog-overwrite' };
const UNLOAD_SCOPES = { application: 'unload-app', address_and_application: 'unload-all' };
const APP_ACTIONS = new Set(['prog-ia-full', 'prog-partial', 'prog-app']);

const DEVICE_PROP = { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address like "1.1.5" or the exact device name.' };
const REASON_PROP = { type: 'string', minLength: 1, maxLength: 200, description: 'Why, shown to the user in the editor (language of the user).' };
const HOW = 'If there is something to warn about (for example a coupler, or another device taking an address), nothing is sent and the answer holds the warnings and force: show them to the user and only after agreement call again with the same arguments, force. Otherwise the job starts at once. The answer returns a job_id; follow it with editor_job_get. While the job runs the project windows of the user are read-only. End your own editing lease (editor_edit_end) before.';

const tool = (def) => ({ ...def, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }, queue: 'none' });

const RESTART_ERRORS = {
  deviceBusy: 'The device is being programmed right now. Nothing was sent.', restartTooSoon: 'This device was restarted just now. Wait at least 10 seconds, then try again. Nothing was sent.',
  noSession: 'The connection to the device was closed (the project or device changed).', secureUnsupported: 'The device is in secure mode and the project has no secure access to it. Nothing was sent.',
};
const restartError = (e) => (e instanceof DeviceBusError ? new ToolError(RESTART_ERRORS[e.code] ?? messageOf(e.code), { failed: busFailed(e.code) }) : busError(e));

export const PROGRAMMIEREN_DEFS = [
  tool({
    name: 'editor_device_program',
    label: N_('Programmiert ein Gerät über den echten Bus.'),
    title: 'Program a device',
    description: `Programs one device of a project over the real bus, like the editor window. scope: "changed" (default; only what changed – if the address was never programmed, address and application), "address_and_application", "application", "address" (individual address by programming button), "overwrite_address" (the device that now has old_address gets the address of the project). ${HOW} ${NOTE}`,
    inputSchema: schema({
      project: PROJECT_PROP, device: DEVICE_PROP,
      scope: { type: 'string', pattern: '^(changed|address_and_application|application|address|overwrite_address)$', description: 'What to program.' },
      old_address: { type: 'string', minLength: 1, maxLength: 16, description: 'Only for overwrite_address: the individual address the device has now.' },
      reason: REASON_PROP, force: FORCE_PROP,
    }, ['project', 'device']),
  }),
  tool({
    name: 'editor_device_unload',
    label: N_('Entlädt ein Gerät über den echten Bus.'),
    title: 'Unload a device',
    description: `Unloads one device of a project over the real bus: scope "application" removes the application program, "address_and_application" also resets the individual address. The device stops working until it is programmed again. ${HOW} ${NOTE}`,
    inputSchema: schema({
      project: PROJECT_PROP, device: DEVICE_PROP,
      scope: { type: 'string', pattern: '^(application|address_and_application)$', description: 'What to unload.' },
      reason: REASON_PROP, force: FORCE_PROP,
    }, ['project', 'device', 'scope']),
  }),
  {
    name: 'editor_device_restart',
    label: N_('Startet ein Gerät über den echten Bus neu.'),
    title: 'Restart a device',
    description: `Restarts one device of a project on the real bus (basic restart, no reset): the programmed application, parameters and addresses stay. The device is briefly unreachable, and so is everything behind it if it is a coupler or router. The restart telegram is not acknowledged by KNX, so the answer says "sent", not "confirmed"; if in doubt, check with editor_device_check after a few seconds. Refused while the project is being programmed and within 10 seconds of the last restart of this device. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: DEVICE_PROP }, ['project', 'device']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    queue: 'bus',
  },
];

const maskNumber = (text) => { const m = /^(?:MV-)?([0-9A-F]{4})/i.exec(String(text ?? '')); return m ? Number.parseInt(m[1], 16) : null; };
const cut = (s) => String(s).slice(0, 100);
const plain = (params) => Object.fromEntries(Object.entries(params ?? {}).filter(([k, v]) => !/key|password|token|secret|detail/i.test(k) && ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, typeof v === 'string' ? cut(v) : v]));
const errorOut = (e) => {
  const code = String(e.code ?? 'error').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  const params = plain(e.params);
  return { code, message: messageOf(code), ...(Object.keys(params).length && { params }), ...((e.unloaded || e.deviceUnloaded) && { device_left_unloaded: true }), ...(e.addressSet && { address_was_set: true }) };
};

export function programmierenTools(ctx, { program = null, programQueue = null, lease = null, deviceBus = null, secureOf = null, programTiming = {} } = {}) {
  const { projects, projectOf, projectRef, readProject, jobs } = ctx;
  const force = createForce();
  const available = () => { if (!program || !programQueue || !lease) throw new ToolError('Programming is not available here.'); };

  function prepare(args, scopes, scope) {
    const row = projectOf(args.project);
    const p = readProject(row);
    if (row.archived || p.archived) throw new ToolError('The project is archived and therefore read-only.');
    const d = resolveDevice(p.devices ?? [], args.device);
    if (!d.address) throw new ToolError('The device has no individual address.');
    const inputs = projects.programInputs(row.id, d.id);
    if (isDummyApp({ mask: inputs.maskText, name: inputs.model?.name })) throw new ToolError('This is a dummy device; it does not exist on the bus and cannot be programmed.');
    let action = scopes[scope];
    if (APP_ACTIONS.has(action) && inputs.device?.downloadPlugin === true) throw new ToolError('The application needs an ETS plug-in for programming, which the OpenKNX Editor does not support. Only the individual address can be programmed.');
    const record = {
      id: d.id, label: deviceLabel(d), address: d.address, name: deviceName(d), adr: !!d.loaded?.address, mask: maskNumber(inputs.maskText),
      offer: serialOffer({ id: d.id, serial: d.serialNumber }, (p.devices ?? []).map((x) => ({ id: x.id, serial: x.serialNumber }))),
      ...(d.segmentCoupler === true && { segmentCoupler: true }),
    };
    if (action === 'prog-partial' && record.adr === false) action = 'prog-ia-full';
    let oldAddress = null;
    if (action === 'prog-overwrite') {
      const old = parsePa(args.old_address);
      if (!old || (!old.area && !old.line && !old.device)) throw new ToolError('overwrite_address needs old_address, the current individual address of the device (e.g. "15.15.255").');
      oldAddress = `${old.area}.${old.line}.${old.device}`;
    } else if (args.old_address !== undefined) throw new ToolError('old_address is only used with scope overwrite_address.');
    const target = program.plannedTarget({ project: row.id, address: d.address });
    const connection = target ? { kind: target.kind, id: target.key, ...(target.medium && { medium: target.medium }), ...(target.interfaceIa && { interface_address: target.interfaceIa }) } : null;
    return { row, device: d, record, action, oldAddress, connection };
  }

  const confirmKey = (name, args, x) => {
    const { force: _f, ...rest } = args;
    return JSON.stringify([name, x.row.id, x.device.id, projects.stateId(x.row.id), x.action, x.connection?.id ?? null, Object.keys(rest).sort().map((k) => [k, rest[k]])]);
  };

  function describeRun(x) {
    const steps = PROGRAM_JOBS[x.action];
    const button = steps.some((s) => s.kind === 'ia' && !s.mode);
    const notes = ['Further checks (application, security, interface) run when the job starts, before the first telegram; a failure then ends the job with an error code.'];
    if (!x.connection) notes.push('No bus connection is available for this project right now: the user has to choose one in the editor, otherwise the job fails.');
    if (button) notes.push(`The individual address is programmed: somebody has to press the programming button of the device when the job waits for it.${x.record.offer.usable ? ' Alternatively the job can use the serial number (answer use_serial_number).' : ''}`);
    const warnings = [];
    if (x.action === 'prog-overwrite') warnings.push(`Whatever device now answers on ${x.oldAddress} gets the address ${x.device.address}; make sure it is the intended one.`);
    if (x.action !== 'prog-ia' && (x.device.segmentCoupler === true || /\.0$/.test(x.device.address))) warnings.push('This device is a coupler or router: while it is programmed or unloaded, everything behind it can be unreachable.');
    if (x.action === 'unload-all') warnings.push('The individual address is removed too: to program the device again somebody has to press its programming button.');
    return {
      project: projectRef(x.row), device: { address: x.device.address, name: x.device.name ?? '', product: x.device.product?.text ?? '' },
      steps: steps.map((s) => s.kind), ...(x.oldAddress && { old_address: x.oldAddress }), connection: x.connection, notes, ...(warnings.length && { warnings }),
    };
  }

  function questionOf(e) {
    const item = e.view?.items?.[0];
    if (e.ask?.kind === 'progButton') {
      return { kind: 'programming_button', message: item?.phase === 'waitProgMode' ? 'Press the programming button of the device. The job continues by itself.' : 'Devices in programming mode do not match: exactly the wanted device must be in programming mode. Switch off programming mode on the others; the job continues by itself.', phase: item?.phase ?? null, ...(item?.progModeCount && { devices_in_programming_mode: item.progModeCount }), answers: ['cancel', ...(e.ask.serialOffer ? ['use_serial_number'] : [])] };
    }
    if (e.ask?.kind === 'fullDownload') {
      const q = item?.ask;
      return { kind: 'overwrite_application', message: 'The device is not loaded or holds a different application than the project. Overwrite it with a full download? Without an answer nothing is written ("no").', found: q?.found ?? null, project_application: q?.project ?? null, seconds_left: q ? Math.round(q.remainingMs / 1000) : null, answers: ['yes', 'no'] };
    }
    if (e.ask?.kind === 'secureAccess') return { kind: 'secure_access', code: e.ask.code, message: 'Access data for the secure interface is missing. It cannot be entered over MCP: the user takes back editing in the editor and enters it there, or the job is cancelled.', answers: ['cancel'] };
    return null;
  }

  function jobView(job) {
    const row = projectOf(job.project);
    const e = programQueue.entry(job.id);
    const base = { job_id: job.id, kind: job.kind, project: projectRef(row), device: job.device, action: job.action };
    if (!e) return { ...base, state: 'gone', note: 'The job is no longer known (project closed or locked, or history cleared).' };
    const item = e.view?.items?.[0];
    const question = e.state === 'ask' ? questionOf(e) : null;
    const state = question ? 'waiting_for_confirmation' : e.state === 'queued' ? 'queued' : OPEN.has(e.state) ? 'running' : e.state === 'error' || e.state === 'done' ? e.state : 'cancelled';
    const result = item?.result;
    return {
      ...base, state, step: e.steps[e.i]?.kind ?? null, steps: e.steps.map((s) => s.kind),
      ...(OPEN.has(e.state) && item && { phase: item.phase ?? null, progress: item.work ?? null }),
      ...(state === 'running' && item?.phase === 'pressButton' && { waiting_for: 'press the programming button of the RF device' }),
      ...(question && { question }),
      ...(e.error && { error: errorOut(e.error) }),
      ...(result && { result: { ...(result.upToDate && { up_to_date: true }), ...(result.alreadyCurrent && { already_current: true }), ...(result.serial && { serial_number: result.serial }), ...(result.notes?.length && { notes: result.notes.map((n) => n.code) }) } }),
      ...(item?.projectError && { project_not_updated: String(item.projectError.code) }),
      ...(e.reason && { reason: e.reason }),
    };
  }

  function stillMine(job) {
    projectOf(job.project);
    try { lease.projectOf(job.leaseId); } catch { throw new ToolError('The editing lock of this job is gone (the user took it back, or the token changed). The job is now handled in the editor, panel "Operations".'); }
  }

  function follow(job) {
    const token = callContext.getStore();
    const timer = setInterval(() => {
      const e = programQueue.entry(job.id);
      if (e && OPEN.has(e.state)) return;
      clearInterval(timer);
      try { callContext.run(token, () => lease.end(job.leaseId)); } catch { }
    }, programTiming.watchMs ?? WATCH_MS);
    timer.unref?.();
  }

  async function launch(name, args, x) {
    const info = describeRun(x);
    const gate = force({ tool: name, given: args.force, key: confirmKey(name, args, x), preview: info.warnings ? { action: x.action, ...info } : null, note: 'Nothing was sent. Show the warnings to the user; only if the user agrees call again with the same arguments and force.' });
    if (gate.answer) return gate.answer;
    let job;
    try { job = await startJob(name, args, x); } catch (e) { gate.back(); throw e; }
    const { project: _p, device: _d, ...started } = info;
    return { ...job, ...started };
  }

  async function startJob(name, args, x) {
    const { leaseId } = await lease.begin({ prj: x.row.id, reason: args.reason ?? `${name === 'editor_device_unload' ? 'Unloading' : 'Programming'} device ${x.device.address}`, basedOn: projects.stateId(x.row.id), exclusive: true });
    let entry = null;
    try {
      lease.projectOf(leaseId);
      [entry] = callContext.exit(() => programQueue.start({ project: x.row.id, projectName: x.row.name, action: x.action, devices: [x.record], oldIas: x.oldAddress ? { [x.device.id]: x.oldAddress } : null, manualAsk: true }));
      if (!entry) throw new ToolError('The job could not be started.', { failed: true });
    } finally {
      if (!entry) { try { lease.end(leaseId); } catch { } }
    }
    const job = {
      id: entry.id, kind: name === 'editor_device_unload' ? 'unload' : 'program', project: x.row.id, leaseId, action: x.action, device: { address: x.device.address, name: x.device.name ?? '' },
      running: () => OPEN.has(programQueue.entry(entry.id)?.state),
      view: () => jobView(job),
      cancel() {
        if (job.running()) { stillMine(job); programQueue.cancel(job.id); }
        return jobView(job);
      },
      answer(answer) {
        stillMine(job);
        const e = programQueue.entry(job.id);
        const question = e?.state === 'ask' ? questionOf(e) : null;
        if (!question) throw new ToolError('The job does not ask a question right now. Call editor_job_get.');
        if (!question.answers.includes(answer)) throw new ToolError(`Possible answers: ${question.answers.join(', ')}.`);
        const ok = answer === 'cancel' ? programQueue.cancel(job.id) : answer === 'use_serial_number' ? programQueue.useSerial(job.id) : programQueue.answer(job.id, answer === 'yes');
        if (!ok) throw new ToolError('The question is no longer open. Call editor_job_get.');
        return jobView(job);
      },
    };
    jobs.add(job);
    follow(job);
    return jobView(job);
  }

  async function run(name, args, scopes, scope) {
    available();
    const x = prepare(args, scopes, scope);
    return launch(name, args, x);
  }

  async function restart(args) {
    if (!deviceBus || !programQueue) throw new ToolError('Restarting is not available here.');
    const row = projectOf(args.project);
    const d = resolveDevice(readProject(row).devices ?? [], args.device);
    if (!d.address) throw new ToolError('The device has no individual address.');
    if (programQueue.busy(row.id)) throw new ToolError('The project is being programmed right now. Nothing was sent.');
    if (d.secureLoaded === true && !secureOf?.(row.id, d.address)) throw restartError(new DeviceBusError(409, 'secureUnsupported', ''));
    try { await deviceBus.restartOnce({ project: row.id, deviceId: d.id, address: d.address }); } catch (e) { throw restartError(e); }
    return {
      project: projectRef(row), device: { address: d.address, name: d.name ?? '' }, restart: 'sent', confirmed: false,
      note: 'The restart was sent. KNX does not acknowledge it, so it is not confirmed; the device needs a few seconds until it answers again.',
    };
  }

  return {
    handlers: {
      editor_device_restart: restart,
      editor_device_program: (args) => run('editor_device_program', args, PROGRAM_SCOPES, args.scope ?? 'changed'),
      editor_device_unload: (args) => run('editor_device_unload', args, UNLOAD_SCOPES, args.scope),
    },
    sources: Object.fromEntries(PROGRAMMIEREN_DEFS.map((d) => [d.name, BUS_SOURCE])),
  };
}
