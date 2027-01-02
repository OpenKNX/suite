import { N_ } from '../../../shared/core/i18n.js';
import vm from 'node:vm';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage } from '../../../shared/server/mcp/paging.js';
import { compileQuery } from '../../../shared/core/search-query.js';
import { projectSearchSpecs } from '../../../shared/core/project-search-fields.js';
import { tradeNames, deviceRow, gaRow, eachGa, gaEntryNumber, linkCounts, lineRow, assocRow } from '../../../shared/core/project-rows.js';
import { gaStyleOf, dptById, dptText } from '../../../shared/core/group-addresses.js';
import { functionsByGa } from '../../../shared/core/functions.js';
import { devicesInArea, deviceLine } from '../../../shared/core/topology.js';
import { dptInfo } from '../../../shared/core/dpt-spec.js';
import { telegramInfo, rawText } from '../../core/group-monitor.js';
import { valueOut } from './bus-values.js';
import { ToolError } from './ids.js';
import { PROJECT_PROP, NOTE, enT, cut } from './common.js';

export const QUERY_MAX = 200;
const REGEX_BUDGET_MS = 1500;
const SCOPES = ['devices', 'group_addresses', 'lines', 'associations'];
const SPEC_OF = { devices: 'devices', group_addresses: 'gas', lines: 'lines', associations: 'assocs' };
const YIELD_EVERY = 10;

