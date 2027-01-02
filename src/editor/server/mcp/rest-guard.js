import express from 'express';
import { MCP_HEADER, MCP_TOKEN_ID_HEADER } from '../../../shared/server/access/gateway.js';
import { EDITOR_ACTIONS } from './actions.js';
import { createMcpBusJobs } from './bus-jobs.js';
import { keysLost } from './tools-aufbau-kit.js';
import { createRestConfirm } from '../../../shared/server/mcp/rest-confirm.js';
import { StoreError } from '../store/projects.js';
import { ToolError } from './ids.js';
import { callContext } from './lease.js';

const LEASE_HEADER = 'x-openknx-lease';
const WINDOW_HEADERS = ['x-openknx-window', 'x-openknx-page', 'x-openknx-op', 'x-openknx-step', 'x-openknx-from', 'x-openknx-supersedes'];

const P = '/api/projects/:prj';
const READ_ROUTES = [
  ['/api/about', { anyOf: EDITOR_ACTIONS.names }],
  ['/api/catalog', ['global_catalog_list']], ['/api/catalog/:pid/hardware', ['global_catalog_get']],
  ['/api/projects', ['project_list']],
  [P, ['project_get', 'device_list', 'device_get', 'ga_list', 'ga_get', 'topology_list', 'building_list', 'function_list', 'trade_list', 'todo_list']],
  [`${P}/topology`, ['topology_list']], [`${P}/buildings`, ['building_list', 'function_list']],
  [`${P}/functions`, ['function_list']], [`${P}/functions/:fn`, ['function_list']], [`${P}/trades`, ['trade_list']], [`${P}/trades/:trade`, ['trade_list']],
  [`${P}/devices`, ['device_list', 'device_get']], [`${P}/devices/:dev`, ['device_get']], [`${P}/devices/:dev/channels`, ['device_get']], [`${P}/devices/:dev/ko-tree`, ['device_get']],
  [`${P}/group-addresses`, ['ga_list']], [`${P}/group-addresses/:id/associations`, ['ga_get']], [`${P}/group-addresses/lengths`, ['ga_list']], [`${P}/group-addresses/:id/references`, ['ga_get']],
  [`${P}/dpts`, { anyOf: ['ga_list', 'ga_get', 'device_get'] }], [`${P}/catalog`, ['catalog_list']], [`${P}/snapshots`, ['backup_list']],
  [`${P}/attachments`, ['attachment_list']], [`${P}/attachments/:name`, ['attachment_download']],
];

const full = (names) => Object.freeze(names.map((n) => (n.startsWith('editor_') || n.startsWith('diagnose_') ? n : `editor_${n}`)));
const route = (method, pattern, need, more = {}) => Object.freeze({ method, pattern, ...(Array.isArray(need) ? { actions: full(need) } : { anyOf: full(need.anyOf) }), ...more });
const write = (method, path, need, more = {}) => route(method, `${P}${path}`, need, { lease: true, ...more });
const free = (method, pattern, need, more = {}) => route(method, pattern, need, more);
const bus = (method, pattern, need, more = {}) => route(method, `/api/diagnostics${pattern}`, need, more);
const busPost = (pattern, need, fields, more = {}) => bus('POST', pattern, need, { body: 'project', fields: Object.freeze(fields), ...more });
const DEL = { confirm: true };
const [SCAN, BLINK, INFO, RUN, PROGMODE] = ['line_scan', 'blink', 'device_info', 'test_run', 'prog_mode_scan'].map((job) => ({ job }));
const JOB_SERVICES = {
  line_scan: (s) => s.lineScan, blink: (s) => s.device, device_info: (s) => s.device, test_run: (s) => s.testRuns?.(), prog_mode_scan: (s) => s.progModeSearch,
};
const restJob = (kind, id, services) => ({
  stop: () => JOB_SERVICES[kind](services())?.cancel(id),
  running: () => JOB_SERVICES[kind](services())?.get(id)?.state === 'running',
});
const T = '/topology';
const B = '/buildings';
const F = '/functions';
const TR = '/trades';
const G = '/group-addresses';
const D = '/devices';

