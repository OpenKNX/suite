import crypto from 'node:crypto';
import { comRef } from '../../../shared/core/com-settings.js';
import { secureCommissioningLocked } from '../../../shared/core/device-security.js';
import { hiddenLinks, visibleComs } from '../../../shared/core/upgrade.js';
import { N_ } from '../../../shared/core/i18n.js';
import { ToolError, resolveDevice, resolveCom, parseLine, parsePa, findTopologyLine, gaEntries } from './ids.js';
import { flattenSpaces, resolveSpace } from './tools-struktur.js';
import { enT } from './common.js';
import { mutationKit, writeTool, items, listProp, strings, keysLost, KEYS_NOTE, FORCE_PROP, FORCE_WHEN } from './tools-aufbau-kit.js';
import { createParamPlanner } from './params-set.js';
import { createButtonPlanner, createButtonSave } from './params-button.js';
import { createProductFinder, intoProject, PRODUCT_PROPS } from './products.js';

const LIST_MAX = 50;
const CHANGES_MAX = 500;
const DEVICES_MAX = 100;
const CHANGED_SHOWN_MAX = 20;
const q = (s) => JSON.stringify(String(s ?? '').slice(0, 120));
const SECURE_REMOVE_NOTE = 'Devices with secure_keys: deleting also removes their Secure keys (tool key, passwords) from the project. A device that was programmed securely can then only be used again after a factory reset at the device. The device certificate (FDSK) stays in the project.';

