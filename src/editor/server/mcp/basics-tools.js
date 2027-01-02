import { ToolError, McpError, INVALID_PARAMS, assertToken } from '../../../shared/server/mcp/protocol.js';
import { checkArgs } from '../../../shared/server/mcp/args.js';
import { createForce } from '../../../shared/server/mcp/confirm.js';
import { fitPage } from '../../../shared/server/mcp/paging.js';
import { iaText } from '../../../shared/core/knxip.js';
import { gaStyleOf, dptById } from '../../../shared/core/group-addresses.js';
import { dptParts } from '../../../shared/core/dpt.js';
import { dptFit, dptId } from './dpt-fit.js';
import { mcpTitledTools, mcpTitleLang } from '../../../shared/core/mcp-levels.js';
import { createI18n } from '../../../shared/core/i18n.js';
import { monitorNames, gaAddressText } from '../../core/group-monitor.js';
import { createGroupValueService } from '../knxip/group-value.js';
import { createToolContext, enT } from './common.js';
import { gaNumberOf, gaEntries, dptOut, NOT_OPEN, NOTATIONS } from './ids.js';
import { encodeValue, readValue, valueOut } from './bus-values.js';
import { busError, busFailed, messageOf } from './tools-bus.js';
import { BUS_SOURCE } from './tools-zustand.js';
import { BASICS_DEFS, BASICS_GUIDE, LIMIT_DEFAULT, LIMIT_MAX } from './basics-defs.js';
import { connectionRows } from './connection-list.js';
import { dptRows, filterDpts } from './dpt-list.js';
import { createDiagnoseMonitors } from './diagnose-monitors.js';

const LIMIT_MS = 30000;
const CHUNK = 2000;
const SERVICES = new Set(['read', 'write', 'response']);
const WINDOW = 'window';
const hex = (bytes) => [...bytes].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const PROJECT_GONE = 'The project was closed or locked in the meantime; nothing was sent.';
const SECURED = 'This group address is secured (KNX Data Secure): it can only be used with its project (argument project). Nothing was sent.';
const BUSMONITOR = 'Nothing is sent in bus monitor mode: use a group monitor or a connection.';

const sourced = (data) => ({ data, untrusted: true, source: BUS_SOURCE });

export { dptId };

