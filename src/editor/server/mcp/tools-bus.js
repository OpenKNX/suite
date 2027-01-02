import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { fitPage } from '../../../shared/server/mcp/paging.js';
import { iaText } from '../../../shared/core/knxip.js';
import { appStateKey } from '../../../shared/core/line-scan.js';
import { LOAD_STATES, RUN_STATES } from '../../../shared/core/line-scan-masks.js';
import { ProgModeError } from '../../../shared/core/prog-mode.js';
import { BusError } from '../knxip/bus.js';
import { DeviceError } from '../knxip/device.js';
import { LineScanError } from '../knxip/line-scan.js';
import { ProgModeSearchError } from '../knxip/progmode.js';
import { GroupSendError } from '../knxip/group-send.js';
import { GroupValueError } from '../knxip/group-value.js';
import { ToolError, parsePa, parseLine, paParts, resolveDevice } from './ids.js';
import { PROJECT_PROP, NOTE } from './common.js';
import { BUS_SOURCE } from './tools-zustand.js';
import { etsVersion } from '../../../shared/core/format.js';

export const LIMIT_MS = 30000;
const BLINK_DEFAULT = 5;
const BLINK_MAX = 30;

const NO_CONNECTION = 'No bus connection is available for this project. In the editor open the project and choose a connection (connection menu of the project; line scan and programming mode search: the menu of that page in Diagnostics) or check that the automatic search found an interface (connections), then try again.';
const NEEDS_ACCESS = 'The connection needs access data (KNX Secure or cloud) that must be entered in the editor; this is not possible over MCP.';
const BUSY = 'Another bus operation of this kind is already running in the editor (started there or over MCP). Wait until it has finished, then try again.';
export const CHECK_FIRST = 'Before sending, check the connection chosen for the project (connections) and the group address: the telegram goes to the real bus.';

const MESSAGES = {
  busy: BUSY, none: NO_CONNECTION,
  notConnected: 'No connection to the bus.', closed: 'The connection was closed.', connect: 'The connection to the bus failed.',
  busmonitorUnsupported: 'This interface does not support a bus monitor. Use another connection from connections.',
  busmonitorRouter: 'This connection belongs to a router, which has no bus monitor. Use another connection from connections.',
  busmonitorBusy: 'A bus monitor needs the interface alone, but another tunnel is open on it. Close that one or use another connection from connections.',
  passive: 'Nothing is sent in bus monitor mode.', busmonitorActive: 'Nothing is sent in bus monitor mode.',
  addressInUse: 'The source address is used by another device or program; try again.', noFreeAddress: 'No free source address was found in the backbone 0.0.x.', ownAddress: 'The source address in the backbone 0.0.x could not be determined.',
  frameNotAllowed: 'This frame must not be sent.', targetInUse: 'Another operation is connected to this device over the same interface.',
  routingKeyMissing: NEEDS_ACCESS, secureNoAccess: NEEDS_ACCESS, secureLogin: NEEDS_ACCESS, secureServer: NEEDS_ACCESS, secureNeedsTcp: NEEDS_ACCESS, secureSession: NEEDS_ACCESS, cloudToken: NEEDS_ACCESS, cloudTokenRejected: NEEDS_ACCESS,
  secureUnsupported: 'The device is in secure mode and the project has no secure access to it.', secureNoSync: 'The secure access to the device failed.', secureApduTooSmall: 'The path to the device allows too small telegrams for a secured transfer. Nothing was sent.',
  noDevice: 'No device of the project can send or read this secured group address for the editor. Nothing was sent.', unreachable: 'No device answered the secured request. Nothing was sent.', rejected: 'The device rejected the secured request. Nothing was sent.',
  projectUnreadable: 'It cannot be determined whether the group address is secured; nothing was sent.',
  rfSemiUnreachable: 'The RF device cannot be reached without pressing its programming button.', timeout: 'No confirmation from the bus in time.', status: 'The interface or bus did not confirm the telegram.',
  noReply: 'The device does not answer.', refused: 'The device refused the connection.', unsupported: 'The device does not support this.', invalid: 'Invalid input for the bus operation.',
};
const BUS_ERRORS = [BusError, DeviceError, LineScanError, ProgModeSearchError, ProgModeError, GroupSendError, GroupValueError];
const REFUSED = new Set([
  'busy', 'none', 'busmonitorUnsupported', 'busmonitorRouter', 'busmonitorBusy', 'usbBusmonitor', 'passive', 'busmonitorActive', 'frameNotAllowed', 'targetInUse', 'invalid', 'noDevice',
  'routingKeyMissing', 'secureNoAccess', 'secureNeedsTcp', 'secureUnsupported', 'secureApduTooSmall', 'localGone', 'cloudAccess', 'cloudAuto', 'cloudKey', 'cloudProject', 'cloudDevice', 'cloudToken',
  'deviceBusy', 'restartTooSoon',
]);
export const busFailed = (code) => !REFUSED.has(code);
export const messageOf = (code) => MESSAGES[code] ?? `The bus operation failed (code ${String(code).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}).`;
export const busError = (e) => (BUS_ERRORS.some((c) => e instanceof c) ? new ToolError(messageOf(e.code), { failed: busFailed(e.code) }) : e);