const COM_FIELDS = {
  com: { type: 'string', maxLength: 200, description: 'Group object number (or its name).' }, description: { type: 'string', maxLength: 1000, description: 'Description.' }, dpt: { type: 'string', maxLength: 40, description: 'Datapoint type ("1.001" or "DPST-1-1"); empty = default of the application.' },
  priority: { type: 'string', pattern: '^(low|high|alert)$', description: 'low, high or alert.' },
  flags: { type: 'object', additionalProperties: false, properties: Object.fromEntries(['c', 'r', 'w', 't', 'u', 'i'].map((k) => [k, { type: 'boolean' }])), description: 'Flags c (communication), r, w, t, u, i.' },
  reset: { type: 'boolean', description: 'Back to the defaults of the application; only without other changes.' },
};
const OBJECTS_MAX = 500;
const OBJECTS_PROP = listProp(COM_FIELDS, ['com'], `Several group objects in one call (instead of the single fields), all or nothing, one undo step; each entry like the single fields, as editor_device_get with changed_only gives them. At most ${OBJECTS_MAX}.`, OBJECTS_MAX);
const DEVICE = { type: 'string', minLength: 1, maxLength: 200, description: 'Individual address ("1.1.5") or device name.' };
const text = (description, max = 1000) => ({ type: 'string', maxLength: max, description });
const SPACE_TEXT = 'Room, stairway, corridor or cabinet the device is in: name, path like "House / Ground floor / Kitchen" or id (editor_building_list).';
const CREATE_PROPS = {
  ...PRODUCT_PROPS,
  line: text('Line "area.line", e.g. "1.1"; the editor assigns the address.', 10),
  address: text('Individual address wanted, e.g. "1.1.20"; its line has to exist and match line.', 10),
  name: text('Device name (default: none, the product name is shown).', 200), description: text('Description.'), space: text(SPACE_TEXT, 400),
};
const DEVICES_PROP = listProp(CREATE_PROPS, [], `Several devices in one call (instead of the single fields), all or nothing, one undo step; each entry like the single fields. At most ${DEVICES_MAX}.`, DEVICES_MAX);
const KEYS_PREVIEW_NOTE = 'If group keys would be lost, nothing is changed and the answer holds them and force; call again with it.';
export const GERAETE_DEFS = [
  writeTool({
    name: 'editor_device_create',
    label: N_('Fügt ein Gerät aus dem Katalog in eine Linie ein.'),
    title: 'Add a device',
    description: 'Adds one device from the catalog, or several with devices. The editor assigns the individual address on the line unless address is given; with space but neither, it takes the current line of the space. The product is given by order_number or product_id and is copied into the project catalog if needed; a different version already there is never replaced. If several products match, the error names the candidates. Secure devices are added without secure commissioning (certificates cannot be entered over MCP).',
    properties: { ...CREATE_PROPS, devices: DEVICES_PROP },
  }),
  writeTool({
    name: 'editor_device_update',
    label: N_('Ändert Name, Beschreibung, Adresse oder Linie eines Geräts.'),
    title: 'Change a device',
    description: `Changes name, description, comment, individual address, line or space of a device. A new address has to be programmed into the device again. ${KEYS_PREVIEW_NOTE}`,
    properties: { device: DEVICE, name: text('New name.', 200), description: text('New description.'), comment: text('New comment.', 10000), address: text('New individual address, e.g. "1.1.20".', 10), line: text('Move to line "area.line"; the editor assigns the address.', 10), space: text(`${SPACE_TEXT} "" removes the assignment.`, 400), force: FORCE_PROP },
    required: ['device'],
  }),
  writeTool({
    name: 'editor_device_copy',
    label: N_('Kopiert ein Gerät mit seinen Einstellungen.'),
    title: 'Duplicate a device',
    description: `Duplicates a device with its parameters and group object settings. Without line the copy has no address; with_links also copies the group address links. ${KEYS_PREVIEW_NOTE}`,
    properties: { device: DEVICE, line: text('Line "area.line" for the copy.', 10), with_links: { type: 'boolean', description: 'Also copy the group address links.' }, force: FORCE_PROP },
    required: ['device'],
  }),
  writeTool({
    name: 'editor_device_delete',
    label: N_('Löscht Geräte samt Parametern, Verknüpfungen und Secure-Schlüsseln.'),
    title: 'Delete devices',
    description: `Deletes devices with their parameters, links and Secure keys. ${FORCE_WHEN}`,
    properties: { devices: { type: 'array', minItems: 1, maxItems: LIST_MAX, items: { type: 'string' }, description: 'Individual addresses or names.' }, force: FORCE_PROP },
    required: ['devices'],
  }, { destructive: true }),
  writeTool({
    name: 'editor_device_com_update',
    label: N_('Ändert die Einstellungen von Kommunikationsobjekten.'),
    title: 'Change group objects',
    description: 'Changes the settings of one group object of a device, or of several with objects: description, datapoint type, priority, flags; reset (alone) restores the defaults of the application. An empty description or dpt means the default. Only visible group objects. With objects the answer gives the number of changed group objects, and each of them only up to 20.',
    properties: { device: DEVICE, ...COM_FIELDS, objects: OBJECTS_PROP },
    required: ['device'],
  }),
  writeTool({
    name: 'editor_device_params_update',
    label: N_('Ändert einzelne Parameter eines Geräts.'),
    title: 'Set parameters',
    description: `Sets parameters of a device (up to ${CHANGES_MAX} per call, one undo step), in the given order, as if entered in the parameter view; all other values stay. Each change may name its own page, so the changes of editor_device_params_get with changed_only can be passed as they are. With more than ${CHANGED_SHOWN_MAX} changes the answer gives only the number of changed parameters and the deviations (requested values that did not stay). Value formats: list = option value or text, IP address "192.168.1.1", color "#RRGGBB", date "YYYY-MM-DD". Parameters and pages as returned by editor_device_params_get. If the change hides group objects that are linked, nothing is changed at first (going on removes those links). ${FORCE_WHEN}`,
    properties: {
      device: DEVICE, page: text('Page id or title for all changes without their own page. Needed to address a parameter by name or text.', 200),
      changes: { type: 'array', minItems: 1, maxItems: CHANGES_MAX, description: 'Changes in order.', items: { type: 'object', additionalProperties: false, required: ['parameter', 'value'], properties: { parameter: { type: 'string', description: 'Parameter id, name or text.' }, value: { type: 'string', description: 'New value; for lists the option value or its text.' }, page: { type: 'string', description: 'Page id or title of this parameter.' } } } },
      force: FORCE_PROP,
    },
    required: ['device', 'changes'],
  }),
  writeTool({
    name: 'editor_device_params_button',
    label: N_('Löst eine Schaltfläche der Parameteransicht aus.'),
    title: 'Press a parameter button',
    description: 'Presses a visible button of the parameter view: its script from the application program runs as with a click and may change many parameters. It runs and saves at once, without a preview, even if linked group objects disappear and lose their links. The answer lists what was done: changed (all changed parameters with old and new value), hidden_group_objects (group objects that are no longer visible; links_removed = group addresses whose link was removed) and shown_group_objects (newly visible ones), each with its total; if a list is shortened, note says so: tell the user; truncated marks shortened values. Check these changes; if the result is not wanted, take it back with editor_history_undo (one step, parameters and links together). Buttons and their ids: buttons of editor_device_params_get with page. Buttons with online: true work on the device and are refused; use editor_device_params_button_online for them.',
    properties: {
      device: DEVICE, button: text('Button id; with page also its text.', 300), page: text('Page id or title. Needed to address a button by its text.', 200),
    },
    required: ['device', 'button'],
  }),
];