export const SEARCH_DEFS = [
  {
    name: 'editor_project_search',
    label: N_('Durchsucht ein Projekt mit der Suchsprache des Editors.'),
    title: 'Search in a project',
    description: `Searches a project with the search language of the editor: space separated terms (all must match), "phrases", -term to exclude, || for OR, field:value (e.g. name:light, pa:1.1., ga:4/), /regex/. scope selects what is searched: devices, group_addresses, lines (areas and lines), associations (links between group objects and group addresses) or all (default). Fields are those of the table of that scope; field names unknown to a scope are treated as plain text there. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({
      project: PROJECT_PROP,
      query: { type: 'string', minLength: 1, maxLength: QUERY_MAX, description: 'Search text in the search language of the editor.' },
      scope: { type: 'string', pattern: `^(all|${SCOPES.join('|')})$`, description: `One of all, ${SCOPES.join(', ')}.` },
      ...PAGING_PROPS,
    }, ['project', 'query']),
  },
];

const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false));

function withBudget(hasRegex, fn) {
  if (!hasRegex) return fn();
  try { return vm.runInNewContext('fn()', { fn }, { timeout: REGEX_BUDGET_MS }); } catch (e) {
    if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw new ToolError(`The regular expression takes too long (limit ${REGEX_BUDGET_MS} ms). Use a simpler expression or plain text.`);
    throw e;
  }
}

export function searchTools(ctx, { lastValues = null } = {}) {
  const { projects, projectOf, projectRef, readProject } = ctx;

  function deviceRows(row, p) {
    const catalog = projects.listCatalog(row.id);
    const trades = tradeNames(p);
    return (p.devices ?? []).map((dv) => {
      const r = deviceRow(dv, { project: p, catalog, t: enT, lang: 'en', trades });
      return {
        row: r,
        out: () => compact({
          type: 'device', address: r.address, name: r.name, description: cut(r.description), manufacturer: r.manufacturer, product: r.product, order_number: r.order, application: r.app,
          room: r.room, line: r.line, line_name: r.lineName, trade: r.trade, completion: r.completion, serial_number: r.serial, id: r.id,
        }),
      };
    });
  }

  function gaRows(row, p) {
    const dpts = projects.listDpts(row.id, { lang: 'en' });
    const lengths = new Map(Object.entries(projects.groupAddressLengths(row.id) ?? {}));
    const counts = linkCounts(p.devices ?? []);
    const uses = functionsByGa(p.buildings);
    const values = lastValues?.get(row.id).values ?? {};
    const lastOf = (number, dpt) => {
      const e = values[number];
      if (e && dptInfo(dpt)?.main === 17 && e.service !== 'read') return [rawText(e.data), valueOut(dpt, e.data).value].filter(Boolean).join(' | ');
      return e ? telegramInfo({ service: e.service, data: e.data }, dpt || null, dpt ? dptById(dpts, dpt)?.values ?? null : null, 'en') : '';
    };
    const out = [];
    eachGa(p.groupAddresses, (g) => {
      if (g.level !== 'ga') return;
      const { dpt, id } = g.node;
      const r = gaRow(g, {
        t: enT, bits: dptById(dpts, dpt)?.bits ?? (dpt ? undefined : lengths.get(id)), dptText: (x) => dptText(dpts, x), counts, use: uses.get(id) ?? [], last: lastOf(gaEntryNumber(g), dpt),
      });
      out.push({
        row: r,
        out: () => compact({
          type: 'group_address', address: r.address, name: r.name, description: cut(r.description), datapoint_type: r.dpt, length: r.length, central: r.centralOn,
          links: Number(r.count), last_value: r.last, functions: r.func, building_parts: r.part, id: r.id,
        }),
      });
    });
    return out;
  }

  function lineRows(p) {
    const devices = p.devices ?? [];
    const perLine = new Map();
    for (const dv of devices) { const l = deviceLine(dv); perLine.set(l, (perLine.get(l) ?? 0) + 1); }
    const entries = [];
    for (const a of p.topology?.areas ?? []) {
      if (a.address > 0) entries.push(lineRow(`${a.address}.0`, a, devicesInArea(devices, a.address).length, enT));
      for (const l of a.lines ?? []) entries.push(lineRow(`${a.address}.${l.address}`, l, perLine.get(`${a.address}.${l.address}`) ?? 0, enT));
    }
    return entries.map((r) => ({
      row: r,
      out: () => compact({ type: 'line', address: r.address, name: r.name, description: cut(r.description), medium: r.medium, devices: r.devices }),
    }));
  }

  async function assocRows(row, p) {
    const linked = (p.devices ?? []).filter((dv) => Object.values(dv.links ?? {}).some((l) => Array.isArray(l) && l.length));
    const held = await projects.devicesAhead?.(row.id, linked.map((dv) => dv.id));
    const dpts = projects.listDpts(row.id, { lang: 'en' });
    const catalog = projects.listCatalog(row.id);
    const trades = tradeNames(p);
    const gaText = new Map();
    eachGa(p.groupAddresses, (g) => { if (g.level === 'ga') gaText.set(g.node.id, g.text); });
    const out = [];
    for (const [i, dv] of linked.entries()) {
      if (i && i % YIELD_EVERY === 0) await new Promise((r) => setImmediate(r));
      const list = projects.deviceComList(row.id, dv.id);
      if (!list) continue;
      const d = deviceRow(dv, { project: p, catalog, t: enT, lang: 'en', trades });
      for (const c of list.coms) {
        for (const gaId of c.gas) {
          const a = assocRow({ device: dv.id, com: c.com, number: c.number, text: c.name, fn: c.fn, visible: c.visible, flags: c.flags, dpt: c.dpt, size: c.size, priority: c.priority, gas: c.gas, send: c.gas[0] === gaId },
            { gaId, t: enT, dv, row: d, dptText: (x) => dptText(dpts, x), gaText: (x) => gaText.get(x) });
          out.push({
            row: a,
            out: () => compact({
              type: 'association', group_address: gaText.get(gaId), object: a.object, object_number: a.number, device: a.address, device_name: a.devName, sending: a.send === 'S',
              datapoint_type: a.dpt, flags: ['c', 'r', 'w', 't', 'u'].filter((k) => a.flags?.[k]).map((k) => k.toUpperCase()).join(''), priority: a.priority, size: a.size, group_addresses: a.gas, hidden: a.hidden,
            }),
          });
        }
      }
    }
    void held;
    return out;
  }

  const handlers = {
    async editor_project_search(args) {
      const row = projectOf(args.project);
      const p = readProject(row);
      const gaStyle = gaStyleOf(p.groupAddresses);
      const specs = projectSearchSpecs(enT);
      const scopes = !args.scope || args.scope === 'all' ? SCOPES : [args.scope];
      const queries = scopes.map((scope) => ({ scope, spec: specs[SPEC_OF[scope]] })).map((x) => ({ ...x, q: compileQuery(args.query, x.spec.fields, { gaStyle, named: true }) }));
      const bad = queries.flatMap((x) => x.q.errors)[0];
      if (bad) throw new ToolError(`Invalid search: ${bad.message} (${JSON.stringify(bad.term)}).`);
      if (queries.every((x) => x.q.empty)) throw new ToolError('The search text contains no term.');
      const rowsOf = { devices: () => deviceRows(row, p), group_addresses: () => gaRows(row, p), lines: () => lineRows(p), associations: () => assocRows(row, p) };
      const lists = [];
      for (const x of queries) lists.push({ ...x, rows: await rowsOf[x.scope]() });
      const hasRegex = lists.some((x) => x.q.terms.some((term) => term.re));
      const hits = withBudget(hasRegex, () => lists.flatMap((x) => x.rows.filter((e) => x.q.match((key) => x.spec.get(e.row, key)))));
      return fitPage(hits, args, (pg) => ({ project: projectRef(row), results: pg.items.map((e) => e.out()), total: pg.total, next_cursor: pg.next_cursor }));
    },
  };
  return { handlers, sources: {} };
}
