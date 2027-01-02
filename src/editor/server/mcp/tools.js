import { N_ } from '../../../shared/core/i18n.js';
import { isSettingCharset } from '../../../shared/core/charset.js';
import { McpError, INVALID_PARAMS } from '../../../shared/server/mcp/protocol.js';
import { schema, checkArgs } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, pagingProps, fitPage, COM_PAGE_DEFAULT, COM_PAGE_MAX } from '../../../shared/server/mcp/paging.js';
import { gaStyleOf, associationIndex, compareDeviceAddress } from '../../../shared/core/group-addresses.js';
import { LOADED_FLAGS, needsDownload } from '../../../shared/core/project-info.js';
import { ToolError, parseArea, parseLine, paParts, gaEntries, gaRange, resolveGa, resolveDevice, resolveCom, dptOut, areaLines, findTopologyLine } from './ids.js';
import { createToolContext, PROJECT_PROP, SEARCH_PROP, NOTE, cut, has, comOut, flagsOut } from './common.js';
import { STRUCTURE_DEFS, structureTools, flattenSpaces } from './tools-struktur.js';
import { CATALOG_DEFS, catalogTools } from './tools-katalog.js';
import { STATE_DEFS, stateTools } from './tools-zustand.js';
import { TEST_DEFS, testTools } from './tools-tests.js';
import { PARAMETER_DEFS, parameterTools } from './tools-parameter.js';
import { APPLICATION_PARAMETER_DEFS, applicationParameterTools } from './tools-applikation-parameter.js';
import { SEARCH_DEFS, searchTools } from './tools-suche.js';
import { EXPORT_DEFS, exportTools } from './tools-export.js';
import { BUS_DEFS, busTools } from './tools-bus.js';
import { EDIT_DEFS, editTools } from './tools-edit.js';
import { AUFBAU_DEFS, aufbauTools } from './tools-aufbau.js';
import { GA_EDIT_DEFS, gaEditTools } from './tools-ga.js';
import { GERAETE_DEFS, geraeteTools } from './tools-geraete.js';
import { APPLICATION_DEFS, APPLICATION_READ_DEFS, applicationTools } from './tools-applikation.js';
import { OVERVIEW_DEFS, overviewTools } from './tools-ueberblick.js';
import { PROJEKT_DEFS, projektTools } from './tools-projekt.js';
import { PROGRAMMIEREN_DEFS, programmierenTools } from './tools-programmieren.js';
import { ONLINE_BUTTON_DEFS, onlineButtonTools } from './tools-online-schaltflaeche.js';
import { TESTLAUF_DEFS, testlaufTools } from './tools-testlauf.js';
import { JOB_DEFS, jobTools, createJobs } from './jobs.js';
import { HISTORY_DEFS, HISTORY_READ_DEFS, historyTools } from './tools-verlauf.js';
import { ATTACHMENT_DEFS, ATTACHMENT_READ_DEFS, attachmentTools } from './tools-projektdateien.js';
import { EXPLAIN_DEFS, explainTools } from './tools-erklaeren.js';
import { PRUEF_DEFS, pruefTools } from './tools-pruefen.js';
import { EDITOR_ACTIONS } from './actions.js';

export const SOURCE = 'knx-project';
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ADDRESS_MAX = 32;