const F_ = (...names) => Object.freeze(names);
const has = (fields, more = {}) => ({ fields: F_(...fields), ...more });
const NONE = has([]);
const NODE = ['name', 'description', 'medium'];
const TOPO = [...NODE, 'domainAddress', 'address'];
const SPACE = ['parent', 'name', 'number', 'description', 'usage', 'line'];
const NAMED = ['name', 'number', 'description'];
const GA = ['name', 'address', 'description', 'dpt', 'central', 'security'];
const LINK = ['adoptDpt', 'mixedDpt'];
const assigns = (b) => Array.isArray(b.groupAddresses) && b.groupAddresses.some((e) => Object.keys(e ?? {}).some((k) => k !== 'ga' && k !== 'role'));

const nodeSecurity = (projects, prj, id) => findById(projects.readProjectShared(prj).groupAddresses, id)?.security ?? 'auto';
const linkLosses = (op) => (projects, prj, params, body) => projects.batchLinks(prj, op(params, body), { dryRun: true }).keyedDrop;
const KEYS = {
  ga: (projects, prj, { id }, body) => (body.security !== undefined && body.security !== nodeSecurity(projects, prj, id) ? projects.groupKeyLosses(prj, { security: { ga: id, value: body.security } }) : []),
  move: (projects, prj, { id }, body) => projects.groupKeyLosses(prj, { move: { ga: id, parent: body.parent } }),
  import: (projects, prj, _params, body) => (Array.isArray(body.ops) && body.ops.length ? projects.groupKeyLosses(prj, { importOps: body.ops }) : []),
  link: linkLosses(({ dev }, body) => ({ ops: [{ ...body, op: 'link', device: dev }] })),
  unlink: linkLosses(({ dev, com, ga }) => ({ ops: [{ op: 'unlink', device: dev, com, ...(ga !== undefined && { ga }) }] })),
  moveLink: linkLosses(({ dev, com, ga }, body) => ({ ops: [{ ...body, op: 'move', device: dev, com, from: ga }] })),
  batch: linkLosses((_params, body) => body),
  device: (projects, prj, { dev }, body) => (body.address === undefined && body.line === undefined && body.space === undefined ? [] : projects.groupKeyLosses(prj, { update: { device: dev, patch: body } })),
  duplicate: (projects, prj, { dev }, body) => projects.groupKeyLosses(prj, { duplicate: { device: dev, options: { ...(body.line !== undefined && { line: body.line }), ...(body.links === true && { links: true }) } } }),
  state: (projects, prj, { dev }, body) => (Array.isArray(body.unlink) && body.unlink.length ? projects.groupKeyLosses(prj, { unlink: { device: dev, coms: body.unlink } }) : []),
};

