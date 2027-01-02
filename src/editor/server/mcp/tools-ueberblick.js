import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, PAGE_DEFAULT, PAGE_MAX, RESULT_MAX_BYTES, fitPage, pageOf } from '../../../shared/server/mcp/paging.js';
import { toolResult, resultTextBytes } from '../../../shared/server/mcp/protocol.js';
import { compareDeviceAddress } from '../../../shared/core/group-addresses.js';
import { freeParticipants, usedAddresses, deviceLine, RESERVED_ADDRESSES } from '../../../shared/core/topology.js';
import { pageItems } from '../../../shared/core/param-items.js';
import { buildPages, contentPage, findPath, hasOwnContent } from '../../../shared/core/model.js';
import { atStandard } from '../../../shared/core/logic.js';
import { sharedInitialValues } from '../../../shared/core/initial-values.js';
import { ToolError, LOCKED, NOT_OPEN, parseLine, resolveDevice, findTopologyLine } from './ids.js';
import { PROJECT_PROP, SEARCH_PROP, NOTE, has } from './common.js';
import { assertAllowed } from './lease.js';
import { versionChoices } from './tools-applikation.js';
import { etsVersion } from '../../../shared/core/format.js';

const NEXT_DEFAULT = 20;
const PARAMETERS_MAX = 20;
const DEVICES_MAX = 500;
const HITS_MAX = 20;
const DEVICE_HITS_MAX = 100;
const VALUE_MAX = 500;
const SEARCH_MS = 5000;

const LINE_PROP = { type: 'string', pattern: '^\\s*\\d{1,2}\\.\\d{1,2}\\s*$', description: 'Line, e.g. "1.1".' };
const NAMES = (max, description) => ({ type: 'array', minItems: 1, maxItems: max, items: { type: 'string', minLength: 1, maxLength: 200 }, description });

export const OVERVIEW_DEFS = [
  {
    name: 'editor_topology_free_list',
    label: N_('Listet die freien physikalischen Adressen einer Linie auf.'),
    title: 'Free individual addresses of a line',
    description: `The free individual addresses of a line in the project, by the rule the editor uses when it assigns one: addresses of devices and their additional addresses (tunnels) are used, .0 is reserved for the coupler and reserved addresses are never given. Returns the numbers free and used, the free ranges and the next free addresses (limit, default ${NEXT_DEFAULT}; from starts at that device number; next_from continues). Free means free in the project only: check the bus with editor_line_scan or editor_device_check. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, line: LINE_PROP, limit: { type: 'integer', minimum: 1, maximum: 255, description: 'How many single free addresses to list.' }, from: { type: 'integer', minimum: 1, maximum: 255, description: 'Start at this device number (the last part of the address).' } }, ['project', 'line']),
  },
  {
    name: 'editor_application_outdated_list',
    label: N_('Listet die Geräte auf, für die eine neuere Version der Applikation vorliegt.'),
    title: 'Devices with a newer application version',
    description: `All devices of a project for which the project catalog or the global catalog holds a newer version of their application program (same manufacturer and application number, as editor_application_list): address, name, product, current and newest version with its application, product_id and source for editor_application_check. Devices without application or product data are only counted (skipped). Nothing is fetched online, and it says nothing about losses – that is editor_application_check. Filter by line or search text. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, line: LINE_PROP, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_device_params_search',
    label: N_('Liest einen Parameter über viele Geräte eines Projekts.'),
    title: 'Parameters across devices',
    description: `Reads up to ${PARAMETERS_MAX} parameters (parameter id, name or exact text) across many devices. Choose the devices with devices, line, application or search, or set all: true. Per device and parameter every visible match with page (channel path), text, stored value, displayed value, unit and changed; limits, options, conditions and help are in editor_application_params_get; visible: false or found: false if it is hidden or the application does not have it. value keeps only matches with this stored or displayed value. limit counts devices; a page can also end after some seconds, continue with next_cursor (total counts the chosen devices). ${NOTE}`,
    inputSchema: schema({
      project: PROJECT_PROP,
      parameters: NAMES(PARAMETERS_MAX, 'Parameter ids, names or exact texts.'),
      devices: NAMES(DEVICES_MAX, 'Individual addresses or device names.'),
      line: LINE_PROP,
      application: { type: 'string', minLength: 1, maxLength: 200, description: 'Only devices whose application id or name contains this text.' },
      search: SEARCH_PROP,
      all: { type: 'boolean', description: 'All devices of the project (when no other filter is given).' },
      value: { type: 'string', maxLength: VALUE_MAX, description: 'Only matches with this stored or displayed value.' },
      ...PAGING_PROPS,
    }, ['project', 'parameters']),
  },
];

