import { N_ } from '../../../shared/core/i18n.js';
import { USAGES, SPACE_TYPES } from '../../../shared/core/buildings.js';
import { devicesInArea, devicesOnLine, devicesOnSegment } from '../../../shared/core/topology.js';
import { listFunctions, FUNCTION_TYPES, functionType, functionRoles, roleId, roleName, walkTrades } from '../../../shared/core/functions.js';
import { compareDeviceAddress } from '../../../shared/core/group-addresses.js';
import { ToolError, gaEntries, resolveGa, resolveDevice, parseArea, parseLine } from './ids.js';
import { cut, enT, NOTE } from './common.js';
import { flattenSpaces, resolveSpace } from './tools-struktur.js';
import { writeTool, listProp, items, strings, mutationKit, FORCE_PROP, FORCE_WHEN } from './tools-aufbau-kit.js';

const L = {
  topology: { key: N_('Topologie geändert'), params: {} },
  space: { key: N_('Gebäude geändert'), params: {} },
  function: { key: N_('Funktion geändert'), params: {} },
  trade: { key: N_('Gewerk geändert'), params: {} },
  todo: { key: N_('Aufgabe geändert'), params: {} },
};
const PREVIEW_DEVICES = 50;

const text = (description, maxLength = 200) => ({ type: 'string', maxLength, description });
const NAME = { type: 'string', minLength: 1, maxLength: 200, description: 'Name.' };
const DESCRIPTION = text('Description ("" removes it).', 10000);
const MEDIUM = { type: 'string', pattern: '^(TP|IP|RF)$', description: 'Medium: TP, IP or RF (only what is allowed below the parent).' };
const TARGET = { type: 'string', minLength: 1, maxLength: 10, description: 'Area ("1") or line ("1.1").' };
const SEGMENT = { type: 'integer', minimum: 1, maximum: 127, description: 'Number of a further segment of the line given as target.' };
const SPACE = { type: 'string', minLength: 1, maxLength: 400, description: 'Space: name, path like "House / Ground floor / Kitchen" or id (editor_building_list).' };
const USAGE = text(`Usage of a room, stairway or corridor, as editor_building_list shows it: ${USAGES.map((u) => u.key).filter(Boolean).join(', ')}; "" removes it.`, 20);
const FUNCTION = { type: 'string', minLength: 1, maxLength: 400, description: 'Function: name, "room / name" or id (editor_function_list).' };
const TRADE = { type: 'string', minLength: 1, maxLength: 400, description: 'Trade: name, path like "Electrical / Lighting" or id (editor_trade_list).' };
const TASK = { type: 'string', minLength: 1, maxLength: 1000, description: 'Task: its text (or a unique part of it) or id.' };
const STATUS = { type: 'string', pattern: '^(open|done)$', description: '"open" or "done".' };
const GA_ROLE = listProp({ address: { type: 'string', minLength: 1, maxLength: 32, description: 'Group address, e.g. "1/2/3", "1/515" or "2563".' }, role: text('Role: id like "DR-1" or name of a data point of the function type.', 255) }, ['address'], 'Group addresses.', 50);

const SPACE_TYPE_KEYS = SPACE_TYPES.map((t) => t.key);