const WRITE_ROUTES = [
  free('POST', `${P}/open`, ['project_open'], { fields: Object.freeze(['password']), opens: true }),
  free('POST', '/api/projects', ['project_create'], { fields: Object.freeze(['name', 'description']) }),
  write('PATCH', '', ['project_update'], { fields: Object.freeze(['name', 'description', 'projectNumber', 'contractNumber', 'projectType', 'status', 'projectStart', 'projectEnd', 'tags', 'archived']) }),
  free('POST', `${P}/duplicate`, ['project_copy'], { fields: Object.freeze(['name']) }),
  free('POST', `${P}/backups`, ['backup_create'], { fields: Object.freeze(['text']) }),
  write('POST', `${T}/areas`, ['topology_create'], has([...NODE, 'address'])), write('PATCH', `${T}/areas/:area`, ['topology_update'], has([...TOPO, 'areaName'])), write('DELETE', `${T}/areas/:area`, ['topology_delete'], DEL),
  write('POST', `${T}/areas/:area/lines`, ['topology_create'], has([...NODE, 'address'])), write('PATCH', `${T}/lines/:line`, ['topology_update'], has(TOPO)), write('DELETE', `${T}/lines/:line`, ['topology_delete'], DEL),
  write('POST', `${T}/lines/:line/segments`, ['topology_create'], has(NODE)), write('PATCH', `${T}/lines/:line/segments/:segment`, ['topology_update'], has([...NODE, 'domainAddress'])),
  write('DELETE', `${T}/lines/:line/segments/:segment`, ['topology_delete'], { ...DEL, noQuery: F_('devices') }),
  write('POST', `${B}/spaces`, ['building_create'], has(['type', ...SPACE])), write('PATCH', `${B}/spaces/:space`, ['building_update'], has(SPACE)), write('POST', `${B}/spaces/:space/copy`, ['building_copy'], has(['parent', 'links'])), write('DELETE', `${B}/spaces/:space`, ['building_delete'], DEL),
  write('POST', `${B}/spaces/:space/functions`, ['function_create'], has(['type', ...NAMED, 'groupAddresses'], { also: (b) => (b.groupAddresses === true ? ['editor_ga_create'] : []), denied: assigns })),
  write('POST', `${F}/:fn/copy`, ['function_create', 'function_assign'], has(['space', 'links'])), write('PATCH', `${F}/:fn`, ['function_update'], has([...NAMED, 'space'])), write('DELETE', `${F}/:fn`, ['function_delete'], DEL),
  write('POST', `${F}/:fn/group-addresses`, ['function_assign'], has(['ga', 'role', 'create'], { also: (b) => (b.create !== undefined ? ['editor_ga_create'] : []) })), write('PATCH', `${F}/:fn/group-addresses/:ga`, ['function_assign'], has(['role'])), write('DELETE', `${F}/:fn/group-addresses/:ga`, ['function_assign']),
  write('POST', `${F}/:fn/channels`, ['function_assign'], has(['device', 'channel'])), write('DELETE', `${F}/:fn/channels/:dev/:channel`, ['function_assign']),
  write('POST', TR, ['trade_create'], has(['parent', ...NAMED])), write('PATCH', `${TR}/:trade`, ['trade_update'], has(['parent', ...NAMED])), write('POST', `${TR}/:trade/copy`, ['trade_create'], has(['parent', 'links'])), write('DELETE', `${TR}/:trade`, ['trade_delete'], DEL),
  write('PUT', `${TR}/:trade/devices/:dev`, ['trade_update'], NONE), write('DELETE', `${TR}/:trade/devices/:dev`, ['trade_update']),
  write('POST', '/todos', ['todo_create'], has(['description', 'status'])), write('PATCH', '/todos/:todo', ['todo_update'], has(['description', 'status'])), write('DELETE', '/todos/:todo', ['todo_delete'], DEL),
  write('POST', G, ['ga_create'], has(['parent', ...GA])), write('PATCH', `${G}/:id`, ['ga_update'], has([...GA, 'mixedDpt'], { keys: KEYS.ga })),
  write('POST', `${G}/:id/copy`, ['ga_copy'], has(['parent', 'address'])), write('POST', `${G}/:id/move`, ['ga_move'], has(['parent'], { keys: KEYS.move })), write('DELETE', `${G}/:id`, ['ga_delete'], DEL),
  write('POST', `${G}/import`, ['ga_import'], has(['ops', 'fileName'], { keys: KEYS.import, big: true })), free('POST', `${P}${G}/import/plan`, ['ga_import'], has(['parsed'], { big: true })),
  route('POST', `${P}${G}/references`, ['ga_get'], has(['ids'], { big: true })),
  write('POST', `${D}/:dev/links`, ['link_update'], has(['com', 'coms', 'ga', 'gas', 'send', ...LINK], { keys: KEYS.link })), write('DELETE', `${D}/:dev/links/:com`, ['link_update'], { keys: KEYS.unlink }),
  write('DELETE', `${D}/:dev/links/:com/:ga`, ['link_update'], { keys: KEYS.unlink }), write('PATCH', `${D}/:dev/links/:com/:ga`, ['link_update'], has(['to', ...LINK], { keys: KEYS.moveLink })),
  write('POST', '/links/batch', ['link_update'], has(['ops', ...LINK], { keys: KEYS.batch, big: true })), write('PATCH', `${D}/:dev/coms/:ref`, ['device_com_update'], has(['description', 'dpt', 'priority', 'flags', 'reset'])),
  write('POST', '/catalog', { anyOf: ['global_catalog_adopt', 'device_create'] }, { fields: Object.freeze(['pid', 'appId', 'item']) }),
  write('POST', D, ['device_create'], { fields: Object.freeze(['pid', 'appId', 'item', 'productRef', 'line', 'segment', 'space', 'address', 'name', 'description']) }),
  write('PATCH', `${D}/:dev`, ['device_update'], { fields: Object.freeze(['name', 'description', 'comment', 'address', 'line', 'space']), keys: KEYS.device }),
  write('DELETE', `${D}/:dev`, ['device_delete'], DEL), write('POST', `${D}/:dev/duplicate`, ['device_copy'], has(['line', 'links'], { keys: KEYS.duplicate })),
  write('PUT', `${D}/:dev/state`, ['device_params_update', 'link_update'], has(['values', 'unlink'], { keys: KEYS.state, big: true })),
  free('POST', `${P}${D}/:dev/application/check`, ['application_check'], has(['pid', 'appId', 'global', 'charset'], { series: true })), write('POST', `${D}/:dev/application/jobs`, ['application_update'], has(['ticket', 'variant'], { series: true, confirm: true })),
  busPost('/linescan/jobs', ['line_scan'], ['line', 'details', 'application', 'status', 'project', 'job', 'meta'], SCAN), bus('GET', '/linescan/jobs/:job', ['line_scan'], SCAN), bus('DELETE', '/linescan/jobs/:job', ['line_scan'], SCAN),
  busPost('/linescan/recheck', ['line_scan'], ['address', 'project']),
  busPost('/device/check', ['device_check'], ['address', 'project', 'application', 'from']),
  busPost('/device/blink/jobs', ['device_blink'], ['address', 'project', 'from'], BLINK), bus('GET', '/device/blink/jobs/:job', ['device_blink'], BLINK), bus('DELETE', '/device/blink/jobs/:job', ['device_blink'], BLINK),
  busPost('/device/info/jobs', ['device_info_read'], ['project', 'device', 'address', 'groups', 'groupsOnly', 'from', 'job', 'meta'], INFO), bus('GET', '/device/info/jobs/:job', ['device_info_read'], INFO), bus('DELETE', '/device/info/jobs/:job', ['device_info_read'], INFO),
  busPost('/testruns', ['test_run', 'diagnose_groupmonitor_write', 'diagnose_groupmonitor_read'], ['project', 'steps'], RUN), bus('GET', '/testruns/:run', ['test_run'], RUN), bus('DELETE', '/testruns/:run', ['test_run'], RUN),
  busPost('/progmode/jobs', ['prog_mode_scan'], ['project', 'job', 'meta'], PROGMODE), bus('GET', '/progmode/jobs/:job', ['prog_mode_scan'], PROGMODE), bus('DELETE', '/progmode/jobs/:job', ['prog_mode_scan'], PROGMODE),
];