const clip = (v) => (typeof v === 'string' && v.length > VALUE_MAX ? `${v.slice(0, VALUE_MAX)}…` : v);
const lower = (v) => String(v ?? '').trim().toLowerCase();
const flat = (pages) => pages.flatMap((p) => [p, ...flat(p.children ?? [])]);
const lineText = (value) => {
  const l = parseLine(value);
  if (!l) throw new ToolError(`Invalid line ${JSON.stringify(value)}: use "area.line", e.g. "1.1".`);
  return l;
};
function stringList(value, name, max) {
  if (!Array.isArray(value) || !value.length || value.length > max || !value.every((x) => typeof x === 'string' && x.trim() && x.length <= 200)) throw new ToolError(`Invalid arguments: "${name}" must be a list of 1 to ${max} texts.`);
  return value.map((x) => x.trim());
}
const searched = (d, q) => [d.name, d.address, d.product?.text, d.product?.orderNumber, d.product?.manufacturer].some((x) => has(x, q));
const byAddress = (a, b) => compareDeviceAddress(a.address, b.address);

function ranges(numbers, line) {
  const out = [];
  for (const n of numbers) {
    const last = out.at(-1);
    if (last && last.end === n - 1) last.end = n;
    else out.push({ start: n, end: n });
  }
  return out.map((r) => ({ from: `${line}.${r.start}`, to: `${line}.${r.end}` }));
}

function visibleItems(model, values) {
  const pages = buildPages(model, values);
  const out = [];
  const seen = new Set();
  const done = new Set();
  for (const wanted of flat(pages)) {
    const page = contentPage(wanted, (p) => hasOwnContent(model, values, p));
    if (done.has(page.id)) continue;
    done.add(page.id);
    let path = null;
    for (const x of pageItems(model, values, page, { sep: '.' })) {
      if (x.type !== 'parameter' || seen.has(x.ref)) continue;
      seen.add(x.ref);
      path ??= (findPath(pages, page.id) ?? [page]).map((p) => p.title).join(' / ');
      out.push({ x, page: path, pageId: page.id });
    }
  }
  return out;
}

function deviceHits({ model, values }, parameters, want) {
  const items = visibleItems(model, values);
  const defaults = sharedInitialValues(model);
  const rows = [];
  let count = 0;
  let cut = false;
  for (const wanted of parameters) {
    const q = lower(wanted);
    const is = (ref, name, text) => ref === wanted || lower(name) === q || lower(text) === q;
    let hits = items.filter(({ x }) => is(x.ref, x.name, x.text));
    const visible = hits.length;
    if (want !== undefined) hits = hits.filter(({ x }) => lower(x.value) === want || lower(x.display) === want);
    if (!visible) {
      if (want !== undefined) continue;
      const exact = model.params[wanted];
      const known = exact || Object.values(model.params).some((p) => lower(p.name) === q || lower(p.text) === q);
      rows.push(!known ? { parameter: wanted, found: false }
        : { parameter: wanted, visible: false, ...(exact && { id: wanted, name: exact.name ?? '', value: clip(values[wanted] ?? '') }) });
      continue;
    }
    const shown = hits.slice(0, Math.max(0, Math.min(HITS_MAX, DEVICE_HITS_MAX - count)));
    cut ||= shown.length < hits.length;
    count += shown.length;
    for (const { x, page, pageId } of shown) {
      rows.push({
        parameter: wanted, id: x.ref, name: x.name ?? '', text: clip(x.text), page: clip(page), page_id: pageId, value_type: x.kind, value: clip(x.value), display: clip(x.display), visible: true,
        changed: !atStandard(model, defaults, x.ref, values[x.ref]), ...(x.unit && { unit: x.unit }), ...(x.readOnly && { read_only: true }),
      });
    }
  }
  return { rows, cut };
}