export const AUFBAU_DEFS = [
  writeTool({
    name: 'editor_topology_create',
    label: N_('Legt einen Bereich, eine Linie oder ein Segment an.'),
    title: 'Add area, line or segment',
    description: `Creates an area, a line in an area or a further segment of a line. Without address the next free one is used.`,
    properties: {
      kind: { type: 'string', pattern: '^(area|line|segment)$', description: 'area, line or segment.' }, area: text('Area of a new line, e.g. "1".', 2), line: text('Line of a new segment, e.g. "1.1".', 5),
      address: text('Address of the new area ("2") or line ("1.2" or "2").', 5), name: text('Name.'), description: DESCRIPTION, medium: MEDIUM,
    },
    required: ['kind'],
  }),
  writeTool({
    name: 'editor_topology_update',
    label: N_('Ändert Name, Medium oder Nummer eines Bereichs, einer Linie oder eines Segments.'),
    title: 'Change area, line or segment',
    description: `Changes name, description, medium or RF domain address of an area, line or segment, or renumbers an area or line (new_address). Renumbering changes the individual address of all devices below, which then have to be programmed again. ${FORCE_WHEN} (Only new_address needs this.)`,
    properties: {
      target: TARGET, segment: SEGMENT, name: text('Name ("" = no own name).'), area_name: text('Name of the area (areas only).'), description: DESCRIPTION, medium: MEDIUM,
      domain_address: text('RF domain address, 12 hex digits.', 20), new_address: text('New address: area number ("2") or line ("1.3").', 5), force: FORCE_PROP,
    },
    required: ['target'],
  }),
  writeTool({
    name: 'editor_topology_delete',
    label: N_('Löscht einen leeren Bereich, eine leere Linie oder ein leeres Segment.'),
    title: 'Delete area, line or segment',
    description: 'Deletes an empty area (with its lines), line or segment. Refused while devices are in it. The backbone cannot be deleted.',
    properties: { target: TARGET, segment: SEGMENT },
    required: ['target'],
  }, { destructive: true }),

  writeTool({
    name: 'editor_building_create',
    label: N_('Legt ein Gebäude, eine Etage, einen Raum oder einen anderen Ort an.'),
    title: 'Add space',
    description: `Creates a space: ${SPACE_TYPE_KEYS.join(', ')}. Without parent it is created at the top. ${NOTE}`,
    properties: { type: { type: 'string', pattern: `^(${SPACE_TYPE_KEYS.join('|')})$`, description: SPACE_TYPE_KEYS.join(', ') }, name: NAME, parent: SPACE, number: text('Room number.'), description: DESCRIPTION, usage: USAGE, line: text('Current line "1.1" for new devices.', 5) },
    required: ['type', 'name'],
  }),
  writeTool({
    name: 'editor_building_update',
    label: N_('Ändert die Angaben eines Ortes oder verschiebt ihn.'),
    title: 'Change space',
    description: 'Changes name, number, description, usage or current line of a space, or moves it below another space (parent; "top" moves it to the top). The type cannot be changed.',
    properties: { space: SPACE, name: NAME, number: text('Room number.'), description: DESCRIPTION, usage: USAGE, line: text('Current line "1.1"; "" = inherit.', 5), parent: text('New parent space, or "top".', 400) },
    required: ['space'],
  }),
  writeTool({
    name: 'editor_building_copy',
    label: N_('Kopiert einen Ort mit allem darin, auch die Geräte.'),
    title: 'Copy space',
    description: 'Copies a space with its spaces, functions and devices (the devices are duplicated). links: true also copies the group address links and assignments.',
    properties: { space: SPACE, parent: text('Target space, or "top"; default: next to the original.', 400), links: { type: 'boolean', description: 'Copy group address links too.' } },
    required: ['space'],
  }),
  writeTool({
    name: 'editor_building_delete',
    label: N_('Löscht einen Ort mit allen Orten und Funktionen darunter.'),
    title: 'Delete space',
    description: 'Deletes a space with all spaces and functions below it. Devices stay in the project and lose only their location.',
    properties: { space: SPACE },
    required: ['space'],
  }, { destructive: true }),

  writeTool({
    name: 'editor_function_create',
    label: N_('Legt eine Funktion in einem Ort an.'),
    title: 'Add function',
    description: `Creates a building function (ETS6) in a space. type: ${FUNCTION_TYPES.map((t) => `${t.id} ${enT(t.label)}`).join(', ')}. Existing group addresses can be assigned with their roles.`,
    properties: { space: SPACE, type: text('Function type id ("FT-1") or type name.', 100), name: NAME, number: text('Number.'), description: DESCRIPTION, group_addresses: GA_ROLE },
    required: ['space', 'type', 'name'],
  }),
  writeTool({
    name: 'editor_function_update',
    label: N_('Ändert die Angaben einer Funktion oder verschiebt sie.'),
    title: 'Change function',
    description: 'Changes name, number or description of a function or moves it to another space. The type cannot be changed.',
    properties: { function: FUNCTION, name: NAME, number: text('Number.'), description: DESCRIPTION, space: SPACE },
    required: ['function'],
  }),
  writeTool({
    name: 'editor_function_assign',
    label: N_('Ordnet einer Funktion Gruppenadressen und Kanäle zu oder entfernt sie.'),
    title: 'Assign group addresses and channels to a function',
    description: 'action "add" or "remove" takes either group_addresses (with optional role) or a channel (device and channel); "set_role" changes the role of one group address (no role clears it). All entries of one call succeed or none.',
    properties: {
      function: FUNCTION, action: { type: 'string', pattern: '^(add|remove|set_role)$', description: 'add, remove or set_role.' },
      group_addresses: GA_ROLE, device: text('Device: individual address "1.1.5" or name.'), channel: text('Channel of the device: title, number or id.'),
    },
    required: ['function', 'action'],
  }),
  writeTool({
    name: 'editor_function_delete',
    label: N_('Löscht eine Funktion.'),
    title: 'Delete function',
    description: 'Deletes a function. The group addresses stay.',
    properties: { function: FUNCTION },
    required: ['function'],
  }, { destructive: true }),

  writeTool({
    name: 'editor_trade_create',
    label: N_('Legt ein Gewerk an.'),
    title: 'Create trade',
    description: 'Creates a trade, optionally below a parent trade. Devices are assigned with editor_trade_update.',
    properties: { name: NAME, parent: text('Parent trade (or "top").', 400), number: text('Number.'), description: DESCRIPTION },
    required: ['name'],
  }),
  writeTool({
    name: 'editor_trade_update',
    label: N_('Ändert Gewerke und ordnet ihnen Geräte zu.'),
    title: 'Edit trade',
    description: 'action "update" (name, number, description or parent; "top" moves to the top), "add" or "remove" devices. A device belongs to at most one trade; adding it to another one moves it.',
    properties: {
      action: { type: 'string', pattern: '^(update|add|remove)$', description: 'update, add or remove.' }, trade: TRADE, parent: text('Parent trade (or "top").', 400), name: NAME, number: text('Number.'), description: DESCRIPTION,
      devices: { type: 'array', minItems: 1, maxItems: 500, items: { type: 'string' }, description: 'Devices: individual addresses or names.' },
    },
    required: ['action', 'trade'],
  }),
  writeTool({
    name: 'editor_trade_delete',
    label: N_('Löscht ein Gewerk mit seinen Untergewerken.'),
    title: 'Delete trade',
    description: 'Deletes a trade with its sub-trades. The devices stay in the project.',
    properties: { trade: TRADE },
    required: ['trade'],
  }, { destructive: true }),
  writeTool({
    name: 'editor_todo_create',
    label: N_('Legt eine Aufgabe an.'),
    title: 'Create project task',
    description: 'Adds a task to the to-do list of the project.',
    properties: { text: { type: 'string', minLength: 1, maxLength: 10000, description: 'Text of the task.' }, status: STATUS },
    required: ['text'],
  }),
  writeTool({
    name: 'editor_todo_update',
    label: N_('Ändert eine Aufgabe.'),
    title: 'Edit project task',
    description: 'Changes the text and/or the status (open or done) of a task on the to-do list.',
    properties: { task: TASK, text: { type: 'string', minLength: 1, maxLength: 10000, description: 'New text.' }, status: STATUS },
    required: ['task'],
  }),
  writeTool({
    name: 'editor_todo_delete',
    label: N_('Löscht eine Aufgabe.'),
    title: 'Delete project task',
    description: 'Deletes a task from the to-do list of the project.',
    properties: { task: TASK },
    required: ['task'],
  }, { destructive: true }),
];