export function createMcpBasics({ policy, tokens = null, settings = null, projects, monitor = null, connections = null, hub = null, createBus, windowMonitors = () => [], groupSend = null, groupValueDeps = {}, now = () => Date.now(), setInterval, clearInterval, limitMs = LIMIT_MS }) {
  const ctx = createToolContext({ projects, canOpen: () => policy.current().allowed.has('editor_project_open') });
  const force = createForce({ now });
  const rights = () => policy.basics();
  const lockOpen = (id) => { try { return projects.isOpen(id) && !projects.lockState(id).locked; } catch { return false; } };
  const usable = (p) => lockOpen(p.id) && (projects.lockEpoch?.(p.id) ?? 0) === p.epoch;
  const own = createDiagnoseMonitors({ createBus, usable, now, ...(setInterval && { setInterval }), ...(clearInterval && { clearInterval }) });

  tokens?.onRevoke?.((id) => own.stopWhere((e) => e.tokenId === id));
  tokens?.access?.onChange(() => {
    const allowed = rights();
    own.stopWhere((e) => !allowed.has(`diagnose_${e.kind === 'group' ? 'groupmonitor' : 'busmonitor'}_start`));
  });
  projects.onProjectLock?.((prj) => own.dropProject(prj));

  const busmonKnown = new Map();
  const rows = () => connectionRows({ monitor, connections, hub }).map((r) => (busmonKnown.has(r.id) ? { ...r, bus_monitor: busmonKnown.get(r.id) } : r));
  const rowOf = (id) => {
    const row = rows().find((r) => r.id === id);
    if (!row) throw new ToolError(`Connection ${JSON.stringify(id)} is not known. Use connections to see the connections.`, { untrusted: true });
    return row;
  };
  const connectionRef = (id, list = rows()) => ({ id, ...(list.find((r) => r.id === id)?.name && { name: list.find((r) => r.id === id).name }) });

  function projectInfo(text) {
    const row = ctx.projectOf(text);
    return { id: row.id, name: row.name, epoch: projects.lockEpoch?.(row.id) ?? 0 };
  }
  const ref = (p) => ({ name: p.name, id: p.id });
  const windowProject = (inst) => {
    const id = inst.boundProjectId?.();
    if (!id || !lockOpen(id)) return null;
    const row = projects.listProjects().find((r) => r.id === id);
    return row ? { id, name: row.name, epoch: projects.lockEpoch?.(id) ?? 0 } : null;
  };

  function monitorsOf(kind) {
    const mode = kind === 'group' ? 'group' : 'busmon';
    return [
      ...windowMonitors().filter((m) => m.mode === mode && m.inst.recording()).map((m) => ({ id: m.id, window: true, inst: m.inst })),
      ...own.list(kind).map((e) => ({ id: e.id, window: false, inst: e.inst, entry: e })),
    ];
  }
  function monitorOf(kind, id, token) {
    const found = monitorsOf(kind).find((m) => m.id === id);
    if (!found || (!found.window && found.entry.tokenId !== (token?.id ?? null))) {
      throw new ToolError(`There is no ${kind === 'group' ? 'group' : 'bus'} monitor ${JSON.stringify(id)} you can use. Use diagnose_${kind === 'group' ? 'groupmonitor' : 'busmonitor'}_list.`);
    }
    if (found.entry) own.touch(found.entry);
    return found;
  }

  function list(kind) {
    own.sweep();
    const known = rows();
    const monitors = monitorsOf(kind).map((m) => {
      const s = m.inst.status();
      const project = m.window ? windowProject(m.inst) : own.projectOf(m.entry);
      const key = m.window ? (s.connection?.key ?? s.target?.key ?? null) : m.entry.key;
      return {
        id: m.id, connection: key ? connectionRef(key, known) : null, started_at: m.window ? s.startedAt : m.entry.started, telegrams: s.count, running: s.running,
        started_by: m.window ? WINDOW : m.entry.tokenName, ...(project && { project: ref(project) }),
        ...(!s.running && s.error && { ended: String(s.error.code) }),
      };
    });
    return sourced({ monitors });
  }

  async function withDeadline(promise, onLate) {
    let timer = null;
    const late = new Promise((_, reject) => { timer = globalThis.setTimeout(() => { onLate?.(); reject(new ToolError('The bus operation took too long.', { failed: true })); }, limitMs); timer.unref?.(); });
    try { return await Promise.race([promise, late]); } finally { globalThis.clearTimeout(timer); }
  }

  async function start(kind, args, context) {
    const row = rowOf(args.connection);
    const project = args.project === undefined ? null : projectInfo(args.project);
    if (kind === 'busmon' && row.in_use) throw new ToolError('This connection is in use (group monitor, bus monitor or another bus operation). A bus monitor needs a free connection; nothing was started.');
    const entry = own.add(kind, row.id, context.token, project);
    try {
      const status = await withDeadline(entry.inst.start({ project: project?.id ?? null }), () => own.remove(entry));
      if (!status.running || !status.connected) {
        const error = status.error ?? { code: 'connect' };
        if (error.code === 'busmonitorUnsupported' || error.code === 'busmonitorRouter') busmonKnown.set(row.id, false);
        if (String(error.code).startsWith('busmonitor')) throw new ToolError(messageOf(error.code), { failed: busFailed(error.code) });
        const detail = /^[A-Z0-9_]{1,40}$/.test(String(error.detail ?? '')) ? ` ${error.detail}` : '';
        throw new ToolError(`The connection could not be opened: ${messageOf(error.code)}${detail}`, { failed: busFailed(error.code) });
      }
      if (kind === 'busmon') busmonKnown.set(row.id, true);
      assertToken(context);
      if (!own.has(entry) || !rights().has(`diagnose_${kind === 'group' ? 'groupmonitor' : 'busmonitor'}_start`)) throw new ToolError('The monitor was stopped while it was starting.');
    } catch (e) {
      own.remove(entry);
      throw busError(e);
    }
    return sourced({ id: entry.id, connection: connectionRef(row.id), started_at: entry.started, ...(project && { project: ref(project) }) });
  }

  function stop(kind, args, context) {
    const entry = own.get(args.monitor);
    if (!entry || entry.kind !== kind || entry.tokenId !== (context.token?.id ?? null)) {
      throw new ToolError(`There is no monitor ${JSON.stringify(args.monitor)} started with this token; monitors of the user or of other tokens cannot be stopped.`);
    }
    own.remove(entry);
    return { data: { id: entry.id, stopped: true } };
  }

  function page(bus, { since, limit, fits, opts }) {
    const lastId = bus.status().lastId;
    const restarted = since !== undefined && since > lastId;
    if (since === undefined) {
      let found = [];
      for (let end = lastId; end > 0 && found.length < limit; end -= CHUNK) {
        const from = Math.max(0, end - CHUNK);
        const chunk = bus.telegrams(from, end - from, opts).filter((t) => t.id <= end);
        if (!chunk.length) break;
        found = [...chunk.filter(fits), ...found];
        if (chunk[0].id > from + 1) break;
      }
      return { list: found.slice(-limit), scanned: lastId, restarted };
    }
    const found = [];
    let scanned = restarted ? 0 : since;
    for (;;) {
      const chunk = bus.telegrams(scanned, CHUNK, opts);
      for (const t of chunk) {
        if (found.length >= limit) return { list: found, scanned, restarted };
        scanned = t.id;
        if (fits(t)) found.push(t);
      }
      if (chunk.length < CHUNK) return { list: found, scanned, restarted };
    }
  }

  function telegrams(kind, args, context) {
    const m = monitorOf(kind, args.monitor, context.token);
    const limit = args.limit ?? LIMIT_DEFAULT;
    const project = kind !== 'group' ? null : m.window ? windowProject(m.inst) : own.projectOf(m.entry);
    let ga = null;
    if (args.address !== undefined) {
      ga = gaNumberOf(args.address);
      if (ga === null) throw new ToolError(`Invalid group address ${JSON.stringify(args.address)}: use ${NOTATIONS}.`);
    }
    const from = m.window ? m.inst.recordingSince() ?? 0 : 0;
    const fits = kind === 'group'
      ? (t) => t.group && t.dst !== undefined && (SERVICES.has(t.service) || !!t.secure) && Date.parse(t.time) >= from && (ga === null || t.dst === ga)
      : (t) => t.kind !== 'event' && Date.parse(t.time) >= from;
    const { list: out, scanned, restarted } = page(m.inst, { since: args.since, limit, fits, opts: { project: project?.id ?? null } });
    let row;
    if (kind === 'group') {
      const p = project ? projects.readProjectShared(project.id) : null;
      const names = p ? monitorNames(p, enT) : null;
      const dpts = p ? projects.listDpts(project.id, { lang: 'en' }) : [];
      row = (t) => {
        const entry = names?.gas.get(t.dst);
        const open = !t.secure || (!!project && t.secure.status === 'ok');
        const dpt = entry?.dpt || null;
        const hasData = open && t.service !== 'read' && Array.isArray(t.data);
        const source = iaText(t.src);
        return {
          number: t.id, time: t.time, direction: t.dir === 'out' ? 'sent' : 'received', source, ...(names?.devices.get(t.src)?.name && { source_name: names.devices.get(t.src).name }),
          group_address: gaAddressText(t.dst, names?.style ?? 'ThreeLevel'), ...(entry?.name !== undefined && { name: entry.name }), ...(names && !entry && { unknown_address: true }),
          service: open ? t.service : 'secured', ...(dpt && { datapoint_type: dptOut(dpt) }),
          ...(dpt && hasData && valueOut(dpt, t.data, dptById(dpts, dpt)?.values ?? null)),
          ...(hasData && { raw: hex(t.data) }), ...(t.secure && { secure: open ? t.secure.status : 'not_decrypted' }),
        };
      };
    } else {
      row = (t) => ({
        number: t.id, time: t.time, raw: t.frame || t.raw || '', ...(!t.frame && { raw_format: 'cemi' }),
        ...(t.src !== null && t.src !== undefined && { source: iaText(t.src) }),
        ...(t.dst !== null && t.dst !== undefined && { destination: t.group ? gaAddressText(t.dst, 'ThreeLevel') : iaText(t.dst) }), ...(t.ack && { acknowledge: t.ack }),
      });
    }
    const items = out.map(row);
    const state = m.inst.status();
    return fitPage(items, { limit }, (pg) => ({
      monitor: m.id, running: state.running, ...(!state.running && state.error && { ended: String(state.error.code) }), ...(project && { project: ref(project) }),
      telegrams: pg.items, next_since: pg.items.length === items.length ? scanned : pg.items.at(-1).number,
      ...(restarted && { note: 'since is greater than the newest number: the telegrams are given from the start of the buffer.' }),
    }), { def: LIMIT_DEFAULT, max: LIMIT_MAX, source: BUS_SOURCE });
  }

  function target(args, context) {
    if ((args.connection === undefined) === (args.monitor === undefined)) throw new ToolError('Give either connection or monitor.');
    let m = null;
    let key;
    let mine = null;
    if (args.monitor !== undefined) {
      if (monitorsOf('busmon').some((x) => x.id === args.monitor)) throw new ToolError(BUSMONITOR);
      m = monitorOf('group', args.monitor, context.token);
      const s = m.inst.status();
      key = m.window ? (s.connection?.key ?? s.target?.key) : m.entry.key;
      if (!key) throw new ToolError('This monitor has no connection.');
      if (args.project === undefined) {
        if (m.window) {
          const bound = m.inst.boundProjectId?.();
          if (bound) { mine = windowProject(m.inst); if (!mine) throw new ToolError(PROJECT_GONE); }
        } else if (m.entry.project) { mine = own.projectOf(m.entry); if (!mine) throw new ToolError(PROJECT_GONE); }
      }
    } else key = rowOf(args.connection).id;
    if (args.project !== undefined) mine = projectInfo(args.project);
    return { key, project: mine, monitor: m };
  }

  function assertNotSecured(ga, m) {
    for (const r of projects.listProjects()) {
      if (r.damaged || r.upgrading || !lockOpen(r.id)) continue;
      let found;
      try { found = projects.groupSendTargets(r.id, ga); } catch { throw new ToolError(`It cannot be determined whether the group address is secured; nothing was sent. Give the project.`, { failed: true }); }
      if (found?.secure) throw new ToolError(SECURED);
    }
    if (m?.inst.telegrams(0, Infinity, { project: null }).some((t) => t.group && t.dst === ga && t.secure)) throw new ToolError(SECURED);
  }

  async function onBus({ key, project }, context, name, fn) {
    const bus = createBus({ mode: 'send', key, project: project?.id ?? null });
    const guard = () => {
      assertToken(context);
      if (!rights().has(name)) throw new ToolError('This function was switched off in the meantime; nothing was sent.');
      if (project && !usable(project)) throw new ToolError(PROJECT_GONE);
    };
    const send = bus.send.bind(bus);
    bus.send = (t) => { guard(); return send(t); };
    const service = createGroupValueService({
      ...groupValueDeps, bus: () => bus,
      ...(project ? { groupSend: groupSend && { send: (o) => { guard(); return groupSend.send({ ...o, key }); }, read: (o) => { guard(); return groupSend.read({ ...o, key }); } } } : { groupSend: null, groupSendTargets: null, groupObjects: null }),
    });
    try {
      guard();
      return await withDeadline(fn(service));
    } catch (e) {
      throw e?.code === 'none' ? new ToolError('The connection is not available.') : busError(e);
    } finally {
      bus.dispose('job');
    }
  }

  function address(args, project) {
    const number = gaNumberOf(args.address);
    if (number === null) throw new ToolError(`Invalid group address ${JSON.stringify(args.address)}: use ${NOTATIONS}.`);
    if (!project) return { number, entry: null, text: gaAddressText(number, 'ThreeLevel'), dpts: [], data: null };
    const data = projects.readProjectShared(project.id);
    const entry = gaEntries(data.groupAddresses).find((e) => e.number === number) ?? null;
    let dpts = [];
    try { dpts = projects.listDpts(project.id, { lang: 'en' }) ?? []; } catch { dpts = []; }
    return { number, entry, text: entry?.text ?? gaAddressText(number, gaStyleOf(data.groupAddresses)), dpts, data };
  }
  const namesOf = (dpts, dpt) => dptById(dpts, dpt)?.values ?? null;

  function dptOf(args, at, project) {
    const given = args.dpt === undefined ? null : dptId(args.dpt);
    const { known, checked } = dptFit({ projects, prj: project?.id, project: at.data, entry: at.entry, given, dpts: at.dpts });
    const generic = given && (dptParts(given)?.length ?? 0) < 2 && known && dptParts(known)?.[0] === dptParts(given)?.[0];
    const dpt = !given || generic ? known : given;
    return { dpt, checked, other: known && dpt !== known ? { project_datapoint_type: dptOut(known) } : {} };
  }

  async function read(args, context) {
    const t = target(args, context);
    const at = address(args, t.project);
    const { dpt, other } = dptOf(args, at, t.project);
    if (!t.project) assertNotSecured(at.number, t.monitor);
    const r = await onBus(t, context, 'diagnose_groupmonitor_read', (service) => service.read({ project: t.project?.id ?? null, ga: at.number, text: at.text, ...(args.timeout_ms !== undefined && { timeoutMs: args.timeout_ms }) }));
    const source = Number.isInteger(r.source) ? iaText(r.source) : null;
    const names = t.project && source ? projects.readProjectShared(t.project.id).devices?.find((d) => d.address === source)?.name : null;
    return sourced({
      connection: connectionRef(t.key), ...(t.project && { project: ref(t.project) }), group_address: at.text, ...(at.entry && { name: at.entry.name }), ...(t.project && !at.entry && { unknown_address: true }),
      ...(dpt && { datapoint_type: dptOut(dpt) }), ...other, answered: r.answered,
      ...(r.value && readValue(dpt ?? '', r.value, namesOf(at.dpts, dpt))),
      ...(source && { source }), ...(names && { source_name: names }),
      ...(r.secure && { secured: true, via_device: r.device }),
      ...(!r.answered && { note: 'No device answered. A group object only answers reads when its Read flag is set.' }),
    });
  }

  async function write(args, context) {
    const t = target(args, context);
    const at = address(args, t.project);
    const { dpt, checked, other } = dptOf(args, at, t.project);
    const value = encodeValue(dpt, args.value, namesOf(at.dpts, dpt));
    if (!t.project) assertNotSecured(at.number, t.monitor);
    let preview = null;
    if (t.project && !at.entry?.dpt && !checked) {
      preview = {
        connection: connectionRef(t.key), project: ref(t.project), group_address: at.text, value: args.value, datapoint_type: dptOut(dpt),
        warning: at.entry ? `Group address ${at.text} has no datapoint type in the project; the value would be sent as ${dptOut(dpt)}.` : `Group address ${at.text} does not exist in the project.`,
      };
    }
    const sure = force({ tool: 'diagnose_groupmonitor_write', given: args.force, tokenId: context.token?.id ?? null, preview, key: JSON.stringify([t.key, at.number, args.value, dpt, t.project?.id ?? null, t.project ? projects.stateId(t.project.id) : null]) });
    if (sure.answer) return sourced(sure.answer);
    let r;
    try {
      r = await onBus(t, context, 'diagnose_groupmonitor_write', (service) => service.write({ project: t.project?.id ?? null, ga: at.number, text: at.text, data: value.data, small: value.small }));
    } catch (e) { sure.back(); throw e; }
    return sourced({
      connection: connectionRef(t.key), ...(t.project && { project: ref(t.project) }), group_address: at.text, ...(at.entry && { name: at.entry.name }),
      datapoint_type: dptOut(dpt), ...other, sent: true, ...readValue(dpt, value, namesOf(at.dpts, dpt)), ...(r.secure && { secured: true, via_device: r.device }),
    });
  }

  function dptList(args) {
    const row = args.project === undefined ? null : ctx.projectOf(args.project);
    const all = filterDpts(dptRows(row ? projects.listDpts(row.id, { lang: 'en' }) ?? [] : []), args.search);
    const source = 'knx-project';
    const data = fitPage(all, args, (pg) => ({ ...(row && { project: ctx.projectRef(row) }), datapoint_types: pg.items.map((r) => r.out), total: pg.total, next_cursor: pg.next_cursor }), { source });
    return row ? { data, untrusted: true, source } : { data };
  }

  const handlers = {
    dpts: dptList,
    connections: (args) => fitPage(rows(), args, (pg) => ({ connections: pg.items, total: pg.total, next_cursor: pg.next_cursor }), { source: BUS_SOURCE }),
    diagnose_groupmonitor_list: () => list('group'),
    diagnose_groupmonitor_start: (args, context) => start('group', args, context),
    diagnose_groupmonitor_telegram_list: (args, context) => telegrams('group', args, context),
    diagnose_groupmonitor_read: read,
    diagnose_groupmonitor_stop: (args, context) => stop('group', args, context),
    diagnose_groupmonitor_write: write,
    diagnose_busmonitor_list: () => list('busmon'),
    diagnose_busmonitor_start: (args, context) => start('busmon', args, context),
    diagnose_busmonitor_telegram_list: (args, context) => telegrams('busmon', args, context),
    diagnose_busmonitor_stop: (args, context) => stop('busmon', args, context),
  };
  const PAGED = new Set(['connections', 'diagnose_groupmonitor_telegram_list', 'diagnose_busmonitor_telegram_list']);

  const allowed = () => new Set(['connections', 'dpts', ...rights()]);
  function language() {
    try { return settings?.getSettings().lang ?? ''; } catch { return ''; }
  }
  let tail = Promise.resolve();

  async function call(name, args = {}, context = {}) {
    const def = BASICS_DEFS.find((d) => d.name === name);
    const run = async () => {
      assertToken(context);
      if (!def || !allowed().has(name)) throw new McpError(INVALID_PARAMS, `Unknown tool: ${name}`);
      checkArgs(def, args);
      let out;
      try { out = await handlers[name](args, context); } catch (e) {
        if (e?.status === 423) throw new ToolError(NOT_OPEN);
        throw busError(e);
      }
      return PAGED.has(name) ? sourced(out) : out;
    };
    if (def?.queue !== 'bus') return run();
    const result = tail.then(run);
    tail = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    tools: ({ all = false } = {}) => { const ok = allowed(); return mcpTitledTools(BASICS_DEFS.filter((d) => all || ok.has(d.name)), createI18n(mcpTitleLang(language())).t); },
    call,
    guide: () => BASICS_GUIDE,
    monitors: own,
    closeAll: () => own.closeAll(),
  };
}