export function overviewTools(ctx, { catalog = null, paramSearchMs = SEARCH_MS, clock = () => Date.now() } = {}) {
  const { projects, projectOf, projectRef, readProject, guarded } = ctx;

  function stillAllowed(prj) {
    assertAllowed();
    let locked;
    try { locked = projects.lockState(prj).locked; } catch { locked = true; }
    if (locked) throw new ToolError(LOCKED);
    if (!projects.isOpen(prj)) throw new ToolError(NOT_OPEN);
  }

  function chosenDevices(args, all) {
    const line = args.line !== undefined ? lineText(args.line) : null;
    const q = args.search?.trim().toLowerCase();
    const app = args.application?.trim().toLowerCase();
    if (args.devices === undefined && !line && !q && !app && args.all !== true) throw new ToolError('Choose the devices with devices, line, application or search, or set all: true.');
    const unknown = [];
    let list = all;
    if (args.devices !== undefined) {
      const picked = new Set();
      for (const text of stringList(args.devices, 'devices', DEVICES_MAX)) {
        try { picked.add(resolveDevice(all, text)); } catch (e) { if (!(e instanceof ToolError)) throw e; unknown.push(text); }
      }
      list = [...picked];
    }
    return { line, q, app, list, unknown };
  }

  const handlers = {
    editor_topology_free_list(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      const l = lineText(args.line);
      const hit = findTopologyLine(p.topology?.areas ?? [], l);
      if (!hit) throw new ToolError(`Line ${JSON.stringify(args.line)} not found in the project. Use editor_topology_list to see the lines.`);
      const line = `${l.area}.${l.line}`;
      const devices = p.devices ?? [];
      const free = freeParticipants(devices, line);
      const used = [...usedAddresses(devices, line).keys()].filter((n) => n >= 1).length;
      const rest = free.filter((n) => n >= (args.from ?? 1));
      const next = rest.slice(0, args.limit ?? NEXT_DEFAULT);
      return {
        project: projectRef(row), line, name: hit.node.name ?? '', free_count: free.length, used_count: used,
        reserved: [`${line}.0`, ...RESERVED_ADDRESSES.filter((a) => a.startsWith(`${line}.`))],
        ranges: ranges(rest, line), next: next.map((n) => `${line}.${n}`), next_from: rest.length > next.length ? rest[next.length] : null,
        note: 'Free in the project only; devices on the bus that are not in the project are unknown. Check with editor_line_scan or editor_device_check.',
      };
    },

    editor_application_outdated_list(args) {
      const row = projectOf(args.project);
      const line = args.line !== undefined ? lineText(args.line) : null;
      const q = args.search?.trim().toLowerCase();
      pageOf([], args);
      const devices = (readProject(row).devices ?? [])
        .filter((d) => (!line || deviceLine(d) === `${line.area}.${line.line}`) && (!q || searched(d, q))).sort(byAddress);
      const local = projects.listCatalog(row.id);
      const global = catalog?.listProducts() ?? [];
      const known = new Map();
      const versions = (d) => {
        const key = `${d.pid}|${d.appId}`;
        if (!known.has(key)) {
          const entry = local.find((e) => e.id === d.pid);
          const app = entry?.apps?.find((a) => a.id === d.appId);
          let out = null;
          if (app) {
            const newer = versionChoices(entry, app, local, global).filter((c) => c.version_number > Number(app.version));
            const top = newer.filter((c) => c.version_number === newer.at(-1).version_number);
            out = { app, newest: top.find((c) => c.source === 'project') ?? top[0] ?? null };
          }
          known.set(key, out);
        }
        return known.get(key);
      };
      const list = [];
      let skipped = 0;
      for (const d of devices) {
        const v = d.pid && d.appId ? versions(d) : null;
        if (!v) { skipped++; continue; }
        if (v.newest) list.push({ d, ...v });
      }
      return fitPage(list, args, (pg) => ({
        project: projectRef(row),
        devices: pg.items.map(({ d, app, newest }) => ({
          address: d.address || null, name: d.name ?? '', product: d.product?.text ?? '', current_version: etsVersion(app.version), newest_version: newest.version,
          application: newest.application, product_id: newest.product_id, source: newest.source, id: d.id,
        })),
        total: pg.total, next_cursor: pg.next_cursor, devices_checked: devices.length - skipped, devices_skipped: skipped,
      }));
    },

    async editor_device_params_search(args) {
      const row = projectOf(args.project);
      const parameters = [...new Set(stringList(args.parameters, 'parameters', PARAMETERS_MAX))];
      const { line, q, app, list, unknown } = chosenDevices(args, readProject(row).devices ?? []);
      const names = new Map();
      if (app) for (const e of projects.listCatalog(row.id)) for (const a of e.apps ?? []) names.set(a.id, a.name ?? '');
      const devices = list.filter((d) => (!line || deviceLine(d) === `${line.area}.${line.line}`) && (!q || searched(d, q))
        && (!app || has(d.appId ?? '', app) || has(names.get(d.appId) ?? '', app))).sort(byAddress);
      const { items } = pageOf(devices, args, { def: PAGE_DEFAULT, max: PAGE_MAX });
      const start = Number(args.cursor ?? 0);
      const want = args.value === undefined ? undefined : lower(args.value);
      const done = [];
      const began = clock();
      for (const d of items) {
        if (done.length && clock() - began >= paramSearchMs) break;
        await new Promise((r) => setImmediate(r));
        stillAllowed(row.id);
        const head = { address: d.address || null, name: d.name ?? '', id: d.id };
        let data = null;
        try {
          if (d.pid && d.appId) {
            const held = await projects.devicesAhead?.(row.id, [d.id]);
            stillAllowed(row.id);
            data = guarded(() => projects.deviceParamModel(row.id, d.id));
            void held;
          }
          const found = data && deviceHits(data, parameters, want);
          if (!found) done.push({ missing: true, entry: want === undefined ? { ...head, parameters_available: false } : null });
          else done.push({ entry: want !== undefined && !found.rows.length ? null : { ...head, parameters: found.rows, ...(found.cut && { matches_truncated: true }) } });
        } catch (e) {
          stillAllowed(row.id);
          console.warn(`MCP: Parameter eines Geräts nicht lesbar (${e?.name ?? 'Error'}).`);
          done.push({ missing: true, entry: { ...head, parameters_available: false, error: true } });
        }
      }
      const build = () => {
        const next = start + done.length;
        return {
          project: projectRef(row), devices: done.flatMap((x) => (x.entry ? [x.entry] : [])), total: devices.length, searched: done.length,
          without_parameters: done.filter((x) => x.missing).length, ...(want !== undefined && { without_match: done.filter((x) => !x.entry).length }),
          ...(unknown.length && { unknown_devices: unknown.slice(0, 50), unknown_devices_total: unknown.length }),
          ...(cuts && { note: 'Some matches are left out; ask for fewer parameters or use parameter ids.' }),
          next_cursor: next < devices.length ? String(next) : null,
        };
      };
      let cuts = done.some((x) => x.entry?.matches_truncated);
      let data = build();
      while (done.length > 1 && resultTextBytes(toolResult({ data, untrusted: true, source: 'knx-project' })) > RESULT_MAX_BYTES) {
        done.pop();
        cuts = done.some((x) => x.entry?.matches_truncated);
        data = build();
      }
      return data;
    },
  };
  return { handlers, sources: {} };
}