const BUS_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const bus = (def, annotations = {}, queue = 'bus') => ({ ...def, annotations: { ...BUS_ANNOTATIONS, ...annotations }, queue });
const query = (def) => bus(def);
const DEVICE_PROP = { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address like "1.1.5" or the exact device name.' };
export const BUS_DEFS = [
  query({
    name: 'editor_line_scan',
    label: N_('Prüft eine Linie darauf, welche Geräte antworten.'),
    title: 'Scan a line',
    description: `Starts a scan of a line ("1.1"): which devices answer, mask, serial number, programming mode, status and optionally the application. Returns a job_id at once; get the result with editor_job_get. Only one scan at a time, shared with the editor. Nothing is written to devices. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, line: { type: 'string', pattern: '^\\s*\\d{1,2}\\.\\d{1,2}\\s*$', description: 'Line "area.line", e.g. "1.1".' }, application: { type: 'boolean', description: 'Also read the application of each device (default true, slower).' } }, ['project', 'line']),
  }),
  query({
    name: 'editor_device_check',
    label: N_('Prüft, ob ein Gerät erreichbar ist und seine Applikation zum Projekt passt.'),
    title: 'Check a device',
    description: `Is the device reachable, and does its application match the project? Reads mask, manufacturer, serial number, programming mode, load and run state and application. Only reading. device is an individual address (also one not in the project) or a device name. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: DEVICE_PROP }, ['project', 'device']),
  }),
  query({
    name: 'editor_device_info_read',
    label: N_('Liest die Geräteinformationen vom Bus.'),
    title: 'Read device information',
    description: `Starts reading the device information from the bus: state, firmware, load state of the tables and, for a project device with application, the comparison of its group address links with the project. Returns a job_id at once; get the result with editor_job_get. Only reading. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: DEVICE_PROP }, ['project', 'device']),
  }),
  bus({
    name: 'editor_device_blink',
    label: N_('Lässt ein Gerät für kurze Zeit blinken, um es zu finden.'),
    title: 'Blink a device',
    description: `Lets a device blink (programming LED on and off) to find it, for a limited time; afterwards the previous programming mode is restored. Returns a job_id at once; stop early with editor_job_cancel. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: DEVICE_PROP, seconds: { type: 'integer', minimum: 1, maximum: BLINK_MAX, description: `Duration in seconds (default ${BLINK_DEFAULT}, maximum ${BLINK_MAX}).` } }, ['project', 'device']),
  }, { readOnlyHint: false, idempotentHint: false }),
  query({
    name: 'editor_prog_mode_scan',
    label: N_('Fragt ab, welche Geräte gerade im Programmiermodus sind.'),
    title: 'Devices in programming mode',
    description: `Asks once (one broadcast with a time window of a few seconds) which devices are in programming mode right now, with name and product from the project. Only reading; programming mode is not switched. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP }, ['project']),
  }),
];

const unavailable = (what) => new ToolError(`${what} is not available here.`);
const maskText = (mask) => (Number.isInteger(mask) ? mask.toString(16).toUpperCase().padStart(4, '0') : null);
const stateName = (list, n) => (Number.isInteger(n) ? list[n] ?? n : null);

export function appMatch(appId, application) {
  const m = /^M-([0-9A-F]{4})_A-([0-9A-F]{4})-([0-9A-F]{2})/i.exec(String(appId ?? ''));
  if (!application) return 'unknown';
  if (application.empty) return 'no_application_in_device';
  if (!m) return 'unknown';
  const [manufacturer, number, version] = m.slice(1).map((x) => Number.parseInt(x, 16));
  if (application.manufacturer !== manufacturer || application.number !== number) return 'different_application';
  return application.version === version ? 'same' : 'different_version';
}

export function busTools(ctx, { lineScan = null, device = null, progModeSearch = null, busTiming = {} } = {}) {
  const { projects, projectOf, projectRef, readProject, jobs } = ctx;
  const limitMs = busTiming.limitMs ?? LIMIT_MS;

  function deadline(promise) {
    let timer = null;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new ToolError('The bus operation took too long. The device may be unreachable; it may still be busy for a moment.', { failed: true })), limitMs); timer.unref?.(); });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }
  const run = async (fn) => { try { return await deadline(fn()); } catch (e) { throw busError(e); } };
  const sync = (fn) => { try { return fn(); } catch (e) { throw busError(e); } };

  function deviceOf(p, text) {
    const pa = parsePa(text);
    const list = p.devices ?? [];
    if (pa && !list.some((d) => { const x = parsePa(d.address); return x && x.area === pa.area && x.line === pa.line && x.device === pa.device; })) return { address: `${pa.area}.${pa.line}.${pa.device}`, dev: null };
    const dev = resolveDevice(list, text);
    if (!parsePa(dev.address)) throw new ToolError('The device has no individual address.');
    return { address: dev.address, dev };
  }
  const deviceRef = (address, dev) => ({ address, ...(dev && { name: dev.name ?? '' }), in_project: !!dev });
  const byAddress = (p) => new Map((p.devices ?? []).filter((d) => d.address).map((d) => [d.address, d]));

  function remember(kind, row, job) {
    const entry = { kind, project: row.id, job };
    jobs.add({ id: job.id, kind, project: row.id, running: () => job.state === 'running', view: (args) => jobResult(entry, args), cancel: () => cancelJob(entry), stop: () => stopJob(entry) });
  }

  function stopJob(entry) {
    if (entry.job.state === 'running' && entry.job.cancellable !== false) entry.cancelled = true;
    if (entry.kind === 'line_scan') lineScan.cancel(entry.job.id); else device.cancel(entry.job.id);
  }

  async function cancelJob(entry) {
    projectOf(entry.project);
    stopJob(entry);
    await run(() => entry.job.settled);
    return jobResult(entry, {});
  }

  const stateOut = (d) => ({
    mask: maskText(d.mask), manufacturer: d.manufacturer ?? null, serial: d.serial ?? null, prog_mode: d.progMode ?? null,
    load_state: stateName(LOAD_STATES, d.loadState), run_state: stateName(RUN_STATES, d.runState), application_status: appStateKey(d),
  });
  const appOut = (a) => (a ? { manufacturer: a.manufacturer ?? null, number: a.number ?? null, version: a.version === undefined || a.version === null ? null : etsVersion(a.version), ...(a.empty && { empty: true }) } : null);
  const matchOut = (dev, application) => (dev ? { project_application: dev.appId ?? null, application_matches: dev.appId ? appMatch(dev.appId, application) : 'unknown' } : {});

  function jobResult(entry, args) {
    const row = projectOf(entry.project);
    const p = readProject(row);
    const view = entry.kind === 'line_scan' ? lineScan.view(entry.job) : entry.kind === 'device_info' ? device.infoView(entry.job) : device.view(entry.job);
    const base = {
      job_id: entry.job.id, kind: entry.kind, project: projectRef(row), state: entry.cancelled && view.state === 'done' ? 'cancelled' : view.state,
      ...(view.state === 'running' && view.step && { step: view.step, progress: view.steps?.[view.step] ?? null }),
      ...(view.waitPress && { waiting_for: 'press the programming button of the RF device' }),
      ...(view.error && { error: { code: String(view.error.code), message: messageOf(view.error.code) } }),
    };
    if (entry.kind === 'line_scan') {
      const devices = byAddress(p);
      return fitPage(view.found ?? [], args, (pg) => ({
        ...base, line: view.line, ...(view.durationMs !== undefined && { duration_ms: view.durationMs }),
        devices: pg.items.map((d) => {
          const dev = devices.get(d.address);
          return { address: d.address, in_project: !!dev, ...(dev && { name: dev.name ?? '' }), found: d.state, ...stateOut(d), ...(d.application && { application: appOut(d.application), ...matchOut(dev, d.application) }) };
        }),
        prog_mode_devices: (view.progModeDevices ?? []).map((x) => (typeof x === 'number' ? iaText(x) : x.address ?? x)),
        total: pg.total, next_cursor: pg.next_cursor,
      }), { source: BUS_SOURCE });
    }
    if (entry.kind === 'device_info') {
      const info = view.info;
      const dev = byAddress(p).get(view.address);
      if (!info) return { ...base, device: deviceRef(view.address, dev) };
      const rows = info.groups?.rows ?? [];
      return fitPage(rows, args, (pg) => ({
        ...base, device: deviceRef(view.address, dev),
        info: {
          reachable: info.reachable, ...stateOut(info), application: appOut(info.application), ...matchOut(dev, info.application),
          order_info: info.orderInfo ?? null, hardware_type: info.hardwareType ?? null, firmware: info.firmware ?? null,
          table_load_states: info.tables ? Object.fromEntries(Object.entries(info.tables).map(([k, v]) => [k, stateName(LOAD_STATES, v)])) : null,
          ...(info.groupsError && { group_links_error: messageOf(info.groupsError.code) }),
          ...(info.groups && { group_links: { rows: pg.items.map((r) => ({ group_address: r.text, name: r.name, com_number: r.asap, com: r.ko, state: r.state })), in_device: info.groups.links } }),
        },
        total: pg.total, next_cursor: pg.next_cursor,
      }), { source: BUS_SOURCE });
    }
    return { ...base, device: deviceRef(view.address, byAddress(p).get(view.address)), phase: view.phase, programming_mode_restored: view.restored };
  }

  const handlers = {
    editor_line_scan(args) {
      const row = projectOf(args.project);
      if (!lineScan) throw unavailable('The line scan');
      const line = parseLine(args.line);
      if (!line) throw new ToolError(`Invalid line ${JSON.stringify(args.line)}: use "area.line", e.g. "1.1".`);
      const expect = (readProject(row).devices ?? []).filter((d) => { const x = paParts(d.address); return x && x[0] === line.area && x[1] === line.line; }).map((d) => d.address);
      const job = sync(() => lineScan.start({ line: `${line.area}.${line.line}`, details: true, application: args.application !== false, status: true, apdu: false, project: row.id, expect, page: 'scan' }));
      remember('line_scan', row, job);
      return { job_id: job.id, kind: 'line_scan', project: projectRef(row), state: job.state, line: `${line.area}.${line.line}` };
    },

    async editor_device_check(args) {
      const row = projectOf(args.project);
      if (!device) throw unavailable('The device check');
      const { address, dev } = deviceOf(readProject(row), args.device);
      const r = await run(() => device.check(address, { application: true, project: row.id }));
      return {
        project: projectRef(row), device: deviceRef(address, dev), reachable: r.reachable,
        ...(r.reachable && { ...stateOut(r), application: appOut(r.application), ...matchOut(dev, r.application) }),
        ...(r.conflict && { conflict: 'Several devices answer on this individual address.' }),
      };
    },

    editor_device_info_read(args) {
      const row = projectOf(args.project);
      if (!device) throw unavailable('The device information');
      const { address, dev } = deviceOf(readProject(row), args.device);
      const t = dev ? projects.infoTarget(row.id, dev.id) : { address, model: null, describe: null, projectGroups: null };
      const job = sync(() => device.startInfo(t.address, { model: t.model, groups: !!t.model, projectGroups: t.projectGroups, describe: t.describe, project: row.id }));
      remember('device_info', row, job);
      return { job_id: job.id, kind: 'device_info', project: projectRef(row), state: job.state, device: deviceRef(address, dev) };
    },

    editor_device_blink(args) {
      const row = projectOf(args.project);
      if (!device) throw unavailable('Blinking');
      const { address, dev } = deviceOf(readProject(row), args.device);
      const seconds = args.seconds ?? BLINK_DEFAULT;
      const job = sync(() => device.startBlink(address, { project: row.id }));
      const keep = setInterval(() => device.get(job.id), 1000);
      const stop = setTimeout(() => device.cancel(job.id), seconds * (busTiming.blinkUnitMs ?? 1000));
      keep.unref?.(); stop.unref?.();
      job.settled?.finally(() => { clearInterval(keep); clearTimeout(stop); });
      remember('blink', row, job);
      return { job_id: job.id, kind: 'blink', project: projectRef(row), state: job.state, device: deviceRef(address, dev), seconds };
    },

    async editor_prog_mode_scan(args) {
      const row = projectOf(args.project);
      if (!progModeSearch) throw unavailable('The programming mode search');
      const devices = byAddress(readProject(row));
      const r = await run(() => progModeSearch.once({ project: row.id }));
      return {
        project: projectRef(row), waited_ms: r.waitMs,
        devices: r.devices.map((x) => {
          const dev = devices.get(x.address);
          return { address: x.address, in_project: !!dev, ...(dev && { name: dev.name ?? '', product: dev.product?.text ?? '' }), ...(x.count > 1 && { several_devices_with_this_address: x.count }) };
        }),
      };
    },
  };
  const sources = Object.fromEntries(BUS_DEFS.map((d) => [d.name, BUS_SOURCE]));
  return { handlers, sources };
}