const need = (args, key, why) => { if (args[key] === undefined) throw new ToolError(`Invalid arguments: "${key}" is required ${why}.`); return args[key]; };
const changesOf = (map) => {
  const out = Object.fromEntries(Object.entries(map).filter(([, v]) => v !== undefined));
  if (!Object.keys(out).length) throw new ToolError('Nothing to change: give at least one field to change.');
  return out;
};
const candidates = (list, label) => list.slice(0, 20).map(label).join(', ');
const ambiguous = (what, s, list, label) => new ToolError(`${what} ${JSON.stringify(s)} is ambiguous (${list.length}); candidates: ${candidates(list, label)}. Use the path or the id.`, { untrusted: true });

function topologyTarget(p, args) {
  const s = args.target.trim();
  if (s.includes('.')) {
    const line = parseLine(s);
    const area = line && p.topology.areas.find((a) => a.address === line.area);
    const node = line && (line.line === 0 ? area : area?.lines.find((l) => l.address === line.line));
    if (!node) throw new ToolError(`Line ${JSON.stringify(s)} not found in the project.`);
    if (args.segment === undefined) return { kind: line.line === 0 ? 'area' : 'line', area, node, line: `${line.area}.${line.line}`, number: line.area };
    const seg = (node.segments ?? []).find((x) => x.number === args.segment);
    if (!seg) throw new ToolError(`Segment ${args.segment} of line ${s} not found.`);
    return { kind: 'segment', area, node: seg, line: `${line.area}.${line.line}`, number: line.area };
  }
  if (args.segment !== undefined) throw new ToolError('A segment needs the line ("1.1") as target.');
  const n = parseArea(s);
  const area = n === null ? null : p.topology.areas.find((a) => a.address === n);
  if (!area) throw new ToolError(`Area ${JSON.stringify(s)} not found in the project.`);
  return { kind: 'area', area, node: area, line: `${n}.0`, number: n };
}
const nodeOut = (kind, address, node) => ({ kind, address, name: node.name ?? '', medium: node.medium ?? 'TP' });

