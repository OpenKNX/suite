import { ToolError, McpError, INVALID_PARAMS, checkArgs, PAGING_PROPS, pagingProps, fitPage } from '../../bridge/server-mcp.mjs';
import { scrubPaths } from '../../bridge/server-access.mjs';
import { N_, buildPages, hasOwnContent, pageItems, initialValues } from '../../bridge/editor-core.mjs';
import { enText } from '../../plant/console-text.mjs';
import { publicTelegram, isSecretParam, serialScrubber, redactSecretLike } from './redact.mjs';
import { NOTE, cut, str, DEVICE_PROP, LINE_PROP, tool, row, detail, resolveDevice, known } from './common.mjs';
import { createWriteTools, WRITE_TOOL_DEFS } from './tools-write.mjs';
import { VIRTUAL_ACTIONS } from './actions.mjs';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const PAGED = 'Paged (limit, cursor → next_cursor, total).';
export const WAIT_DEFAULT = 10;
export const WAIT_MAX = 30;
export const WAITERS_MAX = 5;
const has = (v, q) => String(v ?? '').toLowerCase().includes(q);

const SEARCH_PROP = str('Case-insensitive text filter.');
const TELEGRAM_FILTER = {
  line: LINE_PROP,
  ga: { type: 'string', pattern: '^[0-9]{1,2}/[0-9]/[0-9]{1,3}$', description: 'Only this group address, e.g. "1/2/3".' },
  src: { type: 'string', pattern: '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{1,3}$', description: 'Only telegrams of this individual address.' },
};