export function geraeteTools(ctx, { lease, catalog = null, calcSpawn } = {}) {
  const { projects } = ctx;
  const { change, confirmed } = mutationKit(ctx, { lease });
  const charset = () => ctx.settingCharset?.();
  const plan = createParamPlanner({ projects, calcSpawn, settingCharset: charset });
  const press = createButtonPlanner({ projects, calcSpawn, settingCharset: charset });
  const save = createButtonSave(ctx);
  const keyNotes = (tree, ids) => { const lost = keysLost(tree, ids); return { lost, notes: lost.group_keys_lost ? [KEYS_NOTE] : [] }; };
  const find = createProductFinder({ projects, catalog });
  const label = (key) => ({ key, params: {} });
  const out = (d) => ({ address: d.address || null, name: d.name ?? '', id: d.id });
  const spaceIdOf = (read, value) => resolveSpace(flattenSpaces(read().buildings), value).space.id;
  const spaceOf = (read, id) => flattenSpaces(read().buildings).find((e) => e.space.id === id)?.path.join(' / ');
  const deviceOf = (read, t) => resolveDevice(read().devices ?? [], t);
  const fresh = (read, id) => out(read().devices.find((d) => d.id === id));
  const gaTexts = (read) => new Map(gaEntries(read().groupAddresses).map((e) => [e.id, e.text]));

  function lineOf(read, value) {
    if (value === undefined) return undefined;
    const l = parseLine(value);
    if (!l || !findTopologyLine(read().topology?.areas ?? [], l)) throw new ToolError(`Line ${q(value)} does not exist. Use a line such as "1.1" (see editor_topology_list).`);
    return `${l.area}.${l.line}`;
  }

  function addOne(prj, read, spec, undos) {
    let line = lineOf(read, spec.line || undefined);
    let address;
    if (spec.address !== undefined && spec.address !== '') {
      const pa = parsePa(spec.address);
      if (!pa) throw new ToolError(`Invalid address ${q(spec.address)}: use "area.line.device", e.g. "1.1.20".`);
      const own = lineOf(read, `${pa.area}.${pa.line}`);
      if (line && line !== own) throw new ToolError(`Address ${q(spec.address)} does not belong to line ${line}.`);
      address = `${own}.${pa.device}`;
      line = undefined;
    }
    const space = spec.space ? spaceIdOf(read, spec.space) : undefined;
    const hit = find(prj, spec);
    if (hit.source === 'global') ctx.guarded(() => projects.checkGlobalDevice(prj, { pid: hit.entry.id, appId: hit.appId, item: hit.item, productRef: hit.productRef, orderNumber: hit.orderNumber, name: spec.name, description: spec.description, line }));
    const { entry, appId, item } = intoProject(ctx, prj, hit, undos);
    const d = ctx.guarded(() => projects.addDevice(prj, {
      pid: entry.id, ...(appId && { appId }), ...(item && { item }), ...(!item && hit.productRef && { productRef: hit.productRef }),
      ...(spec.name !== undefined && { name: spec.name }), ...(spec.description !== undefined && { description: spec.description }), ...(line && { line }), ...(address && { address }), ...(space && { space }),
    }, { t: enT }));
    const secure = entry.apps.find((a) => a.id === appId)?.secure === true;
    return {
      device: { ...out(d), ...(d.space && { space: spaceOf(read, d.space) }) }, order_number: hit.orderNumber, ...(hit.source === 'global' && { added_to_project_catalog: true }),
      ...(d.notice?.code === 'addressTaken' && { note_address: 'The coupler has no address: address .0 of the line is taken.' }),
      ...(secure && { note_secure: 'This application supports KNX Secure. Secure commissioning is off; enter the device certificate and switch it on in the editor.' }),
    };
  }

  const linkCount = (d) => Object.values(d.links ?? {}).reduce((n, l) => n + l.length, 0);

  const handlers = {
    editor_device_create(args) {
      const bulk = args.devices !== undefined;
      if (bulk && Object.keys(CREATE_PROPS).some((k) => args[k] !== undefined)) throw new ToolError('Invalid arguments: give either devices or the single fields.');
      const specs = bulk ? items(args, 'devices', DEVICES_PROP) : [args];
      return change(args, label(N_('Gerät hinzugefügt')), ({ prj, read }) => {
        const undos = [];
        let at = 0;
        try {
          const done = ctx.guarded(() => projects.allOrNothing(prj, () => specs.map((spec, i) => { at = i; return addOne(prj, read, spec, undos); })));
          if (!bulk) return done[0];
          const adopted = done.filter((r) => r.added_to_project_catalog).length;
          return {
            added: done.length, devices: done.map((r) => ({ ...r.device, ...(r.note_address && { note_address: r.note_address }) })),
            ...(adopted && { added_to_project_catalog: adopted }), ...(done.some((r) => r.note_secure) && { note_secure: done.find((r) => r.note_secure).note_secure }),
          };
        } catch (e) {
          for (const undo of undos.reverse()) { try { undo(); } catch (x) { console.warn(`Geräte anlegen: Produktdaten nicht zurückgenommen (${x?.code ?? x?.name}).`); } }
          if (bulk && e instanceof ToolError) throw new ToolError(`devices[${at}]: ${e.message} Nothing was added.`, { untrusted: e.untrusted, failed: e.failed });
          throw e;
        }
      });
    },

    editor_device_update(args) {
      return change(args, label(N_('Gerät geändert')), ({ prj, read }) => {
        const d = deviceOf(read, args.device);
        const body = {};
        for (const k of ['name', 'description', 'comment', 'address']) if (args[k] !== undefined) body[k] = args[k];
        if (args.line !== undefined) body.line = lineOf(read, args.line);
        if (args.space !== undefined) body.space = args.space === '' ? '' : spaceIdOf(read, args.space);
        if (!Object.keys(body).length) throw new ToolError('Nothing to change.');
        const { lost, notes } = keyNotes(read().groupAddresses, body.address === undefined && body.line === undefined && body.space === undefined ? [] : ctx.guarded(() => projects.groupKeyLosses(prj, { update: { device: d.id, patch: body } })));
        const preview = confirmed(args, 'editor_device_update', prj, notes.length ? { device: out(d), ...lost, notes } : null);
        if (preview) return preview;
        const before = d.address ?? '';
        const r = ctx.guarded(() => projects.updateDevice(prj, d.id, body, { t: enT }));
        const now = fresh(read, d.id);
        const room = read().devices.find((x) => x.id === d.id).space;
        return { device: { ...now, ...(args.space !== undefined && { space: room ? spaceOf(read, room) : null }) }, ...lost, ...((now.address ?? '') !== before && { previous_address: before || null, note: 'The individual address changed: the device has to be programmed again (address).' }), ...(r.notice && { note_address: 'Address .0 of the line is taken.' }) };
      });
    },

    editor_device_copy(args) {
      return change(args, label(N_('Gerät dupliziert')), ({ prj, read }) => {
        const d = deviceOf(read, args.device);
        const line = lineOf(read, args.line);
        const options = { ...(line && { line }), ...(args.with_links === true && { links: true }) };
        const { lost, notes } = keyNotes(read().groupAddresses, ctx.guarded(() => projects.groupKeyLosses(prj, { duplicate: { device: d.id, options } })));
        const preview = confirmed(args, 'editor_device_copy', prj, notes.length ? { copy_of: out(d), ...lost, notes } : null);
        if (preview) return preview;
        const copy = ctx.guarded(() => projects.duplicateDevice(prj, d.id, options));
        return { device: out(copy), copy_of: out(d), ...lost };
      });
    },

    editor_device_delete(args) {
      return change(args, label(N_('Gerät gelöscht')), ({ prj, read }) => {
        const found = strings(args, 'devices', LIST_MAX).map((t) => deviceOf(read, t));
        const devices = [...new Map(found.map((d) => [d.id, d])).values()];
        const keyed = (d) => d.secureCommissioning === true || secureCommissioningLocked(d);
        const { lost, notes } = keyNotes(read().groupAddresses, ctx.guarded(() => projects.groupKeyLosses(prj, { removeDevices: devices.map((d) => d.id) })));
        if (devices.some(keyed)) notes.unshift(SECURE_REMOVE_NOTE);
        const listed = devices.map((d) => ({ ...out(d), links: linkCount(d), ...(keyed(d) && { secure_keys: true }) }));
        const warn = notes.length || devices.some((d) => linkCount(d) || keyed(d));
        const links = listed.reduce((n, d) => n + d.links, 0);
        const warning = [`Deletes ${devices.length} device(s) from the project.`, ...(links ? [`Their ${links} group object link(s) are removed.`] : []), ...(devices.some(keyed) ? ['Their secure keys (tool key, passwords) are deleted with them.'] : [])].join(' ');
        const preview = confirmed(args, 'editor_device_delete', prj, warn ? { warning, devices: listed, ...lost, ...(notes.length && { notes }) } : null);
        if (preview) return preview;
        const batch = `mcp-${crypto.randomBytes(12).toString('hex')}`;
        for (const d of devices) ctx.guarded(() => projects.removeDevice(prj, d.id, { batch }));
        return { removed: listed, ...lost, ...(notes.length && { notes }) };
      });
    },

    editor_device_com_update(args) {
      const bulk = args.objects !== undefined;
      if (bulk && Object.keys(COM_FIELDS).some((k) => args[k] !== undefined)) throw new ToolError('Invalid arguments: give either objects or the single fields.');
      if (!bulk && args.com === undefined) throw new ToolError('Invalid arguments: "com" or "objects" is required.');
      return change(args, label(N_('Kommunikationsobjekt geändert')), ({ prj, read }) => {
        const d = deviceOf(read, args.device);
        const data = projects.deviceParamModel(prj, d.id);
        const list = data ? ctx.guarded(() => projects.deviceComList(prj, d.id)) : null;
        if (!list) throw new ToolError('The group objects of this device are not available (no application program or unreadable product data).');
        const visible = list.coms.filter((c) => c.visible);
        const shown = visibleComs(data.model, data.values);
        let at = -1;
        try {
          const entries = (bulk ? items(args, 'objects', OBJECTS_PROP) : [args]).map((spec, i) => {
            at = i;
            const com = resolveCom(visible, spec.com);
            const active = shown.get(`_${com.com}`) ?? shown.get(com.com);
            const ref = active ? comRef(d.appId, active.com.id) : null;
            if (!ref) throw new ToolError('This group object cannot be changed.');
            return { com: com.com, ref, body: comBody(spec) };
          });
          ctx.guarded(() => {
            try { projects.updateDeviceComs(prj, d.id, entries); } catch (e) { at = e.entry ?? at; throw e; }
          });
          const view = (c) => ({ number: c.number, name: c.name, description: c.description, dpt: c.dpt, priority: c.priority, flags: c.flags });
          const after = new Map(projects.deviceComList(prj, d.id).coms.map((c) => [c.com, view(c)]));
          if (!bulk) return { device: fresh(read, d.id), group_object: after.get(entries[0].com) };
          const before = new Map(list.coms.map((c) => [c.com, view(c)]));
          const changed = [...new Set(entries.map((e) => e.com))].filter((c) => JSON.stringify(before.get(c)) !== JSON.stringify(after.get(c)));
          return { device: fresh(read, d.id), changed_total: changed.length, ...(changed.length <= CHANGED_SHOWN_MAX && { group_objects: changed.map((c) => after.get(c)) }) };
        } catch (e) {
          if (bulk && e instanceof ToolError) throw new ToolError(`${at < 0 || e.message.startsWith('objects[') ? '' : `objects[${at}]: `}${e.message} Nothing was changed.`, { untrusted: e.untrusted, failed: e.failed });
          throw e;
        }
      });
    },

    editor_device_params_update(args) {
      return change(args, label(N_('Parameter geändert')), async ({ prj, read }) => {
        const changes = args.changes;
        if (!Array.isArray(changes) || !changes.length || changes.length > CHANGES_MAX || changes.some((c) => !c || typeof c.parameter !== 'string' || !c.parameter.trim() || typeof c.value !== 'string' || c.value.length > 4000 || (c.page !== undefined && (typeof c.page !== 'string' || !c.page.trim() || c.page.length > 200)) || Object.keys(c).some((k) => !['parameter', 'value', 'page'].includes(k)))) {
          throw new ToolError(`Invalid arguments: "changes" needs 1 to ${CHANGES_MAX} entries with the texts parameter and value (and optionally page).`);
        }
        const d = deviceOf(read, args.device);
        const r = await plan(prj, d.id, args);
        const now = read().devices.find((x) => x.id === d.id);
        const hidden = hiddenLinks(r.model, r.before, r.after, now.links, r.finalModel);
        const names = gaTexts(read);
        const show = (ref) => ({ id: ref, text: r.finalModel.params[ref].text ?? '', old: r.before[ref], value: r.after[ref], ...(r.computed.has(ref) && { calculated: true }) });
        const summary = {
          device: out(d), ...(changes.length <= CHANGED_SHOWN_MAX && { changed: r.changed.slice(0, LIST_MAX).map(show) }), changed_total: r.changed.length,
          ...(r.deviations.length && { deviations: r.deviations.slice(0, LIST_MAX), deviations_total: r.deviations.length }),
          ...(r.warnings.length && { warnings: r.warnings }),
          ...(hidden.length && { hidden_group_objects: hidden.slice(0, LIST_MAX).map((h) => ({ number: h.number, name: h.text, function: h.fn, links_to: h.gas.map((g) => names.get(g) ?? g) })) }),
        };
        if (hidden.length) {
          const { lost, notes } = keyNotes(read().groupAddresses, ctx.guarded(() => projects.groupKeyLosses(prj, { unlink: { device: d.id, coms: hidden.map((h) => h.com) } })));
          Object.assign(summary, lost, notes.length && { notes });
        }
        const preview = confirmed(args, 'editor_device_params_update', prj, hidden.length ? { note: 'This change hides linked group objects; going on removes their links.', ...summary } : null);
        if (preview) return preview;
        if (!r.changed.length) return { ...summary, unchanged: true };
        ctx.guarded(() => projects.putDeviceState(prj, d.id, { ...r.old, values: r.stored }, { appId: d.appId, base: r.old?.changedAt ?? 'none', ...(hidden.length && { unlink: hidden.map((h) => h.com) }) }));
        return summary;
      });
    },

    editor_device_params_button(args) {
      return change(args, label(N_('Parameter-Schaltfläche ausgelöst')), async ({ prj, read }) => {
        const d = deviceOf(read, args.device);
        const r = await press(prj, d.id, { button: args.button, page: args.page });
        return save({ prj, read }, d, r, { device: out(d), button: r.button });
      });
    },
  };
  return { handlers, sources: {} };
}