const spaceEntries = (p) => flattenSpaces(p.buildings);
const spacePath = (p, id) => spaceEntries(p).find((e) => e.space.id === id)?.path.join(' / ') ?? '';
const spaceId = (p, name) => resolveSpace(spaceEntries(p), name).space.id;
const parentId = (p, value) => (value === undefined ? undefined : value.trim().toLowerCase() === 'top' ? null : spaceId(p, value));

function functionOf(p, value) {
  const s = String(value).trim();
  const spaces = new Map(spaceEntries(p).map((e) => [e.space.id, e.path]));
  const list = listFunctions(p.buildings);
  const path = (f) => [...(spaces.get(f.space) ?? []), f.name].join(' / ');
  const byId = list.find((f) => f.id === s);
  if (byId) return byId;
  const norm = (x) => x.split('/').map((y) => y.trim().toLowerCase()).join('/');
  let hits = list.filter((f) => String(f.name).toLowerCase() === s.toLowerCase());
  if (!hits.length && s.includes('/')) hits = list.filter((f) => norm(path(f)).endsWith(norm(s)));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw ambiguous('Function', s, hits, (f) => `${JSON.stringify(path(f))} (id ${f.id})`);
  throw new ToolError(`Function ${JSON.stringify(s)} not found. Use editor_function_list to see the functions.`);
}
function functionTypeOf(value) {
  const want = value.trim().toLowerCase();
  const t = FUNCTION_TYPES.find((x) => x.id.toLowerCase() === want || enT(x.label).toLowerCase() === want);
  if (!t) throw new ToolError(`Unknown function type ${JSON.stringify(value)}; known: ${FUNCTION_TYPES.map((x) => `${x.id} ${enT(x.label)}`).join(', ')}.`);
  return t.id;
}
function roleOf(type, value) {
  if (value === undefined || value === '') return undefined;
  const want = value.trim().toLowerCase();
  const points = functionRoles(type);
  const hit = points.find((pt) => [pt.role, roleName(pt.role), enT(pt.label)].some((x) => String(x ?? '').toLowerCase() === want));
  if (!hit) throw new ToolError(`Unknown role ${JSON.stringify(value)} for this function type; known: ${points.map((pt) => `${pt.role} ${enT(pt.label)}`).join(', ') || 'none'}.`);
  return roleName(hit.role) ?? hit.role;
}
const gaOfText = (p, address) => resolveGa(gaEntries(p.groupAddresses), address);
const functionOut = (p, f) => {
  const gas = new Map(gaEntries(p.groupAddresses).map((e) => [e.id, e]));
  return {
    id: f.id, name: f.name, type: f.type, type_name: functionType(f.type) ? enT(functionType(f.type).label) : null, space: spacePath(p, f.space),
    group_addresses: f.groupAddresses.map((r) => ({ address: gas.get(r.ga)?.text ?? null, role: r.role ?? null })), channels: (f.channels ?? []).length,
  };
};