export const MCP_REST_ROUTES = Object.freeze([...READ_ROUTES.map(([pattern, need]) => route('GET', pattern, need)), ...WRITE_ROUTES]);

export const routeOpen = (r, allowed) => (r.actions ? r.actions.every((n) => allowed.has(n)) : r.anyOf.some((n) => allowed.has(n)));

const FORBIDDEN = 'Forbidden: route not available with an MCP token.';
const LOCKED = 'Forbidden: the project is locked. Ask the user to open it in the editor.';
const UNKNOWN_PROJECT = 'Not found: unknown project.';
const NOT_OPEN = 'Forbidden: the project is not open. Ask the user to open it in the editor.';
const NOT_OPEN_CAN = 'Forbidden: the project is not open. Open it with POST /api/projects/:prj/open (encrypted projects need the password from the user), or ask the user to open it in the editor.';
const NO_LEASE = `Conflict: changing a project needs the editing lock: call editor_edit_begin over MCP and send its lease_id in the header ${LEASE_HEADER}.`;
const OTHER_APPLICATION = 'Conflict: a device can only be changed to another version of its own application program (same manufacturer and application number).';
const confirms = (m) => m.confirm === true;

const KINDS = [[/\/devices\/:dev$/, 'device'], [/\/areas\/:area$/, 'area'], [/\/lines\/:line$/, 'line'], [/\/segments\/:segment$/, 'segment'], [/\/spaces\/:space$/, 'building part'], [/\/functions\/:fn$/, 'function'], [/\/trades\/:trade$/, 'trade'], [/\/todos\/:todo$/, 'task'], [/\/group-addresses\/:id$/, 'group address or group']];
function findById(root, id) {
  const stack = [root];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object') continue;
    if (v.id === id && !Array.isArray(v)) return v;
    stack.push(...Object.values(v).filter((x) => x && typeof x === 'object'));
  }
  return null;
}
function describeAction(m, project, prj, body) {
  const q = (s) => JSON.stringify(String(s ?? '').slice(0, 120));
  const of = ` in project ${q(project?.name ?? prj)}`;
  const thing = (id) => { const x = findById(project, id); return x ? `${x.address !== undefined && x.address !== null ? `${x.address} ` : ''}${q(x.name || x.text)}` : q(id); };
  if (m.series) {
    const losses = body?.variant === 'reset' ? 'starts with the default values and removes all links' : 'takes the values over where possible; links of group objects that no longer exist are removed';
    return `Change the application program of device ${thing(m.params.dev)}${of} as checked by application/check (variant ${q(body?.variant)}: ${losses}).`;
  }
  const kind = KINDS.find(([re]) => re.test(m.pattern))?.[1] ?? 'entry';
  const id = Object.values(m.params).at(-1);
  return `Delete ${kind} ${kind === 'segment' ? `${q(id)} of line ${thing(m.params.line)}` : thing(id)}${of}, with everything that belongs to it.`;
}
const compiled = MCP_REST_ROUTES.map((r) => ({ ...r, parts: r.pattern.split('/').slice(1) }));

