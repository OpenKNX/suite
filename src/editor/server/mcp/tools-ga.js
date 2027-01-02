import crypto from 'node:crypto';
import { N_ } from '../../../shared/core/i18n.js';
import { listFunctions } from '../../../shared/core/functions.js';
import { walkGa, gaNumber, gaStyleOf, gaSubtreeIds } from '../../../shared/core/group-addresses.js';
import { freeFind, moveNode, suggestAddress } from '../../../shared/core/group-free.js';
import { gaText } from '../../../shared/core/knxproj-read.js';
import { dptParts } from '../../../shared/core/dpt.js';
import { mainTypeDiffers } from '../../../shared/core/link-rules.js';
import { detectGaFormat, gaAddressText, parseGaCsv, parseGaXml, selectionToOps } from '../../core/ga-import.js';
import { ToolError, gaEntries, gaNumberOf, resolveDevice, resolveCom, resolveGa, dptOut } from './ids.js';
import { enT, NOTE, tempfilesOf } from './common.js';
import { tokenOf } from './lease.js';
import { FILE_CHARSETS, isFileCharset } from '../../../shared/core/text-file.js';
import { writeTool, listProp, items, strings, mutationKit, keysLost, KEYS_NOTE, FORCE_PROP, FORCE_WHEN } from './tools-aufbau-kit.js';

const L = {
  changed: { key: N_('Gruppenadresse geändert'), params: {} },
  many: { key: N_('Gruppenadressen geändert'), params: {} },
  removed: { key: N_('Gruppenadresse gelöscht'), params: {} },
  links: { key: N_('Verknüpfung geändert'), params: {} },
};
const IMPORT_ROWS = 300;
const LIST_MAX = 500;
const AFFECTED = 50;
const OBJECTS_LISTED = 20;

const text = (description, maxLength = 200) => ({ type: 'string', maxLength, description });
const ADDRESS = { type: 'string', minLength: 1, maxLength: 200, description: 'Group address or group, only in the notation of the project ("1/2" is a middle group in a three-level project): "1/2/3" (three-level), "1/2" (two-level, or a middle group), "1" (main group); free style: "1234" or a range "100-200" or its name.' };
const TARGET = { type: 'string', minLength: 1, maxLength: 200, description: 'Target group: "1" or "1/2" (main groups have no target).' };
const DPT = text('Datapoint type, e.g. "1.001", "5.*" or "DPST-1-1"; "" removes it.', 30);
const SECURITY = { type: 'string', pattern: '^(auto|on|off)$', description: 'Data security: auto, on or off.' };