function comBody(args) {
  const body = {};
  if (args.reset === true) {
    if (['description', 'dpt', 'priority', 'flags'].some((k) => args[k] !== undefined)) throw new ToolError('Invalid arguments: use reset alone, without other changes.');
    body.reset = true;
  }
  if (args.description !== undefined) body.description = args.description === '' ? null : args.description;
  if (args.dpt !== undefined) body.dpt = args.dpt.trim() === '' ? null : dptId(args.dpt);
  if (args.priority !== undefined) body.priority = `${args.priority[0].toUpperCase()}${args.priority.slice(1)}`;
  if (args.flags !== undefined) {
    const f = args.flags;
    if (!f || typeof f !== 'object' || Array.isArray(f) || !Object.keys(f).length || Object.entries(f).some(([k, v]) => !'crwtui'.includes(k) || k.length !== 1 || typeof v !== 'boolean')) throw new ToolError('Invalid arguments: flags needs c, r, w, t, u or i with true or false.');
    body.flags = f;
  }
  if (!Object.keys(body).length) throw new ToolError('Nothing to change.');
  return body;
}

function dptId(value) {
  const s = value.trim();
  const m = /^(\d+)(?:\.(\d+|\*))?$/.exec(s);
  if (!m) return s;
  return m[2] === undefined || m[2] === '*' ? `DPT-${Number(m[1])}` : `DPST-${Number(m[1])}-${Number(m[2])}`;
}