const CORE_DEFS = [
  {
    name: 'editor_project_list',
    label: N_('Listet die Projekte mit ihren wichtigsten Angaben auf.'),
    title: 'List projects',
    description: `Lists the projects of the OpenKNX Editor with name, id, last change, number of devices and group addresses. Only open projects can be used: the ones the user has open in the editor and the ones opened, created or copied over MCP. The others (open: false, encrypted ones also locked: true) and damaged ones are listed with available: false. Use the name or id as "project" in the other editor_* tools. Paged (limit, cursor → next_cursor). ${NOTE}`,
    inputSchema: schema({ search: { ...SEARCH_PROP, description: 'Case-insensitive filter on the project name.' }, ...PAGING_PROPS }),
  },
  {
    name: 'editor_project_get',
    label: N_('Zeigt Stammdaten und Kennzahlen eines Projekts.'),
    title: 'Project overview',
    description: `Master data and key figures of one project: description, status, group address style (three-level "1/2/3", two-level "1/2" or free "1234"), number of areas, lines, devices, group addresses and links. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP }, ['project']),
  },
  {
    name: 'editor_device_list',
    label: N_('Listet die Geräte eines Projekts mit Adresse, Produkt und Programmierstatus auf.'),
    title: 'List devices',
    description: `Lists the devices of a project, sorted by individual address: address ("1.1.5"), name, manufacturer, product, order number, line and programming status (loaded parts, download_required). Filter by line ("1.1"), area ("1") or a search text (name, address, product, order number, manufacturer). Paged (limit, cursor → next_cursor, total). Use editor_device_get for the group objects of one device. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, line: { type: 'string', pattern: '^\\s*\\d{1,2}\\.\\d{1,2}\\s*$', description: 'Only devices of this line, e.g. "1.1".' }, area: { type: 'string', pattern: '^\\s*\\d{1,2}\\s*$', description: 'Only devices of this area, e.g. "1".' }, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_device_get',
    label: N_('Zeigt ein Gerät mit seinen Eigenschaften und Kommunikationsobjekten.'),
    title: 'Device with group objects',
    description: `One device of a project, given by its individual address ("1.1.5") or its exact name: properties, application and its group objects (number, name, function, channel, datapoint type, flags C/R/W/T/U/I, linked group addresses – the sending one first). Group objects are paged (limit, cursor → next_cursor, coms_total); com selects a single group object by number or name, channel limits the list to one channel (its title), linked_only lists only linked ones. changed_only lists only group objects with own settings, in the form editor_device_com_update takes them (com, description, dpt, priority, flags). Without the product data of the device the group objects cannot be computed (coms_available: false). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, device: { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address like "1.1.5" or the exact device name.' }, com: { type: 'string', minLength: 1, maxLength: 200, description: 'Only this group object: its number (e.g. "12") or its name.' }, channel: { type: 'string', minLength: 1, maxLength: 200, description: 'Only group objects of this channel (channel title as in the result).' }, linked_only: { type: 'boolean', description: 'Only group objects linked to at least one group address.' }, changed_only: { type: 'boolean', description: 'Only group objects with own settings, compact.' }, ...pagingProps(COM_PAGE_DEFAULT, COM_PAGE_MAX) }, ['project', 'device']),
  },
  {
    name: 'editor_ga_list',
    label: N_('Listet die Gruppenadressen eines Projekts auf.'),
    title: 'List group addresses',
    description: `Lists the group addresses of a project as a flat list: address in the notation of the project ("1/2/3", "1/2" or "1234"), name, datapoint type, group path (names of main and middle group) and the number of linked group objects. Filter by range – a main group ("1") or middle group ("1/2") – and by a search text (name, address, description). Paged (limit, cursor → next_cursor, total). Use editor_ga_get for the links of one group address. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, range: { type: 'string', pattern: '^\\s*\\d{1,2}(/\\d{1,4})?\\s*$', description: 'Main group ("1") or middle group ("1/2"); not available for the free style.' }, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_ga_get',
    label: N_('Zeigt eine Gruppenadresse mit allen verknüpften Kommunikationsobjekten.'),
    title: 'Group address with links',
    description: `One group address of a project with all linked group objects: device (individual address and name), group object number, name and function, flags and whether the group object sends on this group address (sending: true). The address may be written as "1/2/3", "1/515" or "2563"; the answer uses the notation of the project. Links are paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, address: { type: 'string', minLength: 1, maxLength: ADDRESS_MAX, description: 'Group address: "1/2/3", "1/515" or "2563".' }, ...PAGING_PROPS }, ['project', 'address']),
  },
  {
    name: 'editor_topology_list',
    label: N_('Zeigt Bereiche und Linien eines Projekts mit der Zahl ihrer Geräte.'),
    title: 'Topology',
    description: `Areas and lines of a project with their number of devices. With area ("1") only that area; with line ("1.1") that line and its devices (individual address and name, paged with limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, area: { type: 'string', pattern: '^\\s*\\d{1,2}\\s*$', description: 'Only this area, e.g. "1".' }, line: { type: 'string', pattern: '^\\s*\\d{1,2}\\.\\d{1,2}\\s*$', description: 'Only this line with its devices, e.g. "1.1".' }, ...PAGING_PROPS }, ['project']),
  },
];