export function matchMcpRoute(pathname, method = 'GET') {
  const verb = method === 'HEAD' ? 'GET' : method;
  const segs = String(pathname ?? '').split('/');
  if (segs[0] !== '') return null;
  segs.shift();
  if (segs.length > 1 && segs[segs.length - 1] === '') segs.pop();
  for (const { parts, method: of, ...r } of compiled) {
    if (of !== verb || parts.length !== segs.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < parts.length && ok; i++) {
      if (parts[i].startsWith(':')) {
        if (segs[i] === '') ok = false;
        else params[parts[i].slice(1)] = segs[i];
      } else ok = parts[i].toLowerCase() === segs[i].toLowerCase();
    }
    if (ok) return { ...r, params };
  }
  return null;
}

function tokenOf(headers) {
  const [id, name = ''] = String(headers[MCP_TOKEN_ID_HEADER] ?? '').split(' ');
  if (!id) return null;
  try { return { id, name: decodeURIComponent(name) }; } catch { return { id, name: '' }; }
}

const jsonBody = express.json({ limit: '1mb', type: 'application/json' });
const bigBody = express.json({ limit: '20mb', type: 'application/json' });
const hasBody = (headers) => Number(headers['content-length']) > 0 || headers['transfer-encoding'] !== undefined;

function describeKeys(project, prj, ids) {
  const { group_keys_lost: lost } = keysLost(project.groupAddresses, ids);
  return `This change in project ${JSON.stringify(String(project.name ?? prj).slice(0, 120))} deletes the group key of ${lost.total} group address(es): ${lost.addresses.join(', ')}. Their communication becomes unencrypted. The MCP tool editor_history_undo restores the same keys as long as the project stays open and the change is still in the undo history (not past a later change of the user); after that, securing them again creates new keys and all linked devices need a download.`;
}
const decoded = (params) => Object.fromEntries(Object.entries(params).map(([k, v]) => { try { return [k, decodeURIComponent(v)]; } catch { return [k, v]; } }));
const notAllowed = (names, any = false) => `Forbidden: ${names.map((n) => `"${n}"`).join(any ? ' or ' : ' and ')} is not allowed for the MCP token.`;