function tradeList(p) {
  const out = [];
  const path = new Map();
  walkTrades(p.trades, (t, parent) => { path.set(t, [...(parent ? path.get(parent) : []), t.name ?? '']); out.push({ trade: t, path: path.get(t).join(' / ') }); });
  return out;
}
function tradeOf(p, value) {
  const s = String(value).trim();
  const list = tradeList(p);
  const byId = list.find((e) => e.trade.id === s);
  if (byId) return byId;
  const norm = (x) => x.split('/').map((y) => y.trim().toLowerCase()).join('/');
  let hits = list.filter((e) => String(e.trade.name).toLowerCase() === s.toLowerCase());
  if (!hits.length && s.includes('/')) hits = list.filter((e) => norm(e.path) === norm(s));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw ambiguous('Trade', s, hits, (e) => `${JSON.stringify(e.path)} (id ${e.trade.id})`);
  throw new ToolError(`Trade ${JSON.stringify(s)} not found. Use editor_trade_list to see the trades.`);
}
function todoOf(p, value) {
  const s = String(value).trim();
  const list = p.todos ?? [];
  const byId = list.find((t) => t.id === s);
  if (byId) return byId;
  const low = s.toLowerCase();
  let hits = list.filter((t) => cut(t.description).trim().toLowerCase() === low);
  if (!hits.length) hits = list.filter((t) => cut(t.description).toLowerCase().includes(low));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new ToolError(`Task ${JSON.stringify(s)} is ambiguous (${hits.length}); candidates: ${candidates(hits, (t) => `${JSON.stringify(cut(t.description).slice(0, 80))} (id ${t.id})`)}. Use the id.`, { untrusted: true });
  throw new ToolError(`Task ${JSON.stringify(s)} not found. Use editor_todo_list to see the tasks.`);
}
const todoStatus = (s) => (s === undefined ? undefined : s === 'done' ? 'Accomplished' : 'Open');
const todoOut = (t) => ({ text: cut(t.description), status: t.status === 'Accomplished' ? 'done' : 'open', ...(t.id && { id: t.id }) });