export const TOOL_DEFS = EDITOR_ACTIONS.describe([...CORE_DEFS, ...STRUCTURE_DEFS, ...CATALOG_DEFS, ...STATE_DEFS, ...HISTORY_READ_DEFS, ...ATTACHMENT_READ_DEFS, ...TEST_DEFS, ...APPLICATION_PARAMETER_DEFS, ...PARAMETER_DEFS, ...SEARCH_DEFS, ...EXPORT_DEFS, ...APPLICATION_READ_DEFS, ...OVERVIEW_DEFS, ...PRUEF_DEFS, ...EXPLAIN_DEFS]
  .map((t) => (t.annotations?.readOnlyHint === false ? t : { ...t, annotations: { ...READ_ONLY, openWorldHint: t.annotations?.openWorldHint === true } }))
  .concat(ATTACHMENT_DEFS, BUS_DEFS, TESTLAUF_DEFS, JOB_DEFS, PROGRAMMIEREN_DEFS, ONLINE_BUTTON_DEFS, EDIT_DEFS, AUFBAU_DEFS, GA_EDIT_DEFS, GERAETE_DEFS, APPLICATION_DEFS, PROJEKT_DEFS, HISTORY_DEFS));

const lineOf = (address) => { const p = paParts(address); return p ? `${p[0]}.${p[1]}` : null; };
const loadedOut = (d) => ({
  ...Object.fromEntries(LOADED_FLAGS.map((f) => [f.key === 'groups' ? 'group_addresses' : f.key, d.loaded?.[f.key] === true])),
  download_required: needsDownload(d),
});

