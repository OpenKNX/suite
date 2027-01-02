import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage, COM_PAGE_DEFAULT } from '../../../shared/server/mcp/paging.js';
import { compareDeviceAddress } from '../../../shared/core/group-addresses.js';
import { listFunctions, FUNCTION_TYPES, functionType, functionPoint, roleId, roleName, walkTrades } from '../../../shared/core/functions.js';
import { resolveObjectPath, parseObjectPath } from '../../../shared/core/todo-path.js';
import { ToolError, gaEntries, dptOut } from './ids.js';
import { PROJECT_PROP, SEARCH_PROP, NOTE, cut, has, enT, comOut } from './common.js';

const DEVICES_PER_ENTRY = 500;
const ROOM_FUNCTIONS = 50;
const ROOM_SPACES = 200;
const SPACE_PROP = { type: 'string', minLength: 1, maxLength: 400, description: 'Space (building, floor, room, cabinet …): name, path like "House / Ground floor / Kitchen" or id from the result.' };

export const STRUCTURE_DEFS = [
  {
    name: 'editor_building_list',
    label: N_('Listet Gebäudeteile und Räume mit ihren Geräten auf.'),
    title: 'Buildings and rooms',
    description: `The building structure of a project as a flat list in tree order: each space (building, building part, floor, stairway, room, corridor, cabinet) with its path, level and the devices assigned to it (individual address and name). space limits to one space and everything below, depth limits the number of levels. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, space: SPACE_PROP, depth: { type: 'integer', minimum: 1, maximum: 10, description: 'Number of levels, starting at the given space or the top.' }, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_building_get',
    label: N_('Zeigt einen Raum mit Geräten, Verknüpfungen und Funktionen.'),
    title: 'Room with devices and links',
    description: `Everything about ONE space (room, corridor, cabinet, floor, building …) in one call: path, type and description; the devices directly in it (address, name, product) with their visible, linked group objects (number, name, function, datapoint type, flags C/R/W/T/U/I, group addresses with name – the sending one first) and the number of unlinked ones (coms_unlinked) and of linked ones that the parameters hide at the moment (coms_linked_hidden); the functions of the space with their group addresses and roles; the direct subspaces by name and path only (call again for them). Paged over the devices (limit, cursor → next_cursor, devices_total); functions and subspaces come with the first page only. At most ${COM_PAGE_DEFAULT} group objects per device (coms_truncated, then use editor_device_get). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, space: SPACE_PROP, ...PAGING_PROPS }, ['project', 'space']),
  },
  {
    name: 'editor_function_list',
    label: N_('Listet die Funktionen eines Projekts mit ihren Gruppenadressen auf.'),
    title: 'List functions',
    description: `Functions of a project (ETS6 building functions): name, type, space, status and the assigned group addresses with their role. Filter by space (including the spaces below), type (id like "FT-1" or type name) and search text. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, space: SPACE_PROP, type: { type: 'string', minLength: 1, maxLength: 100, description: 'Function type id ("FT-0" to "FT-10") or type name.' }, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_trade_list',
    label: N_('Listet die Gewerke eines Projekts mit den zugeordneten Geräten auf.'),
    title: 'List trades',
    description: `Trades of a project in tree order with their path and the assigned devices (individual address and name). search filters name, number and path. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_todo_list',
    label: N_('Listet die Aufgaben eines Projekts auf.'),
    title: 'List project tasks',
    description: `The tasks (to-do list) of a project: status (open or done), text and the object they refer to (device, group object, space, group address). Filter by status and search text. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, status: { type: 'string', pattern: '^(open|done)$', description: '"open" or "done".' }, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
];

export function flattenSpaces(buildings) {
  const out = [];
  const rec = (list, path, level) => {
    for (const space of list ?? []) {
      const p = [...path, space.name ?? ''];
      out.push({ space, level, path: p });
      rec(space.spaces, p, level + 1);
    }
  };
  rec(buildings?.spaces, [], 1);
  return out;
}
const pathText = (e) => e.path.join(' / ');
export function resolveSpace(entries, text) {
  const s = String(text).trim();
  const byId = entries.find((e) => e.space.id === s);
  if (byId) return byId;
  const low = s.toLowerCase();
  const norm = (x) => x.split('/').map((p) => p.trim().toLowerCase()).join('/');
  let hits = entries.filter((e) => String(e.space.name ?? '').toLowerCase() === low);
  if (!hits.length && s.includes('/')) hits = entries.filter((e) => norm(pathText(e)) === norm(s));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new ToolError(`Space ${JSON.stringify(s)} is ambiguous (${hits.length} spaces); candidates: ${hits.slice(0, 20).map((e) => `${JSON.stringify(pathText(e))} (id ${e.space.id})`).join(', ')}. Use the path or the id.`, { untrusted: true });
  throw new ToolError(`Space ${JSON.stringify(s)} not found. Use editor_building_list to see the spaces.`);
}
function subtree(entries, hit) {
  const start = entries.indexOf(hit);
  let end = start + 1;
  while (end < entries.length && entries[end].level > hit.level) end++;
  return entries.slice(start, end);
}

const deviceRefs = (list) => {
  const sorted = [...list].sort((a, b) => compareDeviceAddress(a.address, b.address));
  return { device_count: sorted.length, devices: sorted.slice(0, DEVICES_PER_ENTRY).map((d) => ({ address: d.address || null, name: d.name ?? '' })), ...(sorted.length > DEVICES_PER_ENTRY && { devices_truncated: true }) };
};

const roleOut = (type, role) => {
  const point = functionPoint(type, role);
  if (point) return enT(point.label);
  const id = roleId(role);
  return id ? roleName(id) : null;
};

const spaceOut = (e) => ({
  path: pathText(e), name: e.space.name ?? '', type: e.space.type, level: e.level, number: e.space.number || undefined, usage: e.space.usage || undefined,
  description: cut(e.space.description) || undefined, line: e.space.line || undefined,
});

const functionOut = (f, spacePath, gaById) => ({
  name: f.name, type: f.type, type_name: functionType(f.type) ? enT(functionType(f.type).label) : null, number: f.number || undefined,
  space: spacePath, status: f.status || undefined, description: cut(f.description) || undefined,
  group_addresses: f.groupAddresses.map((r) => { const g = gaById.get(r.ga); return { address: g?.text ?? null, name: g?.name ?? '', dpt: dptOut(g?.dpt), role: roleOut(f.type, r.role) }; }),
  id: f.id,
});

export function structureTools(ctx) {
  const { projects, projectOf, projectRef, readProject } = ctx;

  const handlers = {
    editor_building_get(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      const spaces = flattenSpaces(p.buildings);
      const hit = resolveSpace(spaces, args.space);
      const gaById = new Map(gaEntries(p.groupAddresses).map((e) => [e.id, e]));
      const here = (p.devices ?? []).filter((d) => d.space === hit.space.id).sort((a, b) => compareDeviceAddress(a.address, b.address));
      const functions = listFunctions(p.buildings).filter((f) => f.space === hit.space.id);
      const children = subtree(spaces, hit).filter((e) => e.level === hit.level + 1);
      const built = new Map();
      const deviceOut = (d) => {
        if (built.has(d.id)) return built.get(d.id);
        const list = projects.deviceComList(row.id, d.id);
        const visible = (list?.coms ?? []).filter((c) => c.visible);
        const linked = visible.filter((c) => c.gas.length);
        const hidden = (list?.coms ?? []).filter((c) => !c.visible && c.gas.length).length;
        const out = {
          address: d.address || null, name: d.name ?? '', manufacturer: d.product?.manufacturer ?? '', product: d.product?.text ?? '', order_number: d.product?.orderNumber ?? '', id: d.id,
          ...(list
            ? { coms: linked.slice(0, COM_PAGE_DEFAULT).map((c) => comOut(c, gaById)), coms_unlinked: visible.length - linked.length, ...(hidden && { coms_linked_hidden: hidden }), ...(linked.length > COM_PAGE_DEFAULT && { coms_truncated: true, coms_linked: linked.length }) }
            : { coms_available: false }),
        };
        built.set(d.id, out);
        return out;
      };
      const first = !Number(args.cursor ?? 0);
      return fitPage(here, args, (pg) => ({
        state: projects.stateId(row.id), project: projectRef(row), space: { ...spaceOut(hit), id: hit.space.id },
        devices: pg.items.map(deviceOut), devices_total: pg.total, next_cursor: pg.next_cursor,
        ...(first && {
          functions: functions.slice(0, ROOM_FUNCTIONS).map((f) => functionOut(f, pathText(hit), gaById)), ...(functions.length > ROOM_FUNCTIONS && { functions_truncated: true }),
          spaces: children.slice(0, ROOM_SPACES).map((e) => ({ name: e.space.name ?? '', path: pathText(e), type: e.space.type, id: e.space.id })), ...(children.length > ROOM_SPACES && { spaces_truncated: true }),
        }),
        functions_total: functions.length, spaces_total: children.length,
      }));
    },

    editor_building_list(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      let entries = flattenSpaces(p.buildings);
      let base = 1;
      if (args.space !== undefined) {
        const hit = resolveSpace(entries, args.space);
        base = hit.level;
        entries = subtree(entries, hit);
      }
      if (args.depth !== undefined) entries = entries.filter((e) => e.level - base < args.depth);
      const bySpace = new Map();
      for (const d of p.devices ?? []) if (d.space) bySpace.set(d.space, [...(bySpace.get(d.space) ?? []), d]);
      return fitPage(entries, args, (pg) => ({
        project: projectRef(row),
        spaces: pg.items.map((e) => ({ ...spaceOut(e), ...deviceRefs(bySpace.get(e.space.id) ?? []), id: e.space.id })),
        total: pg.total, next_cursor: pg.next_cursor,
      }));
    },

    editor_function_list(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      const spaces = flattenSpaces(p.buildings);
      const bySpaceId = new Map(spaces.map((e) => [e.space.id, e]));
      let list = listFunctions(p.buildings);
      if (args.space !== undefined) {
        const ids = new Set(subtree(spaces, resolveSpace(spaces, args.space)).map((e) => e.space.id));
        list = list.filter((f) => ids.has(f.space));
      }
      if (args.type !== undefined) {
        const want = args.type.trim().toLowerCase();
        const types = FUNCTION_TYPES.filter((t) => t.id.toLowerCase() === want || enT(t.label).toLowerCase() === want).map((t) => t.id);
        if (!types.length) throw new ToolError(`Unknown function type ${JSON.stringify(args.type)}; known: ${FUNCTION_TYPES.map((t) => `${t.id} ${enT(t.label)}`).join(', ')}.`);
        list = list.filter((f) => types.includes(f.type));
      }
      const q = args.search?.trim().toLowerCase();
      if (q) list = list.filter((f) => [f.name, f.number, f.description].some((x) => has(x, q)));
      const gaById = new Map(gaEntries(p.groupAddresses).map((e) => [e.id, e]));
      return fitPage(list, args, (pg) => ({
        project: projectRef(row),
        functions: pg.items.map((f) => functionOut(f, pathText(bySpaceId.get(f.space) ?? { path: [] }), gaById)),
        total: pg.total, next_cursor: pg.next_cursor,
      }));
    },

    editor_trade_list(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      const path = new Map();
      let list = [];
      walkTrades(p.trades, (t, parent) => {
        path.set(t, [...(parent ? path.get(parent) : []), t.name ?? '']);
        list.push(t);
      });
      const q = args.search?.trim().toLowerCase();
      if (q) list = list.filter((t) => [t.name, t.number, path.get(t).join(' / ')].some((x) => has(x, q)));
      const byId = new Map((p.devices ?? []).map((d) => [d.id, d]));
      return fitPage(list, args, (pg) => ({
        project: projectRef(row),
        trades: pg.items.map((t) => ({
          name: t.name ?? '', path: path.get(t).join(' / '), number: t.number || undefined, status: t.status || undefined, description: cut(t.description) || undefined,
          ...deviceRefs((t.devices ?? []).map((id) => byId.get(id)).filter(Boolean)), id: t.id,
        })),
        total: pg.total, next_cursor: pg.next_cursor,
      }));
    },

    editor_todo_list(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      const q = args.search?.trim().toLowerCase();
      let list = (p.todos ?? []).map((t) => ({ todo: t, done: t.status === 'Accomplished' }));
      if (args.status !== undefined) list = list.filter((e) => e.done === (args.status === 'done'));
      if (q) list = list.filter((e) => has(cut(e.todo.description), q));
      const objectOf = (path) => {
        if (!path) return null;
        const r = resolveObjectPath(parseObjectPath(path), p);
        if (!r.ok) return { kind: r.kind, found: false };
        const address = r.target.device?.address ?? r.target.text;
        return { kind: r.kind, label: r.label, ...(address && { address }) };
      };
      return fitPage(list, args, (pg) => ({
        project: projectRef(row),
        tasks: pg.items.map((e) => ({ status: e.done ? 'done' : 'open', text: cut(e.todo.description), object: objectOf(e.todo.objectPath) })),
        total: pg.total, next_cursor: pg.next_cursor,
      }));
    },
  };
  return { handlers };
}