const DEFS = [
  tool('virtual_plant_get',
    N_('Zeigt den Überblick über die virtuelle Anlage.'),
    'Virtual plant', `Overview of the simulated KNX plant: name, whether it is switched on, coupling to the real bus, counts, lines with their couplers and devices (ids) and warnings. Never includes keys, serial numbers or certificates. ${PAGED} ${NOTE}`, PAGING_PROPS),
  tool('virtual_line_list',
    N_('Listet die Linien und Segmente der Anlage auf.'),
    'Lines and segments', `Buses of the plant (backbone, main lines, lines, segments) with medium, couplers and devices. With product or mask each bus says whether such a device fits. ${PAGED} ${NOTE}`, { product: str('Product key from virtual_product_list.'), mask: { type: 'string', pattern: '^[0-9a-fA-F]{1,4}$', description: 'Mask version, e.g. "07B0".' }, ...PAGING_PROPS }),
  tool('virtual_product_list',
    N_('Listet die Produkte für Geräte und Koppler auf.'),
    'Products', `Products that can be used for devices and couplers. Filter by search text or kind (device, coupler). ${PAGED} ${NOTE}`, { search: SEARCH_PROP, kind: { type: 'string', pattern: '^(device|coupler)$', description: 'device or coupler.' }, ...PAGING_PROPS }),
  tool('virtual_device_list',
    N_('Listet die Geräte und Koppler der Anlage auf.'),
    'Devices', `Devices and couplers of the plant with address, bus, product and state. secure_state never contains keys. Filter by line, kind or search text. ${PAGED} ${NOTE}`, { line: LINE_PROP, kind: { type: 'string', pattern: '^(device|coupler)$', description: 'device or coupler.' }, search: SEARCH_PROP, ...PAGING_PROPS }),
  tool('virtual_device_get',
    N_('Zeigt ein Gerät mit seinem Zustand.'),
    'Device', `One device: state, load state machines, APDU limits, fault settings, application and coupler data. Never includes FDSK, certificate, keys or serial number. ${NOTE}`, { device: DEVICE_PROP }, ['device']),
  tool('virtual_device_tables_get',
    N_('Zeigt, welche Tabellen in ein Gerät programmiert wurden.'),
    'Tables of a device', `What ETS programmed into a device: group address, association and group object table, or the filter table of a coupler. table chooses the list (default group_addresses, for couplers filter). ${PAGED}`, { device: DEVICE_PROP, table: { type: 'string', pattern: '^(group_addresses|associations|group_objects|filter)$', description: 'group_addresses, associations, group_objects or filter.' }, ...PAGING_PROPS }, ['device']),
  tool('virtual_device_params_get',
    N_('Zeigt die programmierten Parameter, die vom Standard abweichen.'),
    'Parameters of a device', `Parameters programmed into a device that differ from the defaults of its application, with page, text and displayed value. Password and key parameters are hidden (recognised by their name and text only, so an unusually named one is not detected). Only for a loaded device with a matching product. search filters page, name, text and value. ${PAGED} ${NOTE}`, { device: DEVICE_PROP, search: SEARCH_PROP, lang: { type: 'string', pattern: '^(de|en)$', description: 'Language of the texts (default en).' }, ...pagingProps(100, 500) }, ['device']),
  tool('virtual_device_write_log_get',
    N_('Zeigt, welche Schreibzugriffe ein Gerät erhalten hat.'),
    'Write log of a device', `Writing management services a device received (property, memory, function, restart), newest first. Data of properties that can hold keys or passwords is removed (data_redacted). ${PAGED}`, { device: DEVICE_PROP, ...pagingProps(50, 200) }, ['device'], 'virtual-bus'),
  tool('virtual_telegram_list',
    N_('Zeigt die Telegramme auf den virtuellen Linien.'),
    'Telegrams', `Telegrams seen on the virtual buses (ring buffer), oldest first, after the sequence number since. Without since the newest ones. Values only for group telegrams; data of management services is never included. next_since continues. ${NOTE}`, { ...TELEGRAM_FILTER, since: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: 'Only telegrams with a higher seq.' }, limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Maximum number of telegrams (default 100).' } }, [], 'virtual-bus'),
  tool('virtual_telegram_wait',
    N_('Wartet auf das nächste passende Telegramm.'),
    'Wait for a telegram', `Waits for the next telegram on the virtual buses that matches the filter (at most ${WAIT_MAX} s). Returns timed_out true if none came. ${NOTE}`, { ...TELEGRAM_FILTER, timeout_s: { type: 'integer', minimum: 1, maximum: WAIT_MAX, description: `Seconds to wait (default ${WAIT_DEFAULT}).` } }, [], 'virtual-bus'),
  tool('virtual_interface_list',
    N_('Listet die Schnittstellen der Anlage mit ihren Tunneln auf.'),
    'Interfaces and tunnels', `KNXnet/IP interfaces of the plant with their tunnel slots and connected clients. ${PAGED}`, PAGING_PROPS, [], 'virtual-bus'),
  tool('virtual_knxip_log_get',
    N_('Zeigt das Protokoll der KNXnet/IP-Dienste je Schnittstelle.'),
    'KNXnet/IP log', `KNXnet/IP services per interface, newest first: direction, protocol, service and short decoding (no payload data). ${PAGED}`, { interface: str('Interface id, individual address or port from virtual_interface_list.', 40), ...pagingProps(100, 500) }, [], 'virtual-bus'),
  tool('virtual_log_get',
    N_('Zeigt das Protokoll der virtuellen Anlage.'),
    'Plant log', `Log of the virtual plant, newest first. ${PAGED} ${NOTE}`, { level: { type: 'string', pattern: '^(info|warn)$', description: 'info or warn.' }, ...pagingProps(100, 500) }),
];
export const TOOL_DEFS = VIRTUAL_ACTIONS.describe([...DEFS.map(({ source: _source, ...t }) => ({ ...t, annotations: READ_ONLY })), ...WRITE_TOOL_DEFS.map(({ source: _source, ...t }) => t)]);
const SOURCES = Object.fromEntries([...DEFS, ...WRITE_TOOL_DEFS].map((t) => [t.name, t.source]));

export function createVirtualTools(control, { timers = { setTimeout, clearTimeout } } = {}) {
  let waiting = 0;
  const reply = (data, name) => ({ data: serialScrubber(control)(data), untrusted: true, source: SOURCES[name] });
  const paged = (name, list, args, key, extra = {}, opts = {}) => fitPage(list, args, (pg) => ({ ...extra, [key]: pg.items, total: pg.total, next_cursor: pg.next_cursor }), { ...opts, source: SOURCES[name] });

  const resolve = (text) => resolveDevice(control, text);

  const matcher = (args) => (t) => (!args.line || t.line === args.line) && (!args.ga || (t.dstType === 'group' && t.dst === args.ga)) && (!args.src || t.src === args.src);
  const checkLine = (line) => { if (line && !control.lineIds().has(line)) throw new ToolError(`Unknown line ${JSON.stringify(line)}. Use virtual_line_list.`, { untrusted: true }); };

  function parameterRows(params, device, lang) {
    let model;
    try { model = JSON.parse(control.deviceModel(device.key, { lang }).body).model; } catch { return null; }
    const defaults = initialValues(model);
    const values = { ...defaults, ...params.values };
    const rows = new Map();
    const walk = (list, path) => {
      for (const p of list) {
        const where = [...path, p.title];
        if (hasOwnContent(model, values, p)) {
          for (const it of pageItems(model, values, p, { sep: '.' })) {
            if (it.type !== 'parameter' || rows.has(it.ref) || String(values[it.ref] ?? '') === String(defaults[it.ref] ?? '')) continue;
            const secret = isSecretParam(model.params[it.ref]) || isSecretParam({ text: it.text });
            rows.set(it.ref, {
              page: cut(where.join(' / '), 200), id: it.ref, name: cut(it.name, 120), text: cut(it.text, 200),
              ...(secret ? { hidden: true } : { value: cut(String(it.value)), display: it.display === null ? null : cut(String(it.display)), ...(it.unit && { unit: it.unit }) }),
            });
          }
        }
        walk(p.children, where);
      }
    };
    walk(buildPages(model, values), []);
    return [...rows.values()];
  }

  const handlers = {
    virtual_plant_get(args) {
      const s = control.snapshot();
      const c = s.coupling;
      const b = c.backbone ?? {};
      const lines = s.lines.map((l) => ({ id: l.id, medium: l.medium, kind: l.kind, line: l.line, segment: l.segment, couplers: l.couplers, devices: l.devices }));
      return paged('virtual_plant_get', lines, args, 'lines', {
        name: cut(s.name, 120), area: s.area, enabled: s.enabled,
        coupling: {
          available: c.available, coupled: c.coupled, routing: c.bridge, reason: c.reason, card: c.card ? { name: cut(c.card.name, 120), address: c.card.address } : null, group: c.group, port: c.port, send_limit: c.sendLimit,
          ip_routers: c.routers.map((r) => ({ id: r.id, ia: r.ia })),
          backbone: { key_set: Boolean(b.keySet), secured: b.secured ?? 0, unused: Boolean(b.unused), conflicts: (b.conflicts ?? []).map((x) => ({ id: x.id, ia: x.ia, kind: x.kind })) },
        },
        counts: { lines: s.lines.length, devices: s.devices.length, couplers: s.couplers.length, interfaces: s.interfaces.length, telegrams: s.telegrams.last },
        warnings: s.warnings.slice(0, 50).map((w) => ({ id: w.id, code: w.code, message: cut(scrubPaths(enText(w.text, w.params))) })),
      });
    },
    virtual_line_list(args) {
      const target = { product: args.product, mask: args.mask };
      const lines = known(() => control.lines(target));
      return paged('virtual_line_list', lines.map((l) => ({
        id: l.id, medium: l.medium, kind: l.kind, line: l.line, segment: l.segment, domain: l.domain ?? null, couplers: l.couplers, devices: l.devices,
        ...(l.fits !== undefined && { fits: l.fits }), ...(l.reason && { reason: enText(l.reason.text, l.reason.params) }),
      })), args, 'lines');
    },
    virtual_product_list(args) {
      const q = args.search?.toLowerCase();
      const rows = control.products().products
        .filter((p) => (!args.kind || p.kind === args.kind) && (!q || [p.key, p.name, p.orderNumber, p.mask, p.type, p.appId].some((v) => has(v, q))))
        .map((p) => ({
          key: p.key, source: p.source, kind: p.kind, name: cut(p.name, 120), order_number: p.orderNumber ?? null, mask: p.mask, type: p.type, app_id: p.appId ?? null, app_version: p.appVersionText ?? null,
          secure: Boolean(p.secure), ip_medium: Boolean(p.ipMedium), rf_medium: Boolean(p.rfMedium), available: !p.missing,
        }));
      return paged('virtual_product_list', rows, args, 'products');
    },
    virtual_device_list(args) {
      checkLine(args.line);
      const q = args.search?.toLowerCase();
      const rows = control.devices().filter((d) => (!args.kind || d.kind === args.kind)
        && (!args.line || d.bus === args.line || (d.kind === 'coupler' && (d.lines.primary === args.line || d.lines.secondary === args.line))));
      return paged('virtual_device_list', rows.map(row).filter((d) => !q || [d.id, d.ia, d.type, d.product, d.product_name, d.comment].some((v) => has(v, q))), args, 'devices');
    },
    virtual_device_get(args) {
      return { device: detail(resolve(args.device)) };
    },
    virtual_device_tables_get(args) {
      const d = resolve(args.device);
      const t = known(() => control.tables(d.key));
      const coupler = t.kind === 'coupler';
      const table = args.table ?? (coupler ? 'filter' : 'group_addresses');
      if (coupler !== (table === 'filter')) throw new ToolError(coupler ? 'A coupler only has the table "filter".' : 'Only couplers have a filter table.');
      const head = { device: { id: d.id, ia: d.iaText }, table, loaded: Boolean(t.loaded), lsm: t.lsm ?? null };
      let rows = [];
      if (table === 'group_addresses') {
        Object.assign(head, { present: t.addressTable.present, table_address: t.addressTable.ia });
        rows = t.addressTable.entries.map((e) => ({ tsap: e.tsap, ga: e.text }));
      } else if (table === 'associations') rows = (t.associations ?? []).map((a) => ({ index: a.index, tsap: a.tsap, object: a.asap, ga: a.text, unused: a.unused }));
      else if (table === 'group_objects') {
        head.present = Boolean(t.comObjects);
        rows = (t.comObjects ?? []).map((o) => ({ number: o.number, config: o.config, priority: o.priority, size: o.size }));
      } else {
        const f = t.filter;
        Object.assign(head, { present: f.present, filter_type: f.type, effective: f.effective, group_addresses: f.count });
        rows = f.groups.flatMap((g) => g.ranges.map((r) => ({ main: g.main, from: r.fromText, to: r.toText, count: r.count })));
      }
      return paged('virtual_device_tables_get', rows, args, 'entries', head);
    },
    virtual_device_params_get(args) {
      const d = resolve(args.device);
      const lang = args.lang ?? 'en';
      const p = known(() => control.params(d.key, { lang }));
      const head = { device: { id: d.id, ia: d.iaText }, state: p.state, loaded: Boolean(p.loaded), product: p.product ?? null, device_application: p.deviceApp?.text ?? null, product_application: p.productApp?.text ?? null };
      const rows = p.state === 'ok' ? parameterRows(p, d, lang) : null;
      if (!rows) return { ...head, parameters: [], total: 0, next_cursor: null, note: 'The parameters of this device cannot be read (see state).' };
      const q = args.search?.toLowerCase();
      const found = q ? rows.filter((r) => [r.page, r.name, r.text, r.value, r.display].some((v) => has(v, q))) : rows;
      return paged('virtual_device_params_get', found, args, 'parameters', { ...head, unreadable: p.unreadable }, { def: 100, max: 500 });
    },
    virtual_device_write_log_get(args) {
      const d = resolve(args.device);
      const { entries } = known(() => control.writeLog(d.key));
      return paged('virtual_device_write_log_get', [...entries].reverse(), args, 'entries', { device: { id: d.id, ia: d.iaText } }, { def: 50, max: 200 });
    },
    virtual_telegram_list(args) {
      checkLine(args.line);
      const limit = args.limit ?? 100;
      const query = { line: args.line ?? null, limit: Number.MAX_SAFE_INTEGER, kind: args.ga ? 'group' : 'all' };
      let r = control.telegrams({ ...query, since: args.since ?? 0 });
      const all = [...r.items];
      const gap = r.gap;
      while (r.more) { r = control.telegrams({ ...query, since: r.next }); all.push(...r.items); }
      const found = all.filter(matcher(args));
      const items = args.since === undefined ? found.slice(-limit) : found.slice(0, limit);
      const complete = args.since === undefined || items.length === found.length;
      const build = (page) => ({ telegrams: page.items, last_seq: r.last, next_since: complete && page.next_cursor === null ? r.last : page.items.at(-1)?.seq ?? args.since ?? 0, ...(gap && args.since !== undefined && { gap: true }) });
      return fitPage(items.map(publicTelegram), { limit: Math.max(1, limit) }, build, { def: 100, max: 500, source: SOURCES.virtual_telegram_list });
    },
    virtual_telegram_wait(args) {
      checkLine(args.line);
      if (waiting >= WAITERS_MAX) throw new ToolError('Too many calls are waiting for telegrams. Try again later.');
      const match = matcher(args);
      waiting++;
      return new Promise((resolvePromise) => {
        let off = null;
        let timer = null;
        const done = (data) => { timers.clearTimeout(timer); off?.(); off = null; waiting--; resolvePromise(reply(data, 'virtual_telegram_wait')); };
        off = control.onEvent((ev) => {
          if (ev.type !== 'telegram' || !off || !match(ev)) return;
          done({ timed_out: false, telegram: publicTelegram(ev) });
        });
        timer = timers.setTimeout(() => done({ timed_out: true, telegram: null }), (args.timeout_s ?? WAIT_DEFAULT) * 1000);
      });
    },
    virtual_interface_list(args) {
      return paged('virtual_interface_list', control.tunnels().map((t) => ({
        id: t.id, kind: t.kind, ia: t.ia, line: t.line, host: t.host, port: t.port, transport: t.transport, max_apdu: t.maxApdu, tunnels_total: t.total, tunnels_used: t.used,
        slots: t.slots.map((s) => ({ ia: s.ia, free: s.free, channel: s.channel, remote: s.remote, layer: s.layer, transport: s.transport })),
        management_connections: t.mgmt.map((m) => ({ channel: m.channel, remote: m.remote })),
      })), args, 'interfaces');
    },
    virtual_knxip_log_get(args) {
      const log = known(() => control.knxipLog({ router: args.interface ?? null, since: 0, limit: 500 }));
      const rows = log.interfaces.flatMap((i) => i.entries.map((e) => ({
        interface: i.id, n: e.n, time: new Date(e.time).toISOString(), dir: e.dir, proto: e.proto, name: e.name, len: e.len ?? null, info: cut(e.info), ...(e.supported === false && { supported: false }),
        ...(e.note && { note: cut(e.note) }), remote: e.remote ?? null, ...(e.channel !== undefined && { channel: e.channel }),
      }))).sort((a, b) => b.time.localeCompare(a.time) || b.n - a.n);
      return paged('virtual_knxip_log_get', rows, args, 'entries', {}, { def: 100, max: 500 });
    },
    virtual_log_get(args) {
      const rows = control.logEntries().filter((e) => !args.level || e.level === args.level).reverse().map((e) => ({ time: new Date(e.time).toISOString(), level: e.level, message: cut(redactSecretLike(e.message), 1000) }));
      return paged('virtual_log_get', rows, args, 'entries', {}, { def: 100, max: 500 });
    },
  };

  Object.assign(handlers, createWriteTools(control));

  return {
    list: TOOL_DEFS,
    async run(name, args = {}, { token = null } = {}) {
      const def = TOOL_DEFS.find((t) => t.name === name);
      if (!def) throw new McpError(INVALID_PARAMS, `Unknown tool: ${name}`);
      checkArgs(def, args);
      const before = serialScrubber(control);
      try {
        if (name === 'virtual_telegram_wait') return await handlers[name](args);
        const out = await handlers[name](args, token?.id ?? null);
        return reply(before(out), name);
      } catch (e) {
        if (e instanceof ToolError) e.message = redactSecretLike(serialScrubber(control)(before(e.message)));
        throw e;
      }
    },
  };
}