export function aufbauTools(ctx, services) {
  const { change, confirmed, projects } = mutationKit(ctx, services);

  const handlers = {
    editor_topology_create(args) {
      return change(args, L.topology, ({ prj, row }) => {
        const fields = { name: args.name, description: args.description, medium: args.medium };
        let added;
        if (args.kind === 'area') {
          const address = args.address === undefined ? undefined : parseArea(args.address);
          if (address === null) throw new ToolError('Invalid area address: use a number from 0 to 15.');
          const a = projects.addArea(prj, { address, ...fields });
          added = nodeOut('area', String(a.address), a);
        } else if (args.kind === 'line') {
          const fromAddress = args.address !== undefined && args.address.includes('.') ? args.address.split('.')[0] : undefined;
          const area = parseArea(args.area ?? fromAddress ?? '');
          if (area === null) throw new ToolError('Invalid arguments: a new line needs "area" (e.g. "1").');
          const l = projects.addLine(prj, area, { address: args.address?.trim(), ...fields });
          added = nodeOut('line', l.line, l);
        } else {
          const line = parseLine(need(args, 'line', 'for a segment'));
          if (!line) throw new ToolError(`Invalid line ${JSON.stringify(args.line)}: use "area.line".`);
          const s = projects.addSegment(prj, `${line.area}.${line.line}`, fields);
          added = { ...nodeOut('segment', s.line, s), segment: s.number };
        }
        return { project: ctx.projectRef(row), added };
      });
    },

    editor_topology_update(args) {
      return change(args, L.topology, ({ prj, row, read }) => {
        const p = read();
        const t = topologyTarget(p, args);
        const fields = { name: args.name, description: args.description, medium: args.medium, domainAddress: args.domain_address, areaName: args.area_name };
        if (args.area_name !== undefined && t.kind !== 'area') throw new ToolError('area_name is only for areas.');
        let address;
        let renumbered = {};
        if (args.new_address !== undefined) {
          if (t.kind === 'segment') throw new ToolError('Segments cannot be renumbered.');
          let devices;
          let from;
          let to;
          if (t.kind === 'area') {
            address = parseArea(args.new_address);
            if (address === null) throw new ToolError('Invalid new_address: use an area number from 0 to 15.');
            if (t.number === 0 || address === 0) throw new ToolError('The address of the backbone (area 0) is fixed.');
            if (address !== t.number && p.topology.areas.some((a) => a.address === address)) throw new ToolError(`Area ${address} already exists.`);
            from = String(t.number);
            to = String(address);
            devices = devicesInArea(p.devices, t.number);
          } else {
            const target = parseLine(args.new_address.includes('.') ? args.new_address : `${t.number}.${args.new_address}`);
            if (!target || target.line === 0) throw new ToolError('Invalid new_address: use "area.line" (line 1 to 15), e.g. "1.3".');
            address = `${target.area}.${target.line}`;
            const area = p.topology.areas.find((a) => a.address === target.area);
            if (!area) throw new ToolError(`Area ${target.area} does not exist.`);
            if (address !== t.line && area.lines.some((l) => l.address === target.line)) throw new ToolError(`Line ${address} already exists.`);
            from = t.line;
            to = address;
            devices = devicesOnLine(p.devices, t.line);
          }
          if (from === to) throw new ToolError('new_address is the current address.');
          const sorted = [...devices].sort((a, b) => compareDeviceAddress(a.address, b.address));
          renumbered = { renumber: { from, to }, devices_affected: devices.length };
          const preview = confirmed(args, 'editor_topology_update', prj, devices.length ? {
            project: ctx.projectRef(row), renumber: { from, to },
            devices_affected: devices.length,
            devices: sorted.slice(0, PREVIEW_DEVICES).map((d) => ({ address: d.address || null, name: d.name ?? '' })),
            consequence: `${devices.length} devices get a new individual address and need to be programmed again.`,
          } : null);
          if (preview) return preview;
        }
        const patch = changesOf({ ...fields, address });
        const out = t.kind === 'area' ? projects.updateArea(prj, t.number, patch)
          : t.kind === 'line' ? projects.updateLine(prj, t.line, patch) : projects.updateSegment(prj, t.line, args.segment, patch);
        const shown = t.kind === 'area' ? String(out.address) : out.line;
        return { project: ctx.projectRef(row), changed: { ...nodeOut(t.kind, shown, out), ...(t.kind === 'segment' && { segment: out.number }) }, ...renumbered };
      });
    },

    editor_topology_delete(args) {
      return change(args, L.topology, ({ prj, row, read }) => {
        const p = read();
        const t = topologyTarget(p, args);
        if (t.kind === 'area') projects.removeArea(prj, t.number);
        else if (t.kind === 'line') projects.removeLine(prj, t.line);
        else {
          const n = devicesOnSegment(p.devices, t.line, args.segment).length;
          if (n) throw new ToolError(`Segment ${args.segment} of line ${t.line} contains ${n} device(s); move or delete them first.`);
          projects.removeSegment(prj, t.line, args.segment);
        }
        return { project: ctx.projectRef(row), removed: { kind: t.kind, address: t.kind === 'area' ? String(t.number) : t.line, ...(t.kind === 'segment' && { segment: args.segment }) } };
      });
    },

    editor_building_create(args) {
      return change(args, L.space, ({ prj, row, read }) => {
        const space = projects.addSpace(prj, {
          parent: parentId(read(), args.parent) ?? null, type: args.type, name: args.name, number: args.number, description: args.description, usage: args.usage, line: args.line,
        });
        return { project: ctx.projectRef(row), added: { path: spacePath(read(), space.id), type: space.type, id: space.id } };
      });
    },

    editor_building_update(args) {
      return change(args, L.space, ({ prj, row, read }) => {
        const p = read();
        const id = spaceId(p, args.space);
        const patch = changesOf({ name: args.name, number: args.number, description: args.description, usage: args.usage, line: args.line, parent: parentId(p, args.parent) });
        projects.updateSpace(prj, id, patch);
        return { project: ctx.projectRef(row), changed: { path: spacePath(read(), id), id } };
      });
    },

    editor_building_copy(args) {
      return change(args, L.space, ({ prj, row, read }) => {
        const p = read();
        const out = projects.copySpace(prj, spaceId(p, args.space), { parent: parentId(p, args.parent), links: args.links === true });
        return { project: ctx.projectRef(row), copied: { path: spacePath(read(), out.space.id), id: out.space.id }, devices_copied: out.devices.length };
      });
    },

    editor_building_delete(args) {
      return change(args, L.space, ({ prj, row, read }) => {
        const p = read();
        const id = spaceId(p, args.space);
        const path = spacePath(p, id);
        const out = projects.removeSpace(prj, id);
        return { project: ctx.projectRef(row), removed: { path, spaces: out.removed.length }, devices_without_location: out.devices.length };
      });
    },

    editor_function_create(args) {
      return change(args, L.function, ({ prj, row, read }) => {
        const p = read();
        const type = functionTypeOf(args.type);
        const list = items(args, 'group_addresses', GA_ROLE).map((e) => ({ ga: gaOfText(p, e.address).id, role: roleOf(type, e.role) }));
        const out = projects.addFunction(prj, spaceId(p, args.space), { type, name: args.name, number: args.number, description: args.description, ...(list.length && { groupAddresses: list }) });
        return { project: ctx.projectRef(row), added: functionOut(read(), out) };
      });
    },

    editor_function_update(args) {
      return change(args, L.function, ({ prj, row, read }) => {
        const p = read();
        const f = functionOf(p, args.function);
        const patch = changesOf({ name: args.name, number: args.number, description: args.description, space: args.space === undefined ? undefined : spaceId(p, args.space) });
        projects.updateFunction(prj, f.id, patch);
        const q = read();
        return { project: ctx.projectRef(row), changed: functionOut(q, functionOf(q, f.id)) };
      });
    },

    editor_function_assign(args) {
      return change(args, L.function, ({ prj, row, read }) => {
        const p = read();
        const f = functionOf(p, args.function);
        if (args.device !== undefined || args.channel !== undefined) {
          if (args.action === 'set_role' || args.group_addresses !== undefined) throw new ToolError('Invalid arguments: a channel (device and channel) takes action "add" or "remove" and no group_addresses.');
          const d = resolveDevice(p.devices ?? [], need(args, 'device', 'for this action'));
          const channel = channelOf(projects, prj, d, need(args, 'channel', 'for this action'), args.action === 'remove' ? f : null);
          if (args.action === 'add') projects.addFunctionChannel(prj, f.id, { device: d.id, channel });
          else projects.removeFunctionChannel(prj, f.id, d.id, channel);
        } else {
          const list = items(args, 'group_addresses', GA_ROLE);
          if (!list.length) throw new ToolError('Invalid arguments: "group_addresses" is required for this action.');
          if (args.action === 'set_role' && list.length !== 1) throw new ToolError('set_role takes exactly one group address.');
          const assigned = new Map(f.groupAddresses.map((r) => [r.ga, r]));
          const used = new Set(f.groupAddresses.map((r) => roleId(r.role)).filter(Boolean));
          const seen = new Set();
          const plan = list.map((e) => {
            const ga = gaOfText(p, e.address);
            if (seen.has(ga.id)) throw new ToolError(`Group address ${ga.text} is listed twice.`);
            seen.add(ga.id);
            if (args.action === 'add' && assigned.has(ga.id)) throw new ToolError(`Group address ${ga.text} is already assigned to the function.`);
            if (args.action !== 'add' && !assigned.has(ga.id)) throw new ToolError(`Group address ${ga.text} is not assigned to the function.`);
            const role = args.action === 'remove' ? undefined : roleOf(f.type, e.role);
            const dr = role === undefined ? null : roleId(role);
            if (dr && used.has(dr) && roleId(assigned.get(ga.id)?.role) !== dr) throw new ToolError(`The role of ${ga.text} is already assigned to another group address of the function.`);
            if (dr) used.add(dr);
            return { ga: ga.id, role };
          });
          for (const e of plan) {
            if (args.action === 'add') projects.addFunctionGroupAddress(prj, f.id, { ga: e.ga, role: e.role });
            else if (args.action === 'remove') projects.removeFunctionGroupAddress(prj, f.id, e.ga);
            else projects.updateFunctionGroupAddress(prj, f.id, e.ga, { role: e.role ?? null });
          }
        }
        const q = read();
        return { project: ctx.projectRef(row), function: functionOut(q, functionOf(q, f.id)) };
      });
    },

    editor_function_delete(args) {
      return change(args, L.function, ({ prj, row, read }) => {
        const p = read();
        const f = functionOf(p, args.function);
        const gone = functionOut(p, f);
        projects.removeFunction(prj, f.id);
        return { project: ctx.projectRef(row), removed: { name: gone.name, space: gone.space } };
      });
    },

    editor_trade_create(args) {
      return change(args, L.trade, ({ prj, row, read }) => {
        const parent = tradeParent(read(), args.parent);
        const t = projects.addTrade(prj, { parent: parent ?? null, name: args.name, number: args.number, description: args.description });
        return tradeAnswer(row, read, t.id);
      });
    },

    editor_trade_update(args) {
      return change(args, L.trade, ({ prj, row, read }) => {
        const p = read();
        const parent = tradeParent(p, args.parent);
        const { trade } = tradeOf(p, args.trade);
        if (args.action === 'update') {
          projects.updateTrade(prj, trade.id, changesOf({ name: args.name, number: args.number, description: args.description, parent }));
          return tradeAnswer(row, read, trade.id);
        }
        const names = strings(args, 'devices');
        if (!names.length) throw new ToolError('Invalid arguments: "devices" is required for this action.');
        const devs = [...new Set(names.map((n) => resolveDevice(p.devices ?? [], n)))];
        if (args.action === 'remove') {
          const missing = devs.find((d) => !trade.devices.includes(d.id));
          if (missing) throw new ToolError(`Device ${missing.address || missing.name} is not in this trade.`, { untrusted: true });
          for (const d of devs) projects.removeDeviceTrade(prj, trade.id, d.id);
        } else for (const d of devs) projects.setDeviceTrade(prj, trade.id, d.id);
        return tradeAnswer(row, read, trade.id, { [args.action === 'add' ? 'added' : 'removed']: devs.length });
      });
    },

    editor_trade_delete(args) {
      return change(args, L.trade, ({ prj, row, read }) => {
        const e = tradeOf(read(), args.trade);
        const out = projects.removeTrade(prj, e.trade.id);
        return { project: ctx.projectRef(row), removed: { path: e.path, trades: out.removed.length }, devices_without_trade: out.devices.length };
      });
    },

    editor_todo_create(args) {
      return change(args, L.todo, ({ prj, row }) => {
        const t = projects.addTodo(prj, { description: args.text, status: todoStatus(args.status) });
        return { project: ctx.projectRef(row), task: todoOut(t) };
      });
    },

    editor_todo_update(args) {
      return change(args, L.todo, ({ prj, row, read }) => {
        const todo = todoOf(read(), args.task);
        const t = projects.updateTodo(prj, todo.id, changesOf({ description: args.text, status: todoStatus(args.status) }));
        return { project: ctx.projectRef(row), task: todoOut(t) };
      });
    },

    editor_todo_delete(args) {
      return change(args, L.todo, ({ prj, row, read }) => {
        const todo = todoOf(read(), args.task);
        const gone = todoOut(todo);
        projects.removeTodo(prj, todo.id);
        return { project: ctx.projectRef(row), removed: { text: gone.text } };
      });
    },
  };
  return { handlers };

  function tradeParent(p, value) {
    return value === undefined ? undefined : value.trim().toLowerCase() === 'top' ? null : tradeOf(p, value).trade.id;
  }
  function tradeAnswer(row, read, id, extra) {
    const e = tradeList(read()).find((x) => x.trade.id === id);
    return { project: ctx.projectRef(row), trade: { path: e.path, id, devices: e.trade.devices.length }, ...extra };
  }
}

function channelOf(projects, prj, d, value, connected) {
  const s = String(value).trim().toLowerCase();
  const list = projects.deviceChannelList(prj, d.id) ?? [];
  const known = connected ? (connected.channels ?? []).filter((c) => c.device === d.id).map((c) => list.find((x) => x.channel === c.channel) ?? c) : list;
  for (const same of [(c) => String(c.channel).toLowerCase() === s, (c) => String(c.title ?? '').toLowerCase() === s, (c) => String(c.number ?? '').toLowerCase() === s]) {
    const hits = known.filter(same);
    if (hits.length === 1) return hits[0].channel;
    if (hits.length > 1) throw ambiguous('Channel', value, hits, (c) => `${JSON.stringify(c.title ?? '')} (id ${c.channel})`);
  }
  throw new ToolError(`Channel ${JSON.stringify(value)} not found${known.length ? `; channels: ${candidates(known, (c) => `${JSON.stringify(c.title ?? '')} (id ${c.channel})`)}` : '; the device has no channels that can be used'}.`, { untrusted: true });
}