const NEW_GROUPS = listProp({ address: { type: 'string', maxLength: 11, description: 'Main group "1" or middle group "1/2"; free style: an address range "100-199".' }, name: { type: 'string', minLength: 1, maxLength: 200, description: 'Name.' } }, ['address', 'name'], 'Missing main and middle groups to create.', LIST_MAX);
const NEW_GAS = listProp({
  address: text('Full address in the notation of the project: "1/2/3", "1/515" or "2563". Without it the next free one of "group" is used.', 20), group: text('Group the next free address is taken from: "1/2" (three-level), "1" (two-level), a range "100-199" or its name (free).', 200),
  name: { type: 'string', minLength: 1, maxLength: 200, description: 'Name.' }, dpt: DPT, description: text('Description.', 10000), central: { type: 'boolean', description: 'Central function.' }, security: SECURITY,
}, ['name'], 'Group addresses to create.', LIST_MAX);
const LINK_OPS = listProp({
  action: { type: 'string', pattern: '^(add|remove|move)$', description: 'add, remove or move.' }, device: { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address "1.1.5" or name.' },
  com: { type: 'string', minLength: 1, maxLength: 200, description: 'Group object number or name.' }, address: text('Group address (add, remove; move: the current one): "1/2/3", "1/515" or "2563". remove without it removes all links of the object.', 20),
  to: text('move: the new group address (any notation).', 20), sending: { type: 'boolean', description: 'add: make it the sending group address.' },
}, ['action', 'device', 'com'], 'Operations, run in this order.', LIST_MAX);
const CSV = {
  separator: { type: 'string', pattern: '^[;,\\t]$', description: 'CSV separator (detected if missing).' }, csv_header: { type: 'boolean', description: 'CSV has a header line.' },
  charset: text('Character set of the file, if it matters.', 30),
};

export const GA_EDIT_DEFS = [
  writeTool({
    name: 'editor_ga_create',
    label: N_('Legt Gruppenadressen und fehlende Gruppen an.'),
    title: 'Add group addresses',
    description: `Creates group addresses, and missing groups, in one step: all or nothing. Addresses are written in the notation of the project; in the free style "groups" are address ranges ("100-199", nested ones inside the outer one). ${NOTE}`,
    properties: { groups: NEW_GROUPS, addresses: NEW_GAS },
  }),
  writeTool({
    name: 'editor_ga_update',
    label: N_('Ändert Angaben oder Adresse einer Gruppenadresse oder Gruppe.'),
    title: 'Change group address or group',
    description: `Changes name, description, datapoint type, central flag, security or the address of a group address or group (new_address within the same parent; use editor_ga_move for another group). A new address or security makes linked devices need a download. ${FORCE_WHEN} (Only new_address and security need this.) mixed_dpt: confirm a datapoint type with another main type than the linked objects.`,
    properties: { address: ADDRESS, new_address: text('New full address in the same group, e.g. "1/2/7".', 20), name: text('Name.'), description: text('Description ("" removes it).', 10000), dpt: DPT, central: { type: 'boolean', description: 'Central function.' }, security: SECURITY, force: FORCE_PROP },
    required: ['address'],
  }),
  writeTool({
    name: 'editor_ga_move',
    label: N_('Verschiebt eine Gruppenadresse oder Mittelgruppe in eine andere Gruppe.'),
    title: 'Move group address or middle group',
    description: `Moves a group address into another middle group (two-level: main group), or a middle group into another main group; free style: a group address or range into another range (the number stays if it fits there). Links stay; when the address changes linked devices need a download. ${FORCE_WHEN}`,
    properties: { address: ADDRESS, to: TARGET, force: FORCE_PROP },
    required: ['address', 'to'],
  }),
  writeTool({
    name: 'editor_ga_copy',
    label: N_('Kopiert eine Gruppenadresse oder Gruppe ohne Verknüpfungen.'),
    title: 'Copy group address or group',
    description: 'Copies a group address or group (with its content, without links). Default target: the same group. Default address: the lowest free one. Not available in the free address style.',
    properties: { address: ADDRESS, to: TARGET, new_address: text('Full address of the copy.', 20) },
    required: ['address'],
  }),
  writeTool({
    name: 'editor_ga_delete',
    label: N_('Löscht Gruppenadressen oder Gruppen samt ihren Verknüpfungen.'),
    title: 'Delete group addresses',
    description: `Deletes group addresses or groups with everything below them; their links are removed from all devices, which then need a download. All entries are checked first. ${FORCE_WHEN}`,
    properties: { addresses: { type: 'array', minItems: 1, maxItems: LIST_MAX, items: { type: 'string' }, description: 'Addresses or groups.' }, force: FORCE_PROP },
    required: ['addresses'],
  }, { destructive: true }),
  writeTool({
    name: 'editor_ga_import',
    label: N_('Importiert Gruppenadressen aus einer XML- oder CSV-Datei.'),
    title: 'Import group addresses',
    description: `Imports group addresses from an ETS XML export or a CSV file (never deletes and never empties a field). Upload the file with tempfile_upload first and give its tempfile_id. If the answer asks for confirmation, it lists every row with its id; ignore takes row ids to leave out. ${FORCE_WHEN} ${NOTE}`,
    properties: {
      tempfile_id: { type: 'string', minLength: 1, maxLength: 40, description: 'tempfile_id of the uploaded file; its name decides the format if format is missing.' }, format: { type: 'string', pattern: '^(xml|csv)$', description: 'xml or csv.' },
      ...CSV, ignore: { type: 'array', minItems: 1, maxItems: 5000, items: { type: 'string' }, description: 'Row ids of the preview that are not imported.' }, force: FORCE_PROP,
    },
    required: ['tempfile_id'],
  }),
  writeTool({
    name: 'editor_link_update',
    label: N_('Legt Verknüpfungen von Kommunikationsobjekten an, entfernt und verschiebt sie.'),
    title: 'Add, remove and move group object links',
    description: `Adds, removes and moves group object links (up to ${LIST_MAX} operations, all or nothing). The first group address of an object is the sending one. If an object is missing, editor_device_com_explain tells which parameter shows it. adopt_dpt: a group address takes over the datapoint type of an object of another size; ${FORCE_WHEN} That is the case when a group address loses its group key (group_keys_lost) or the datapoint types have different main types (mixed_dpt lists them). The answer lists the changed objects; for more than ${OBJECTS_LISTED} only their number. ${NOTE}`,
    properties: { operations: LINK_OPS, adopt_dpt: { type: 'boolean', description: 'Take over the datapoint type of the object.' }, force: FORCE_PROP },
    required: ['operations'],
  }),
];

function dptIn(value) {
  if (value === undefined || value === '') return value;
  const m = /^\s*(\d{1,3})(?:\.(\d{1,3}|\*))?\s*$/.exec(value);
  if (!m) { if (dptParts(value)) return value.trim(); throw new ToolError(`Invalid datapoint type ${JSON.stringify(value)}: use e.g. "1.001", "5.*" or "DPST-1-1".`); }
  return !m[2] || m[2] === '*' ? `DPT-${Number(m[1])}` : `DPST-${Number(m[1])}-${Number(m[2])}`;
}

function nodesOf(tree) {
  const style = gaStyleOf(tree);
  const out = [];
  const byNode = new Map();
  walkGa(tree, (node, level, main, middle, chain) => {
    let t;
    let number;
    if (level === 'ga') { number = style === 'Free' ? Number(node.address) : gaNumber(main, middle, node); t = gaText(number, style); }
    else if (level === 'main') t = String(node.address);
    else if (level === 'middle') t = `${main.address}/${node.address}`;
    else t = `${node.start}-${node.end}`;
    const up = level === 'ga' ? middle ?? main ?? chain?.at(-1) : level === 'middle' ? main : chain?.at(-1);
    const entry = { node, level, text: t, name: node.name ?? '', number, parent: up && up !== node ? byNode.get(up) ?? null : null };
    byNode.set(node, entry);
    out.push(entry);
  });
  return out;
}
const NOTATION = { ThreeLevel: 'three-level: address "1/2/3", middle group "1/2", main group "1"', TwoLevel: 'two-level: address "1/515", main group "1"', Free: 'free: address "2563", range "100-199" or its name' };
function resolveNode(tree, value) {
  const s = String(value).trim();
  const list = nodesOf(tree);
  const n = gaNumberOf(s);
  const style = gaStyleOf(tree);
  const isAddress = n !== null && (style === 'Free' ? /^\d+$/.test(s) : s.split('/').length === (style === 'TwoLevel' ? 2 : 3));
  let hits = isAddress ? list.filter((e) => e.level === 'ga' && e.number === n) : list.filter((e) => e.level !== 'ga' && e.text === s);
  if (!hits.length && style === 'Free') hits = list.filter((e) => e.level !== 'ga' && e.name.toLowerCase() === s.toLowerCase());
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new ToolError(`${JSON.stringify(s)} is ambiguous; candidates: ${hits.slice(0, 20).map((e) => `${e.text} ${JSON.stringify(e.name)}`).join(', ')}.`, { untrusted: true });
  throw new ToolError(`Group address or group ${JSON.stringify(s)} not found in the project. Here write it in the notation of the project (${NOTATION[style] ?? NOTATION.ThreeLevel}); use editor_ga_list to find group addresses.`);
}
const nodeOut = (e) => ({ address: e.text, name: e.name, level: e.level });

function ownPart(entry, value, style) {
  const s = String(value).trim();
  const prefix = entry.level === 'ga' && style !== 'Free' ? entry.parent.text : entry.level === 'middle' ? entry.parent.text : null;
  const parts = s.split('/');
  const last = parts.at(-1);
  const head = parts.slice(0, -1).join('/');
  if (!/^\d{1,5}$/.test(last) || head !== (prefix ?? '')) throw new ToolError(`Invalid new_address ${JSON.stringify(s)}: it must be in the same group as ${entry.text}; use editor_ga_move for another group.`);
  return Number(last);
}

function linkedDevices(p, ids) {
  return (p.devices ?? []).filter((d) => Object.values(d.links ?? {}).some((l) => l.some((g) => ids.has(g))));
}
const withNote = (lost) => (lost.group_keys_lost ? { ...lost, notes: [KEYS_NOTE] } : {});
const affected = (devices) => ({
  devices_affected: devices.length,
  devices: devices.slice(0, AFFECTED).map((d) => ({ address: d.address || null, name: d.name ?? '' })),
});

function nextInGroup(tree, style, group, taken) {
  const m = /^\s*(\d{1,2})(?:\/(\d))?\s*$/.exec(group);
  const two = style === 'TwoLevel';
  if (!m || (two ? m[2] !== undefined : m[2] === undefined) || Number(m[1]) > 31 || Number(m[2] ?? 0) > 7) throw new ToolError(`Invalid group ${JSON.stringify(group)}: use ${two ? '"1" (main group)' : '"1/2" (middle group)'}.`);
  const base = two ? Number(m[1]) << 11 : (Number(m[1]) << 11) | (Number(m[2]) << 8);
  const size = two ? 2048 : 256;
  for (let n = base === 0 ? 1 : base; n < base + size; n++) if (!taken.has(n)) return n;
  throw new ToolError(`Group ${group} has no free address.`);
}

function nextInRange(tree, group, taken) {
  const hit = resolveNode(tree, group);
  if (hit.level !== 'range') throw new ToolError(`${JSON.stringify(group)} is not an address range.`);
  const range = freeFind(tree, hit.node.id).node;
  for (let n = suggestAddress(tree, range); n !== null && n <= range.end; n++) if (!taken.has(n)) return n;
  throw new ToolError(`Range ${group} has no free address.`);
}

function addOps(p, args, { rangesDone = false } = {}) {
  const tree = p.groupAddresses;
  const style = gaStyleOf(tree);
  const groups = rangesDone ? [] : items(args, 'groups', NEW_GROUPS);
  const gas = items(args, 'addresses', NEW_GAS);
  if (!rangesDone && !groups.length && !gas.length) throw new ToolError('Give "addresses" and/or "groups".');
  const taken = new Set(gaEntries(tree).map((e) => e.number));
  const ops = groups.map((g) => {
    const m = /^\s*(\d{1,2})(?:\/(\d))?\s*$/.exec(g.address);
    if (!m || (style === 'TwoLevel' && m[2] !== undefined)) throw new ToolError(`Invalid group ${JSON.stringify(g.address)}: use "1"${style === 'TwoLevel' ? '' : ' or "1/2"'}.`);
    return { op: 'addGroup', main: Number(m[1]), ...(m[2] !== undefined && { middle: Number(m[2]) }), name: g.name };
  }).sort((a, b) => (a.middle === undefined ? 0 : 1) - (b.middle === undefined ? 0 : 1));
  const numbers = gas.map((g) => {
    if (g.address === undefined) return null;
    const n = gaNumberOf(g.address);
    if (n === null || gaAddressText(n, style) !== g.address.trim()) throw new ToolError(`Invalid group address ${JSON.stringify(g.address)}: use the notation of the project.`);
    if (taken.has(n)) throw new ToolError(`Group address ${g.address} is already used.`);
    taken.add(n);
    return n;
  });
  gas.forEach((g, i) => {
    let n = numbers[i];
    if (n === null) {
      if (g.group === undefined) throw new ToolError(`addresses[${i}]: give "address" or "group".`);
      n = style === 'Free' ? nextInRange(tree, g.group, taken) : nextInGroup(tree, style, g.group, taken);
      taken.add(n);
    }
    ops.push({
      op: 'addGa', address: n, name: g.name, ...(g.description && { description: g.description }), ...(g.dpt && { dpt: dptIn(g.dpt) }),
      ...(g.central !== undefined && { central: g.central }), ...(g.security !== undefined && { security: g.security }),
    });
  });
  return { ops, style };
}

const HINTS = {
  divergentSize: 'Set adopt_dpt to true if the group address should take over the datapoint type of the object.',
  groupMissing: 'Add the missing group in "groups".',
};
function withPosition(what, fn) {
  try { return fn(); } catch (e) {
    if (typeof e?.translate !== 'function') throw e;
    const at = e.extra?.index;
    const hint = HINTS[e.extra?.code];
    throw new ToolError(`${at === undefined ? '' : `${what} ${at + 1}: `}${e.translate(enT)}${hint ? ` ${hint}` : ''} Nothing was changed.`, { untrusted: true, failed: e.status >= 500 });
  }
}

const MIXED_TEXT = 'The datapoint type has another main type than linked group objects (same size). mixed_dpt lists what is affected. Go on only if the different datapoint types are intended.';
const mixedOut = (list) => ({ mixed_dpt: list.slice(0, AFFECTED), mixed_dpt_total: list.length });
const objectOut = (d, c) => ({ device: d.address || d.name, number: c.number, name: c.name, dpt: dptOut(c.dpt) });
function linkedComs(p, gaId, comsFor) {
  return (p.devices ?? []).flatMap((d) => Object.entries(d.links ?? {}).filter(([, l]) => l.includes(gaId))
    .flatMap(([key]) => { const c = comsFor(d)?.find((x) => x.com === key); return c ? [{ d, c, key }] : []; }));
}

export function gaEditTools(ctx, services) {
  const { tempfiles = null } = services ?? {};
  const { change, confirmed, projects } = mutationKit(ctx, services);
  const comsReader = (prj, cache = new Map()) => (d) => {
    if (!cache.has(d.id)) cache.set(d.id, projects.deviceComList(prj, d.id));
    return cache.get(d.id)?.coms ?? null;
  };
  const batchId = () => `mcp-${crypto.randomBytes(20).toString('hex')}`;

  function createRanges(prj, read, list, made) {
    const ranges = list.map((g, i) => {
      const m = /^\s*(\d{1,5})\s*-\s*(\d{1,5})\s*$/.exec(g.address);
      if (!m) throw new ToolError(`groups[${i}]: give the address range as "100-199" (free address style).`);
      return { i, start: Number(m[1]), end: Number(m[2]), name: g.name };
    }).sort((a, b) => (b.end - b.start) - (a.end - a.start));
    for (const r of ranges) {
      const parent = nodesOf(read().groupAddresses).filter((e) => e.level === 'range' && e.node.start <= r.start && e.node.end >= r.end)
        .sort((a, b) => (a.node.end - a.node.start) - (b.node.end - b.node.start))[0];
      made.push(withPosition('Group', () => projects.addGroupAddress(prj, { parent: parent?.node.id ?? null, kind: 'range', name: r.name, start: r.start, end: r.end })).id);
    }
  }

  function moveFree(args, { prj, row, read, p, entry, target }) {
    if (target.level !== 'range') throw new ToolError('In the free address style the target is an address range.');
    if ((entry.parent?.node ?? null) === target.node) throw new ToolError('It is already in that group.');
    const trial = structuredClone(p.groupAddresses);
    let renumbered = false;
    try {
      const found = freeFind(trial, entry.node.id);
      const before = found.node.address;
      const moved = moveNode(trial, found, freeFind(trial, target.node.id).node);
      renumbered = entry.level === 'ga' ? moved.address !== before : Boolean(moved.shift);
    } catch { }
    const devices = linkedDevices(p, new Set(gaSubtreeIds(entry.node)));
    const preview = confirmed(args, 'editor_ga_move', prj, renumbered && devices.length ? {
      project: ctx.projectRef(row), target: nodeOut(entry), to: nodeOut(target), ...affected(devices), consequence: `The address changes; ${devices.length} devices need to be programmed again.`,
    } : null);
    if (preview) return preview;
    projects.updateGroupAddress(prj, entry.node.id, { parent: target.node.id });
    const now = nodesOf(read().groupAddresses).find((e) => e.node.id === entry.node.id);
    return { project: ctx.projectRef(row), moved: { from: entry.text, ...nodeOut(now) }, devices_affected: renumbered ? devices.length : 0 };
  }

  const handlers = {
    editor_ga_create(args) {
      return change(args, L.many, ({ prj, row, read }) => {
        const free = gaStyleOf(read().groupAddresses) === 'Free';
        const ranges = free ? items(args, 'groups', NEW_GROUPS) : [];
        const made = [];
        let ops;
        let style;
        let out = { groups: 0, added: 0 };
        try {
          if (ranges.length) createRanges(prj, read, ranges, made);
          ({ ops, style } = addOps(read(), args, { rangesDone: ranges.length > 0 }));
          if (ops.length) out = withPosition('Entry', () => projects.importGroupAddresses(prj, { ops }));
        } catch (e) {
          for (const id of made.reverse()) projects.removeGroupAddress(prj, id);
          throw e;
        }
        return {
          project: ctx.projectRef(row), added_groups: out.groups + made.length, added: out.added,
          addresses: ops.filter((o) => o.op === 'addGa').map((o) => ({ address: gaAddressText(o.address, style), name: o.name })),
        };
      });
    },

    editor_ga_update(args) {
      return change(args, L.changed, ({ prj, row, read }) => {
        const p = read();
        const style = gaStyleOf(p.groupAddresses);
        const entry = resolveNode(p.groupAddresses, args.address);
        const patch = Object.fromEntries(Object.entries({ name: args.name, description: args.description, dpt: dptIn(args.dpt), central: args.central, security: args.security }).filter(([, v]) => v !== undefined));
        if (args.new_address !== undefined) {
          if (entry.level === 'range') throw new ToolError('Ranges of the free style have no address.');
          patch.address = ownPart(entry, args.new_address, style);
          const text = style === 'Free' ? String(patch.address) : args.new_address.trim();
          if (patch.address === entry.node.address) throw new ToolError('new_address is the current address.');
          if (nodesOf(p.groupAddresses).some((e) => e.node !== entry.node && e.level === entry.level && e.text === text)) throw new ToolError(`Address ${text} is already used.`);
        }
        if (!Object.keys(patch).length) throw new ToolError('Nothing to change: give at least one field to change.');
        const secured = patch.security !== undefined && patch.security !== (entry.node.security ?? 'auto');
        const devices = linkedDevices(p, new Set(gaSubtreeIds(entry.node)));
        const mixed = patch.dpt !== undefined && entry.level === 'ga' && ctx.guarded(() => projects.dptMainConflict(prj, entry.node.id, patch.dpt));
        const lost = secured ? keysLost(p.groupAddresses, ctx.guarded(() => projects.groupKeyLosses(prj, { security: { ga: entry.node.id, value: patch.security } }))) : {};
        const download = (patch.address !== undefined || secured) && devices.length > 0;
        const preview = confirmed(args, 'editor_ga_update', prj, download || lost.group_keys_lost || mixed ? {
          project: ctx.projectRef(row), target: nodeOut(entry),
          changes: { ...(patch.address !== undefined && { address: { from: entry.text, to: args.new_address.trim() } }), ...(secured && { security: { from: entry.node.security ?? 'auto', to: patch.security } }) },
          ...affected(devices), ...(download && { consequence: `${devices.length} devices need to be programmed again (group address table).` }), ...withNote(lost),
          ...(mixed && { warning: MIXED_TEXT, ...mixedOut(linkedComs(p, entry.node.id, comsReader(prj)).filter(({ c }) => mainTypeDiffers(patch.dpt, c.dpt))
            .map(({ d, c }) => ({ group_address: entry.text, name: entry.name, dpt: dptOut(patch.dpt), object: objectOut(d, c) }))) }),
        } : null);
        if (preview) return preview;
        projects.updateGroupAddress(prj, entry.node.id, { ...patch, ...(mixed && { mixedDpt: true }) });
        const q = read();
        const now = nodesOf(q.groupAddresses).find((e) => e.node.id === entry.node.id);
        return { project: ctx.projectRef(row), changed: { ...nodeOut(now), dpt: dptOut(now.node.dpt) }, ...((patch.address !== undefined || secured) && { ...affected(devices), ...lost }) };
      });
    },

    editor_ga_move(args) {
      return change(args, L.changed, ({ prj, row, read }) => {
        const p = read();
        const tree = p.groupAddresses;
        const style = gaStyleOf(tree);
        const entry = resolveNode(tree, args.address);
        const target = resolveNode(tree, args.to);
        if (style === 'Free') return moveFree(args, { prj, row, read, p, entry, target });
        const want = entry.level === 'ga' ? (style === 'TwoLevel' ? 'main' : 'middle') : entry.level === 'middle' ? 'main' : null;
        if (!want || target.level !== want) throw new ToolError(want ? `The target of a ${entry.level === 'ga' ? 'group address' : 'middle group'} is a ${want} group.` : 'Main groups cannot be moved.');
        if (entry.parent.node === target.node) throw new ToolError('It is already in that group.');
        const devices = linkedDevices(p, new Set(gaSubtreeIds(entry.node)));
        const lost = keysLost(tree, ctx.guarded(() => projects.groupKeyLosses(prj, { move: { ga: entry.node.id, parent: target.node.id } })));
        const preview = confirmed(args, 'editor_ga_move', prj, devices.length || lost.group_keys_lost ? {
          project: ctx.projectRef(row), target: nodeOut(entry), to: nodeOut(target),
          ...affected(devices), consequence: `The address changes (it keeps its last number if free, else the lowest free one); ${devices.length} devices need to be programmed again.`,
          ...withNote(lost),
        } : null);
        if (preview) return preview;
        projects.moveGroupAddress(prj, entry.node.id, { parent: target.node.id });
        const now = nodesOf(read().groupAddresses).find((e) => e.node.id === entry.node.id);
        return { project: ctx.projectRef(row), moved: { from: entry.text, ...nodeOut(now) }, devices_affected: devices.length, ...lost };
      });
    },

    editor_ga_copy(args) {
      return change(args, L.changed, ({ prj, row, read }) => {
        const p = read();
        const tree = p.groupAddresses;
        const style = gaStyleOf(tree);
        if (style === 'Free') throw new ToolError('Copying is not available in the free group address style.');
        const entry = resolveNode(tree, args.address);
        const target = args.to === undefined ? entry.parent : resolveNode(tree, args.to);
        if (entry.level === 'main' && target) throw new ToolError('A main group has no target.');
        let address;
        if (args.new_address !== undefined) {
          const fake = { level: entry.level, parent: target, text: entry.text, node: entry.node };
          address = ownPart(fake, args.new_address, style);
        }
        const copy = projects.copyGroupAddress(prj, entry.node.id, { parent: target?.node.id, address });
        const now = nodesOf(read().groupAddresses).find((e) => e.node.id === copy.id);
        return { project: ctx.projectRef(row), copy: nodeOut(now) };
      });
    },

    editor_ga_delete(args) {
      return change(args, L.removed, ({ prj, row, read }) => {
        const p = read();
        const entries = strings(args, 'addresses', LIST_MAX).map((a) => resolveNode(p.groupAddresses, a));
        const below = new Set(entries.flatMap((e) => gaSubtreeIds(e.node).filter((id) => id !== e.node.id)));
        const top = [...new Map(entries.filter((e) => !below.has(e.node.id)).map((e) => [e.node.id, e])).values()];
        const ids = new Set(top.flatMap((e) => gaSubtreeIds(e.node)));
        const devices = linkedDevices(p, ids);
        const roots = top.map((e) => e.node.id);
        const linked = devices.reduce((n, d) => n + Object.values(d.links).reduce((m, l) => m + l.filter((g) => ids.has(g)).length, 0), 0);
        const count = gaEntries(p.groupAddresses).filter((e) => ids.has(e.id)).length;
        const functions = listFunctions(p.buildings).reduce((n, f) => n + (f.groupAddresses ?? []).filter((r) => ids.has(r.ga)).length, 0);
        const interfaces = ctx.guarded(() => projects.groupAddressReferences(prj, roots)).busInterfaces.length;
        const lost = keysLost(p.groupAddresses, ctx.guarded(() => projects.groupKeyLosses(prj, { removeGas: roots })));
        const info = { group_addresses: count, links: linked, function_assignments: functions, bus_interface_references: interfaces, ...affected(devices) };
        const warn = linked || functions || interfaces || lost.group_keys_lost || count > top.filter((e) => e.level === 'ga').length;
        const { devices_affected: _n, devices: _d, ...counts } = info;
        const preview = confirmed(args, 'editor_ga_delete', prj, warn ? {
          project: ctx.projectRef(row), targets: top.map(nodeOut),
          ...(devices.length ? { ...info, consequence: `${devices.length} devices need to be programmed again (group address table).` } : { ...counts, consequence: `${count} group addresses are deleted.` }),
          ...withNote(lost),
        } : null);
        if (preview) return preview;
        let links = 0;
        const batch = batchId();
        for (const e of top) links += projects.removeGroupAddress(prj, e.node.id, { batch }).links;
        return { project: ctx.projectRef(row), removed: top.map(nodeOut), links_removed: links, ...info, ...lost };
      });
    },

    editor_ga_import(args) {
      const file = tempfilesOf(tempfiles).get(tokenOf()?.id ?? null, args.tempfile_id);
      if (file.redacted) throw new ToolError('This temporary file is a redacted copy and cannot be imported.');
      if (args.charset !== undefined && !isFileCharset(args.charset)) throw new ToolError(`Invalid arguments: charset must be one of ${FILE_CHARSETS.join(', ')}.`);
      return change(args, { key: N_('Gruppenadressen aus {datei} importiert'), params: { datei: file.name } }, ({ prj, row, read }) => {
        const ignore = strings(args, 'ignore', 5000);
        const format = args.format ?? detectGaFormat(file.data, file.name);
        const parsed = format === 'xml' ? parseGaXml(file.data, { charset: args.charset })
          : parseGaCsv(file.data, { separator: args.separator, header: args.csv_header, charset: args.charset });
        const plan = projects.planGroupAddressImport(prj, parsed);
        const msg = (h) => enT(h.message, h.params ?? undefined);
        const known = new Set(plan.rows.map((r) => r.id));
        const unknown = ignore.find((id) => !known.has(id));
        if (unknown !== undefined) throw new ToolError(`Unknown row id ${JSON.stringify(unknown)} in ignore.`);
        const lostWith = (ops) => keysLost(read().groupAddresses, projects.groupKeyLosses(prj, { importOps: ops }));
        const lostAll = () => { try { return withNote(lostWith(selectionToOps(plan, {}))); } catch (e) { return { notes: [`Lost group keys cannot be determined: ${typeof e?.translate === 'function' ? e.translate(enT) : 'internal error'}`] }; } };
        const lostFull = lostAll();
        const warn = (plan.counts.changed ?? 0) + (plan.counts.groupName ?? 0) > 0 || plan.warnings.length > 0 || lostFull.group_keys_lost !== undefined || lostFull.notes !== undefined;
        const preview = confirmed(args, 'editor_ga_import', prj, warn ? {
          project: ctx.projectRef(row), format: plan.format, counts: plan.counts, changes: plan.changes,
          hints: plan.hints.map(msg), warnings: plan.warnings.slice(0, 20).map((w) => `line ${w.line}: ${msg(w)}`),
          rows: plan.rows.slice(0, IMPORT_ROWS).map((r) => ({
            id: r.id, kind: r.kind, ...(r.text !== undefined && { address: r.text }), ...(r.name !== undefined && { name: r.name }), ...(r.from !== undefined && { from: r.from, to: r.to }),
            ...(r.diffs?.length && { diffs: r.diffs }), ...(r.message && { reason: msg(r) }),
          })),
          ...(plan.rows.length > IMPORT_ROWS && { rows_truncated: plan.rows.length - IMPORT_ROWS }),
          ...lostFull,
        } : null, ['ignore'], file.sha256);
        if (preview) return preview;
        const ops = selectionToOps(plan, Object.fromEntries(ignore.map((id) => [id, false])));
        if (!ops.length) throw new ToolError('Nothing to import: all rows are unchanged or ignored.');
        const lost = withPosition('Change', () => lostWith(ops));
        const out = withPosition('Change', () => projects.importGroupAddresses(prj, { ops, fileName: file.name }));
        return { project: ctx.projectRef(row), imported: { groups: out.groups, renamed_groups: out.renamed, added: out.added, updated: out.updated }, counts: plan.counts, ...(plan.hints.length && { hints: plan.hints.map(msg) }), ...lost };
      });
    },

    editor_link_update(args) {
      return change(args, L.links, ({ prj, row, read }) => {
        const p = read();
        const list = items(args, 'operations', LINK_OPS);
        const gas = gaEntries(p.groupAddresses);
        const gaOfText = (a) => resolveGa(gas, a);
        const comsOf = new Map();
        const comKey = (d, value) => {
          if (!comsOf.has(d.id)) comsOf.set(d.id, projects.deviceComList(prj, d.id));
          const coms = comsOf.get(d.id);
          if (!coms) throw new ToolError(`The group objects of device ${d.address || d.name} cannot be computed (product data missing or no application).`, { untrusted: true });
          return resolveCom(coms.coms.filter((c) => c.visible || c.gas.length), value);
        };
        const need = (o, key, i) => { if (o[key] === undefined) throw new ToolError(`operations[${i}]: "${key}" is required for ${o.action}.`); return o[key]; };
        const ops = list.map((o, i) => {
          const d = resolveDevice(p.devices ?? [], o.device);
          const com = comKey(d, o.com);
          const base = { op: { add: 'link', remove: 'unlink', move: 'move' }[o.action], device: d.id, com: com.com };
          if (o.action === 'add') return { ...base, ga: gaOfText(need(o, 'address', i)).id, send: o.sending === true };
          if (o.action === 'move') return { ...base, from: gaOfText(need(o, 'address', i)).id, to: gaOfText(need(o, 'to', i)).id };
          return { ...base, ...(o.address !== undefined && { ga: gaOfText(o.address).id }) };
        });
        const body = { ops, adoptDpt: args.adopt_dpt };
        let mixed = false;
        const dry = withPosition('Operation', () => {
          try { return projects.batchLinks(prj, body, { dryRun: true }); } catch (e) {
            if (e?.extra?.code !== 'divergentMainType') throw e;
            mixed = true;
            body.mixedDpt = true;
            return projects.batchLinks(prj, body, { dryRun: true });
          }
        });
        const lost = withNote(keysLost(p.groupAddresses, dry.keyedDrop));
        const details = () => {
          const comsFor = comsReader(prj, comsOf);
          const adopted = Object.assign({}, ...dry.results.map((r) => r.dpts ?? {}));
          const found = new Map(gas.map((e) => [e.id, e]));
          return dry.results.flatMap((r, i) => (r.mixed ?? []).map((id) => {
            const o = ops[i];
            const d = p.devices.find((x) => x.id === o.device);
            const c = comsFor(d).find((x) => x.com === o.com);
            const node = nodesOf(p.groupAddresses).find((e) => e.node.id === id);
            const linked = linkedComs(p, id, comsFor).filter((x) => !(x.d.id === d.id && x.key === o.com)).map((x) => dptOut(x.c.dpt)).filter(Boolean);
            return { group_address: found.get(id)?.text ?? null, name: node?.name ?? '', dpt: dptOut(adopted[id] ?? node?.node.dpt), object: objectOut(d, c), linked_dpts: [...new Set(linked)] };
          }));
        };
        const preview = confirmed(args, 'editor_link_update', prj, mixed || lost.group_keys_lost ? { project: ctx.projectRef(row), operations: ops.length, ...(mixed && { warning: MIXED_TEXT, ...mixedOut(details()) }), ...lost } : null);
        if (preview) return preview;
        const out = withPosition('Operation', () => projects.batchLinks(prj, body));
        const textOf = new Map(gas.map((e) => [e.id, e.text]));
        const changed = new Map();
        out.results.forEach((r, i) => {
          const o = ops[i];
          const d = p.devices.find((x) => x.id === o.device);
          const com = comsOf.get(d.id).coms.find((c) => c.com === o.com);
          changed.set(`${o.device}/${o.com}`, {
            device: d.address || d.name, com: com.number, name: com.name, group_addresses: (r.links[o.com] ?? []).map((id) => textOf.get(id) ?? null),
          });
        });
        const dpts = out.results.flatMap((r) => Object.entries(r.dpts ?? {})).map(([id, dpt]) => ({ address: textOf.get(id) ?? null, dpt: dptOut(dpt) }));
        const many = changed.size > OBJECTS_LISTED;
        return {
          project: ctx.projectRef(row), operations: ops.length,
          ...(many ? { objects_total: changed.size, ...(dpts.length && { datapoint_types_changed_total: dpts.length }) } : { objects: [...changed.values()], ...(dpts.length && { datapoint_types_changed: dpts }) }),
          ...lost,
        };
      });
    },
  };
  return { handlers };
}