export function createEditorTools({ projects: store, canOpen = () => false, services = {}, settingCharset = () => undefined }) {
  const ctx = { ...createToolContext({ projects: store, canOpen }), jobs: createJobs({ busJobs: services.busJobs }), settingCharset: () => { const cs = settingCharset(); return isSettingCharset(cs) ? cs : undefined; } };
  const { projects, listedProjects, projectOf, projectRef, guarded } = ctx;

  const handlers = {
    editor_project_list(args) {
      const q = args.search?.trim().toLowerCase();
      const rows = listedProjects().filter((r) => !q || has(r.name, q)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      return fitPage(rows, args, (pg) => ({
        projects: pg.items.map((r) => {
          let encrypted = r.encrypted === true;
          let locked;
          try { const state = projects.lockState(r.id); encrypted ||= state.encrypted; locked = state.locked; } catch { locked = true; }
          const open = !locked && projects.isOpen(r.id);
          const available = open && !r.damaged && !r.upgrading;
          let edited = false;
          try { edited = Boolean(projects.editHolder?.(r.id)); } catch { edited = false; }
          return {
            name: r.name, id: r.id, modified: r.modified ?? null, encrypted, ...(locked && { locked: true }), ...(!open && { open: false }), available,
            ...(available && { devices: r.devices ?? null, group_addresses: r.counts?.groupAddresses ?? null }),
            ...(r.damaged && { damaged: true }), being_edited: edited,
          };
        }),
        total: pg.total, next_cursor: pg.next_cursor,
      }), { source: SOURCE });
    },

    editor_project_get(args) {
      const row = projectOf(args.project);
      const p = projects.readProjectShared(row.id);
      const areas = p.topology?.areas ?? [];
      const gas = gaEntries(p.groupAddresses);
      const devices = p.devices ?? [];
      const count = deviceCounts(devices);
      return {
        state: projects.stateId(row.id),
        project: {
          ...projectRef(row), description: cut(p.description), status: p.status ?? '', tags: [...new Set((p.tags ?? []).map((t) => t.text))], modified: p.modified ?? null, project_start: p.projectStart ?? null,
          ga_style: gaStyleOf(p.groupAddresses), ets_project_id: p.etsProjectId ?? null,
        },
        counts: {
          areas: areas.length, lines: areas.reduce((n, a) => n + areaLines(a, (k) => count.has(k)).length, 0), devices: devices.length,
          devices_without_address: devices.filter((d) => !paParts(d.address)).length, devices_download_required: devices.filter((d) => needsDownload(d)).length,
          group_addresses: gas.length, links: devices.reduce((n, d) => n + Object.values(d.links ?? {}).reduce((m, l) => m + (Array.isArray(l) ? l.length : 0), 0), 0),
        },
      };
    },

    editor_device_list(args) {
      const row = projectOf(args.project);
      const line = args.line !== undefined ? parseLine(args.line) : null;
      const area = args.area !== undefined ? parseArea(args.area) : null;
      if (args.line !== undefined && !line) throw new ToolError(`Invalid line ${JSON.stringify(args.line)}: use "area.line", e.g. "1.1".`);
      if (args.area !== undefined && area === null) throw new ToolError(`Invalid area ${JSON.stringify(args.area)}: use a number from 0 to 15.`);
      const q = args.search?.trim().toLowerCase();
      const list = projects.listDevices(row.id).filter((d) => {
        const pa = paParts(d.address);
        if (line && !(pa && pa[0] === line.area && pa[1] === line.line)) return false;
        if (area !== null && !(pa && pa[0] === area)) return false;
        if (q && ![d.name, d.address, d.product?.text, d.product?.orderNumber, d.product?.manufacturer].some((x) => has(x, q))) return false;
        return true;
      }).sort((a, b) => compareDeviceAddress(a.address, b.address));
      return fitPage(list, args, (pg) => ({
        project: projectRef(row),
        devices: pg.items.map((d) => ({
          address: d.address || null, name: d.name ?? '', manufacturer: d.product?.manufacturer ?? '', product: d.product?.text ?? '', order_number: d.product?.orderNumber ?? '',
          line: lineOf(d.address), loaded: loadedOut(d), id: d.id,
        })),
        total: pg.total, next_cursor: pg.next_cursor,
      }), { source: SOURCE });
    },

    editor_device_get(args) {
      const row = projectOf(args.project);
      const p = projects.readProjectShared(row.id);
      const d = resolveDevice(p.devices ?? [], args.device);
      const gaById = new Map(gaEntries(p.groupAddresses).map((e) => [e.id, e]));
      const device = {
        address: d.address || null, name: d.name ?? '', description: cut(d.description), manufacturer: d.product?.manufacturer ?? '', product: d.product?.text ?? '', order_number: d.product?.orderNumber ?? '',
        application_id: d.appId ?? null, line: lineOf(d.address), space: (d.space && flattenSpaces(p.buildings).find((e) => e.space.id === d.space)?.path.join(' / ')) || null, loaded: loadedOut(d), id: d.id,
      };
      const list = projects.deviceComList(row.id, d.id);
      if (!list) {
        return { state: projects.stateId(row.id), project: projectRef(row), device, coms_available: false, coms_note: d.appId ? 'The group objects cannot be computed: the product data of the device is missing or not readable.' : 'The device has no application program, so it has no group objects.', coms: [], coms_total: 0, next_cursor: null };
      }
      let coms = list.coms.filter((c) => c.visible || c.gas.length);
      if (args.com !== undefined) coms = [resolveCom(coms, args.com)];
      if (args.channel !== undefined) {
        const want = args.channel.trim().toLowerCase();
        const channels = [...new Set(coms.map((c) => c.channel).filter(Boolean))];
        coms = coms.filter((c) => String(c.channel ?? '').trim().toLowerCase() === want);
        if (!coms.length) throw new ToolError(`No group object in a channel ${JSON.stringify(args.channel)}${channels.length ? `; channels: ${channels.slice(0, 50).map((x) => JSON.stringify(x)).join(', ')}` : '; the device has no channels'}.`, { untrusted: true });
      }
      if (args.linked_only) coms = coms.filter((c) => c.gas.length);
      if (args.changed_only) {
        const own = coms.filter((c) => c.visible && c.own).map((c) => ({
          com: String(c.number), ...(c.own.description !== undefined && { description: c.own.description }), ...(c.own.dpt !== undefined && { dpt: dptOut(c.own.dpt) }),
          ...(c.own.priority !== undefined && { priority: c.own.priority.toLowerCase() }), ...(c.own.flags && { flags: c.own.flags }),
        }));
        return fitPage(own, args, (pg) => ({ state: projects.stateId(row.id), project: projectRef(row), device, coms_available: true, coms: pg.items, coms_total: pg.total, next_cursor: pg.next_cursor }), { def: COM_PAGE_DEFAULT, max: COM_PAGE_MAX, source: SOURCE });
      }
      return fitPage(coms, args, (pg) => ({
        state: projects.stateId(row.id), project: projectRef(row), device, coms_available: true,
        coms: pg.items.map((c) => comOut(c, gaById)),
        coms_total: pg.total, next_cursor: pg.next_cursor,
      }), { def: COM_PAGE_DEFAULT, max: COM_PAGE_MAX, source: SOURCE });
    },

    editor_ga_list(args) {
      const row = projectOf(args.project);
      const p = projects.readProjectShared(row.id);
      const style = gaStyleOf(p.groupAddresses);
      let list = gaEntries(p.groupAddresses);
      if (args.range !== undefined) {
        const inRange = gaRange(p.groupAddresses, args.range);
        list = list.filter((e) => inRange(e.number));
      }
      const q = args.search?.trim().toLowerCase();
      if (q) list = list.filter((e) => [e.name, e.text, e.description].some((x) => has(x, q)));
      const index = associationIndex(p);
      return fitPage(list, args, (pg) => ({
        project: projectRef(row), style,
        group_addresses: pg.items.map((e) => ({ address: e.text, name: e.name, dpt: dptOut(e.dpt), group: e.path.filter(Boolean).join(' / '), links: index.get(e.id)?.length ?? 0 })),
        total: pg.total, next_cursor: pg.next_cursor,
      }), { source: SOURCE });
    },

    editor_ga_get(args) {
      const row = projectOf(args.project);
      const p = projects.readProjectShared(row.id);
      const ga = resolveGa(gaEntries(p.groupAddresses), args.address);
      const byId = new Map((p.devices ?? []).map((d) => [d.id, d]));
      const rows = projects.groupAddressAssociations(row.id, ga.id);
      return fitPage(rows, args, (pg) => ({
        state: projects.stateId(row.id), project: projectRef(row),
        group_address: { address: ga.text, name: ga.name, dpt: dptOut(ga.dpt), description: cut(ga.description), group: ga.path.filter(Boolean).join(' / '), ...(ga.central && { central: true }) },
        associations: pg.items.map((r) => {
          const d = byId.get(r.device);
          const dev = { address: d?.address || null, name: d?.name ?? '' };
          if (r.busInterface !== undefined) return { device: dev, bus_interface: r.busInterface, sending: false };
          return {
            device: dev, com: { number: r.number ?? null, name: r.text ?? '', function: r.fn ?? '' }, sending: r.send === true, dpt: dptOut(r.dpt), size: r.size ?? '',
            flags: flagsOut(r.flags), ...(r.visible === false && { hidden: true }),
          };
        }),
        total: pg.total, next_cursor: pg.next_cursor,
      }), { source: SOURCE });
    },

    editor_topology_list(args) {
      const row = projectOf(args.project);
      const p = projects.readProjectShared(row.id);
      const line = args.line !== undefined ? parseLine(args.line) : null;
      const area = args.area !== undefined ? parseArea(args.area) : null;
      if (args.line !== undefined && !line) throw new ToolError(`Invalid line ${JSON.stringify(args.line)}: use "area.line", e.g. "1.1".`);
      if (args.area !== undefined && area === null) throw new ToolError(`Invalid area ${JSON.stringify(args.area)}: use a number from 0 to 15.`);
      const devices = p.devices ?? [];
      const count = deviceCounts(devices);
      const lineOut = (a, address, l) => ({ address: `${a.address}.${address}`, name: l.name ?? '', medium: l.medium ?? '', devices: count.get(`${a.address}.${address}`) ?? 0 });
      const areaOut = (a) => ({ address: String(a.address), name: a.name ?? '', medium: a.medium ?? '', devices: count.get(String(a.address)) ?? 0, lines: areaLines(a, (k) => count.has(k)).map((x) => lineOut(a, x.address, x.node)) });
      const areas = p.topology?.areas ?? [];
      if (line) {
        const hit = findTopologyLine(areas, line);
        if (!hit) throw new ToolError(`Line ${JSON.stringify(args.line)} not found in the project.`);
        const list = devices.filter((d) => { const pa = paParts(d.address); return pa && pa[0] === line.area && pa[1] === line.line; }).sort((x, y) => compareDeviceAddress(x.address, y.address));
        return fitPage(list, args, (pg) => ({ project: projectRef(row), line: lineOut(hit.area, line.line, hit.node), devices: pg.items.map((d) => ({ address: d.address, name: d.name ?? '' })), total: pg.total, next_cursor: pg.next_cursor }), { source: SOURCE });
      }
      if (area !== null) {
        const a = areas.find((x) => x.address === area);
        if (!a) throw new ToolError(`Area ${JSON.stringify(args.area)} not found in the project.`);
        return { project: projectRef(row), areas: [areaOut(a)] };
      }
      return { project: projectRef(row), areas: areas.map(areaOut), devices_without_address: devices.filter((d) => !paParts(d.address)).length };
    },
  };

  const groups = [structureTools(ctx), catalogTools(ctx, services), stateTools(ctx, services), testTools(ctx, services), applicationParameterTools(ctx, services), parameterTools(ctx), searchTools(ctx, services), exportTools(ctx, services), busTools(ctx, services), testlaufTools(ctx, services), jobTools(ctx), programmierenTools(ctx, services), onlineButtonTools(ctx, services), editTools(ctx, services), aufbauTools(ctx, services), gaEditTools(ctx, services), geraeteTools(ctx, services), applicationTools(ctx, services), projektTools(ctx, services), overviewTools(ctx, services), historyTools(ctx, services), pruefTools(ctx), attachmentTools(ctx, services), explainTools(ctx, services)];
  Object.assign(handlers, ...groups.map((g) => g.handlers));
  const sources = Object.assign({}, ...groups.map((g) => g.sources));

  const byName = new Map(TOOL_DEFS.map((t) => [t.name, t]));
  function run(name, args = {}) {
    const def = byName.get(name);
    if (!def) throw new McpError(INVALID_PARAMS, `Unknown tool: ${name}`);
    const source = sources[name] ?? SOURCE;
    const marked = (e) => { if (e instanceof ToolError && e.untrusted) e.source = source; return e; };
    const result = (data) => ({ data, untrusted: true, source });
    try {
      checkArgs(def, args);
      const out = guarded(() => handlers[name](args));
      return typeof out?.then === 'function' ? out.then(result, (e) => { throw marked(e); }) : result(out);
    } catch (e) { throw marked(e); }
  }
  return { list: TOOL_DEFS, run, revoke: (tokenId) => ctx.jobs.revoke(tokenId), lockProject: (prj) => ctx.jobs.lockProject(prj), live: () => ({ lease: services.lease?.any?.() === true, job: ctx.jobs.anyRunning() }) };
}

function deviceCounts(devices) {
  const count = new Map();
  for (const d of devices) { const pa = paParts(d.address); if (!pa) continue; for (const k of [`${pa[0]}`, `${pa[0]}.${pa[1]}`]) count.set(k, (count.get(k) ?? 0) + 1); }
  return count;
}