export function createMcpRestGuard({ projects, policy, trusted = false, lease = () => null, busJobs = createMcpBusJobs(), services = () => ({}) }) {
  const confirm = createRestConfirm();
  return (req, res, next) => {
    if (req.headers[MCP_HEADER] === undefined) return next();
    if (!trusted) { delete req.headers[MCP_HEADER]; delete req.headers[MCP_TOKEN_ID_HEADER]; return next(); }
    for (const h of WINDOW_HEADERS) delete req.headers[h];
    const refuse = (text, code, status = 403) => res.status(status).set('Cache-Control', 'no-store').json({ error: text, code });
    const m = matchMcpRoute(req.path, req.method);
    if (!m) return refuse(FORBIDDEN, 'mcpForbidden');
    const allowed = new Set([...policy.current().allowed, ...policy.basics()]);
    const isOpen = (prj) => { try { return projects.isOpen(prj); } catch { return false; } };
    if (!routeOpen(m, allowed)) {
      const missing = (m.actions ?? m.anyOf).filter((n) => !allowed.has(n));
      return refuse(m.anyOf && missing.length > 5 ? 'Forbidden: an action that reads this is not allowed for the MCP token.' : notAllowed(missing, Boolean(m.anyOf)), 'mcpForbidden');
    }
    const extraQuery = m.noQuery?.find((k) => req.query?.[k] !== undefined);
    if (extraQuery !== undefined) return refuse(`Forbidden: the parameter ${JSON.stringify(extraQuery)} is not available with an MCP token.`, 'mcpForbidden');
    res.locals.mcpProjectOpen = isOpen;
    res.locals.mcpCreated = (id) => projects.markOpen(id);
    res.locals.mcpProjectRow = (row) => {
      let encrypted = !!row.encrypted;
      let locked;
      try { const state = projects.lockState(row.id); encrypted ||= state.encrypted; locked = state.locked; } catch { locked = true; }
      const open = !locked && isOpen(row.id);
      if (open) return row;
      return { id: row.id, name: row.name, modified: row.modified ?? null, encrypted, ...(locked && { locked: true }), open: false, ...(row.damaged && { damaged: true }) };
    };
    const checkProject = (prj, { opens = false } = {}) => {
      let known;
      try { known = projects.exists(prj); } catch { known = false; }
      if (!known) { refuse(UNKNOWN_PROJECT, 'mcpProjectNotFound', 404); return false; }
      if (opens) return true;
      let locked;
      try { locked = projects.lockState(prj).locked; } catch { locked = true; }
      if (locked) { refuse(LOCKED, 'mcpLocked'); return false; }
      if (!isOpen(prj)) { refuse(allowed.has('editor_project_open') ? NOT_OPEN_CAN : NOT_OPEN, 'mcpNotOpen'); return false; }
      return true;
    };
    let prj;
    if (m.params.prj !== undefined) {
      try { prj = decodeURIComponent(m.params.prj); } catch { return refuse(FORBIDDEN, 'mcpForbidden'); }
      if (!checkProject(prj, { opens: m.opens === true })) return undefined;
    }
    const jobId = m.job ? m.params.job ?? m.params.run : undefined;
    if (jobId !== undefined) {
      const entry = busJobs.get(jobId);
      if (!entry || entry.kind !== m.job || entry.tokenId !== (tokenOf(req.headers)?.id ?? null)) return refuse('Not found: unknown job.', 'notFound', 404);
      if (!checkProject(entry.project)) return undefined;
    }
    const proceed = () => {
      if (!m.lease) return next();
      const id = req.headers[LEASE_HEADER];
      if (typeof id !== 'string' || !id) return refuse(NO_LEASE, 'mcpLeaseRequired', 409);
      const service = lease();
      const token = tokenOf(req.headers);
      const inContext = (fn) => callContext.run({ token }, fn);
      const current = () => {
        if (inContext(() => service.projectOf(id)) !== prj) throw new ToolError('The lease belongs to another project.');
      };
      try { current(); } catch (e) {
        if (e instanceof ToolError) return refuse(`Conflict: ${e.message}`, 'mcpLease', 409);
        throw e;
      }
      const unarchive = m.pattern === P && req.body?.archived === false && Object.keys(req.body).length === 1;
      const lost = () => {
        if (!m.keys) return [];
        try { return m.keys(projects, prj, decoded(m.params), req.body && typeof req.body === 'object' ? req.body : {}); } catch (e) { if (e instanceof StoreError) return []; throw e; }
      };
      let sure = null;
      let seen = null;
      const keys = lost();
      if (confirms(m) || keys.length) {
        seen = projects.stateId(prj);
        sure = confirm({ headers: req.headers, method: req.method, url: req.originalUrl, body: req.body, state: seen, action: () => (confirms(m) ? describeAction(m, projects.readProjectShared(prj), prj, req.body) : describeKeys(projects.readProjectShared(prj), prj, keys)) });
        if (sure.refused) return res.status(sure.refused.status).set('Cache-Control', 'no-store').json(sure.refused.body);
        res.once('finish', () => sure.settle(res.statusCode));
      }
      const outdated = () => (sure ? projects.stateId(prj) !== seen : lost().length > 0);
      const CHANGED = 'Conflict: the project changed since the confirmation. Repeat the request without the header X-OpenKNX-Force.';
      res.locals.mcpWrite = {
        signal: null,
        check() {
          try { current(); } catch (e) {
            if (e instanceof ToolError) throw new StoreError(409, e.message, { code: 'mcpLease' });
            throw e;
          }
          if (outdated()) throw new StoreError(409, CHANGED, { code: 'mcpConfirm' });
        },
        run(go) {
          const failed = (e) => { if (!res.headersSent) refuse(e instanceof ToolError ? `Conflict: ${e.message}` : 'Internal error.', e?.code === 'mcpArchived' ? e.code : 'mcpLease', e instanceof ToolError ? 409 : 500); };
          try {
            inContext(() => service.withLease(id, null, (_prj, { signal }) => new Promise((resolve) => {
              res.locals.mcpWrite.signal = signal;
              if (outdated()) { refuse(CHANGED, 'mcpConfirm', 409); resolve(); return; }
              res.once('finish', resolve);
              res.once('close', resolve);
              go();
            }), { unarchive })).catch(failed);
          } catch (e) { failed(e); }
        },
      };
      return next();
    };
    if (!m.fields && !m.body && !m.series) return proceed();
    if (hasBody(req.headers) && !req.is('application/json')) return refuse('Unsupported Media Type: application/json required.', 'mcpForbidden', 415);
    return (m.big ? bigBody : jsonBody)(req, res, (err) => {
      if (err) return refuse(err.type === 'entity.too.large' ? 'Payload too large.' : 'Invalid JSON body.', 'mcpForbidden', err.status ?? 400);
      const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const extra = m.fields && Object.keys(b).find((k) => !m.fields.includes(k));
      if (typeof extra === 'string') return refuse(`Forbidden: the field ${JSON.stringify(extra)} is not available with an MCP token.`, 'mcpForbidden');
      if (m.denied?.(b)) return refuse('Forbidden: this request holds more than the MCP tool can do.', 'mcpForbidden');
      const more = (m.also?.(b) ?? []).filter((n) => !allowed.has(n));
      if (more.length) return refuse(notAllowed(more), 'mcpForbidden');
      if (m.body === 'project') {
        if (typeof b.project !== 'string' || !b.project) return refuse('Bad request: the body needs "project" (project id).', 'mcpProjectRequired', 400);
        for (const p of [b.project, b.readFor, b.writeFor]) if (p !== undefined && p !== null && !checkProject(String(p))) return undefined;
      }
      if (m.job && req.method === 'POST') {
        const send = res.json.bind(res);
        res.json = (v) => {
          if (res.statusCode < 300 && typeof v?.id === 'string') busJobs.add(v.id, { project: b.project, tokenId: tokenOf(req.headers)?.id ?? null, kind: m.job, ...restJob(m.job, v.id, services) });
          return send(v);
        };
      }
      if (m.series) {
        let same = null;
        try { same = projects.sameSeriesTarget(prj, decodeURIComponent(m.params.dev), m.lease ? { ticket: b.ticket ?? null } : { pid: b.pid, appId: b.appId, global: b.global === true }); } catch (e) { if (!(e instanceof StoreError)) throw e; }
        if (same === false) return refuse(OTHER_APPLICATION, 'mcpOtherApplication', 409);
      }
      return proceed();
    });
  };
}
