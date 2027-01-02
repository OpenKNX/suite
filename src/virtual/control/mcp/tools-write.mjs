import { ToolError, createForce, FORCE_PROP } from '../../bridge/server-mcp.mjs';
import { changeGate } from '../../plant/change-gate.mjs';
import { N_, parseGroupAddress } from '../../bridge/editor-core.mjs';
import { FAULTS_LIMITS } from '../../plant/schema.mjs';
import { encodeGroupValue, SUPPORTED_DPTS } from './group-value.mjs';
import { NOTE, cut, str, DEVICE_PROP, LINE_PROP, tool, row, detail, resolveDevice, knownAsync } from './common.mjs';

const FORCE_WHEN = 'If something would be lost that the call does not show, nothing is changed and the answer holds the consequences and force: show them to the user, then call again with the same arguments and force. Otherwise the call runs at once.';
const IA_PROP = { type: 'string', pattern: '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{1,3}$', description: 'Individual address, e.g. "1.1.5".' };
const BUS_PROP = { ...LINE_PROP, pattern: '^[0-9]{1,2}\\.[0-9]{1,2}(#[0-9]{1,2})?$' };
const flag = (description) => ({ type: 'boolean', description });
const int = (minimum, maximum, description) => ({ type: 'integer', minimum, maximum, description });

const hints = (destructive = false, idempotent = false, openWorld = false) => ({ readOnlyHint: false, destructiveHint: destructive, idempotentHint: idempotent, openWorldHint: openWorld });
const def = (annotations, ...spec) => ({ ...tool(...spec), annotations });

export const WRITE_TOOL_DEFS = [
  def(hints(), 'virtual_coupler_create',
    N_('Legt einen Koppler oder IP-Router an.'),
    'Add a coupler or IP router', `Adds a coupler (kind line, area or segment) or an IP router at an individual address; a missing line or segment is created with it. Give product (from virtual_product_list) or mask. medium and domain only for a new line behind a line coupler or a new segment behind a segment coupler. ${NOTE}`, {
    kind: { type: 'string', pattern: '^(line|area|segment|ipRouter)$', description: 'line, area, segment or ipRouter.' },
    ia: IA_PROP, product: str('Product key from virtual_product_list.'), mask: { type: 'string', pattern: '^[0-9a-fA-F]{1,4}$', description: 'Mask version, e.g. "091A".' },
    medium: { type: 'string', pattern: '^(TP|RF)$', description: 'TP or RF.' }, domain: str('RF domain address, 12 hex digits.', 20),
    style: { type: 'string', pattern: '^(legacy|new)$', description: 'legacy or new.' }, coupler_type: str('Start mode of a segment coupler: bridge, repeater or segment.', 20),
    core: int(1, 2, 'IP router: KNXnet/IP core version.'), tunnelling: int(1, 2, 'IP router: tunnelling version.'), tunnels: int(1, 64, 'IP router without product: number of tunnels.'), comment: str('Comment.'),
  }, ['kind', 'ia']),
  def(hints(true), 'virtual_line_delete',
    N_('Löscht eine Linie oder das letzte Segment einer Linie.'),
    'Delete a line or segment', `Deletes a line or the last segment of a line. An empty one is removed at once; one with couplers, devices or interfaces on it (and a main line x.0 with all its lines) only with all its content. ${FORCE_WHEN} ${NOTE}`, { line: BUS_PROP, force: FORCE_PROP }, ['line']),
  def(hints(), 'virtual_device_create',
    N_('Legt ein simuliertes Gerät an.'),
    'Add a device', `Adds a simulated device on a bus. Give product (from virtual_product_list) or mask. Without ia the device is in factory state (15.15.255). preload "loaded" starts it with the application loaded. ${NOTE}`, {
    line: BUS_PROP, ia: IA_PROP, product: str('Product key from virtual_product_list.'), mask: { type: 'string', pattern: '^[0-9a-fA-F]{1,4}$', description: 'Mask version, e.g. "07B0".' },
    preload: { type: 'string', pattern: '^(loaded|factory)$', description: 'loaded or factory (default).' }, comment: str('Comment.'),
  }, ['line']),
  def(hints(false, true), 'virtual_device_update',
    N_('Ändert die physikalische Adresse oder die maximale APDU-Länge eines Geräts.'),
    'Change a device', `Changes exactly one of: the individual address (ia; not for couplers and routers), the maximum APDU length (max_apdu) or back to the default of the mask (default_max_apdu true). ${NOTE}`, {
    device: DEVICE_PROP, ia: IA_PROP, max_apdu: int(15, 254, 'Maximum APDU length of the device.'), default_max_apdu: flag('true: use the default of the mask again.'),
  }, ['device']),
  def(hints(), 'virtual_device_move',
    N_('Verschiebt ein Gerät auf eine andere Linie oder ein anderes Segment.'),
    'Move a device', `Moves a device to another line or segment. Without ia a free address is chosen. Couplers and routers cannot be moved. ${NOTE}`, { device: DEVICE_PROP, line: BUS_PROP, ia: IA_PROP }, ['device', 'line']),
  def(hints(true), 'virtual_device_delete',
    N_('Löscht ein Gerät, einen Koppler oder Router samt Zustand.'),
    'Delete a device', `Deletes a device, coupler or router from the plant together with its state; open tunnels are closed. ${FORCE_WHEN} ${NOTE}`, { device: DEVICE_PROP, force: FORCE_PROP }, ['device']),
  def(hints(false, true), 'virtual_faults_update',
    N_('Stellt simulierte Übertragungsfehler eines Geräts ein.'),
    'Set fault simulation of a device', `Sets the simulated transport faults of a device. The values given replace all faults: what is left out is switched off. off true switches all off. swallow_from and swallow_count belong together: from that data telegram on, so many are lost. ${NOTE}`, {
    device: DEVICE_PROP, swallow_from: int(1, FAULTS_LIMITS.swallowFrom, 'First data telegram that is lost.'), swallow_count: int(1, FAULTS_LIMITS.swallowCount, 'Number of lost telegrams.'),
    disconnect_after: int(0, FAULTS_LIMITS.disconnectAfter, 'Disconnect after so many data telegrams.'), reply_delay_ms: int(1, FAULTS_LIMITS.replyDelayMs, 'Delay of replies in ms.'), off: flag('true: all faults off.'),
  }, ['device']),
  def(hints(false, true), 'virtual_extern_port_update',
    N_('Richtet einen externen Zugang zu einer TP-Linie ein oder ändert ihn.'),
    'Set the external access of a bus', `Creates or changes the external access of a TP bus: a local TCP port (on 127.0.0.1) to which an external KNX stack connects as a participant of this bus. ${NOTE}`, { line: BUS_PROP, port: int(1, 65535, 'TCP port.'), active: flag('Whether the port is open.') }, ['line']),
  def(hints(false, true), 'virtual_prog_mode_update',
    N_('Schaltet den Programmiermodus eines Geräts ein oder aus.'),
    'Programming mode of a device', `Switches the programming mode (programming button) of a simulated device on or off. The device must be powered. ${NOTE}`, { device: DEVICE_PROP, on: flag('true: programming mode on.') }, ['device', 'on']),
  def(hints(false, true), 'virtual_device_power_update',
    N_('Schaltet die Spannung eines Geräts ein oder aus.'),
    'Power of a device', `Switches the power of a simulated device on or off. Off: it is silent. On: volatile state starts again, programmed data stays. ${NOTE}`, { device: DEVICE_PROP, on: flag('true: power on.') }, ['device', 'on']),
  def(hints(), 'virtual_device_restart',
    N_('Startet ein Gerät neu; programmierte Daten bleiben erhalten.'),
    'Restart a device', `Restarts a simulated device; programmed data stays. ${NOTE}`, { device: DEVICE_PROP }, ['device']),
  def(hints(true), 'virtual_device_reset',
    N_('Setzt ein Gerät auf den Werkszustand zurück.'),
    'Reset a device to factory state', `Factory reset of a simulated device: address 15.15.255, application and tables unloaded, keys cleared. Cannot be undone. ${FORCE_WHEN} ${NOTE}`, { device: DEVICE_PROP, force: FORCE_PROP }, ['device']),
  def(hints(), 'virtual_group_write',
    N_('Sendet einen Wert an eine Gruppenadresse auf dem virtuellen Bus.'),
    'Write a group value', `Sends a GroupValue_Write (not secured) onto a virtual bus. Refused while the plant is coupled to the real KNX bus: the real bus is only reachable with the bus tools of the editor. Give either dpt and value (${SUPPORTED_DPTS}; "on"/"off", "21.5", percent for 5.001, scene 1-64, text for 16.x) or raw (hex octets; short true for values up to 6 bit such as 1 bit). See the result with virtual_telegram_list and since. ${NOTE}`, {
    line: BUS_PROP, ga: { type: 'string', pattern: '^[0-9]{1,2}/[0-9]/[0-9]{1,3}$', description: 'Group address, e.g. "1/2/3".' },
    dpt: str('Datapoint type, e.g. "1.001" or "9.001".', 10), value: { type: 'string', maxLength: 100, description: 'Value as text.' },
    raw: str('Value octets in hex, e.g. "0c 1a".', 60), short: flag('Raw value of up to 6 bit in the APCI octet.'),
  }, ['line', 'ga'], 'virtual-bus'),
];

const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);

const unknownLine = (line) => new ToolError(`Unknown line ${JSON.stringify(line)}. Use virtual_line_list.`, { untrusted: true });
const tunnelsOf = (control, d) => control.tunnels().filter((t) => t.ia === d.iaText && t.kind !== 'central').reduce((n, t) => n + t.used, 0);
const behindOf = (control, d) => (d.kind === 'coupler' ? control.devices().filter((x) => x.kind === 'device' && x.bus === d.lines.secondary).map((x) => x.id) : []);

export function deviceWarns(control, d, kind) {
  const lost = tunnelsOf(control, d) > 0 || Boolean(d.loaded);
  return kind === 'reset' ? lost || d.iaText !== '15.15.255' : lost || behindOf(control, d).length > 0;
}

export function lineContent(control, line) {
  const buses = control.lines({ stats: false });
  const bus = buses.find((b) => b.id === line);
  if (!bus) throw unknownLine(line);
  if (bus.line === '0.0') throw new ToolError('The IP backbone 0.0 cannot be removed.');
  const area = bus.segment === 0 && /\.0$/.test(bus.line);
  if (bus.segment > 0 && buses.some((b) => b.line === bus.line && b.segment > bus.segment)) throw new ToolError('Only the last segment of a line can be removed.');
  const prefix = `${bus.line.split('.')[0]}.`;
  const scope = new Set(buses.filter((b) => (bus.segment > 0 ? b.id === line : area ? b.line.startsWith(prefix) : b.line === bus.line)).map((b) => b.id));
  const all = control.devices();
  const couplers = all.filter((d) => d.kind === 'coupler' && (scope.has(d.lines.primary) || scope.has(d.lines.secondary)));
  const devices = all.filter((d) => d.kind === 'device' && scope.has(d.bus));
  const interfaces = control.tunnels().filter((t) => t.kind === 'rfInterface' && scope.has(t.line));
  const ports = control.externPorts().externPorts.filter((x) => scope.has(x.bus));
  const short = (d) => ({ id: d.id, ia: d.iaText, product_name: cut(d.productName, 120), loaded: Boolean(d.loaded) });
  return {
    area,
    keys: [...couplers, ...devices].map((d) => d.key),
    empty: !area && !couplers.length && !devices.length && !interfaces.length && !ports.length,
    preview: {
      line, removed_buses: [...scope], couplers: couplers.map(short), devices: devices.map(short), interfaces: interfaces.map((t) => ({ ia: t.ia, line: t.line })), extern_ports: ports.map((x) => ({ line: x.bus, port: x.port })),
      open_tunnels: couplers.reduce((n, d) => n + tunnelsOf(control, d), 0) + devices.reduce((n, d) => n + tunnelsOf(control, d), 0),
    },
  };
}

export function createWriteTools(control) {
  const force = createForce();
  const mismatch = () => new ToolError('The plant or the content of the device changed while the call was waiting. Nothing was changed; call again without force.');
  async function guardedRun(name, args, tokenId, { preview, keys, warn }, execute) {
    const { force: given, ...rest } = args;
    const stamps = () => JSON.stringify(keys.map((k) => control.contentStamp(k)));
    const seen = stamps();
    const gate = force({ tool: name, given, tokenId, key: JSON.stringify([name, stable(rest), stable(preview), seen]), preview: warn ? preview : null });
    if (gate.answer) return gate.answer;
    const outer = changeGate.getStore();
    let first = true;
    const check = () => { outer?.(); if (first) { first = false; if (stamps() !== seen) throw mismatch(); } };
    try { return await changeGate.run(check, execute); } catch (e) { gate.back(); throw e; }
  }
  const refuseCoupled = () => {
    if (control.coupling().coupled) throw new ToolError('Refused: the virtual plant is coupled to the real KNX bus, so the telegram could reach the real installation. Use the bus tools of the OpenKNX Editor for the real bus, or ask the user to switch KNXnet/IP routing of the virtual plant off.');
  };
  const resolve = (text) => resolveDevice(control, text);
  const done = (d) => ({ device: row(d) });
  const onDevice = async (args, fn) => { const d = resolve(args.device); return done(await knownAsync(() => fn(d.key, d))); };

  return {
    async virtual_coupler_create(args) {
      if (!args.product && !args.mask) throw new ToolError('Give product or mask.');
      const { coupler_type: couplerType, ...spec } = args;
      return done(await knownAsync(() => control.addCoupler({ ...spec, ...(couplerType !== undefined && { couplerType }) })));
    },
    async virtual_line_delete(args, tokenId) {
      const c = lineContent(control, args.line);
      const execute = async () => {
        const r = await knownAsync(() => control.removeLine(args.line, { recursive: !c.empty }));
        return { removed: true, line: r.line, removed_buses: r.removed, couplers: c.preview.couplers.map((d) => d.id), devices: c.preview.devices.map((d) => d.id), ...(r.disconnected && { closed_tunnels: r.disconnected }) };
      };
      return guardedRun('virtual_line_delete', args, tokenId, { ...c, warn: !c.empty }, execute);
    },
    async virtual_device_create(args) {
      if (!args.product && !args.mask) throw new ToolError('Give product or mask.');
      const [line, segment] = args.line.split('#');
      return done(await knownAsync(() => control.addDevice({ ...args, line, ...(segment && Number(segment) && { segment: Number(segment) }) })));
    },
    async virtual_device_update(args) {
      const changes = [args.ia !== undefined, args.max_apdu !== undefined, args.default_max_apdu === true].filter(Boolean).length;
      if (changes !== 1) throw new ToolError('Give exactly one of ia, max_apdu or default_max_apdu.');
      return onDevice(args, (key) => (args.ia !== undefined ? control.changeIa(key, args.ia) : control.changeMaxApdu(key, { maxApdu: args.max_apdu ?? null })));
    },
    async virtual_device_move(args) {
      return onDevice(args, (key) => control.move(key, { line: args.line, ia: args.ia }));
    },
    async virtual_device_delete(args, tokenId) {
      const d = resolve(args.device);
      const behind = behindOf(control, d);
      const open = tunnelsOf(control, d);
      const preview = { device: row(d), open_tunnels: open, ...(d.kind === 'coupler' && { disconnected_line: d.lines.secondary, devices_behind: behind }) };
      return guardedRun('virtual_device_delete', args, tokenId, { preview, keys: [d.key], warn: deviceWarns(control, d, 'remove') }, async () => {
        await knownAsync(() => control.removeDevice(d.key));
        return { removed: true, device: { id: d.id, ia: d.iaText }, ...(open && { closed_tunnels: open }) };
      });
    },
    async virtual_faults_update(args) {
      const d = resolve(args.device);
      const { swallow_from: from, swallow_count: count, disconnect_after: disconnectAfter, reply_delay_ms: replyDelayMs } = args;
      if ((from === undefined) !== (count === undefined)) throw new ToolError('swallow_from and swallow_count belong together.');
      const faults = { ...(from !== undefined && { swallow: { from, count } }), ...(disconnectAfter !== undefined && { disconnectAfter }), ...(replyDelayMs !== undefined && { replyDelayMs }) };
      const any = Object.keys(faults).length > 0;
      if (any === (args.off === true)) throw new ToolError('Give either fault values or off true.');
      return { device: detail(await knownAsync(() => control.changeFaults(d.key, { faults: any ? faults : null }))) };
    },
    async virtual_extern_port_update(args) {
      if (args.port === undefined && args.active === undefined) throw new ToolError('Give port or active.');
      const x = await knownAsync(() => control.setExternPort(args.line, { port: args.port, active: args.active }));
      return { extern_port: { line: x.bus, port: x.port, active: Boolean(x.active), listening: Boolean(x.listening), error: x.error ?? null, connections: x.connections.length } };
    },
    async virtual_prog_mode_update(args) {
      return onDevice(args, (key, d) => {
        if (!d.powered) throw new ToolError('The device is switched off. Switch it on with virtual_device_power_update first.');
        return Boolean(d.progMode) === args.on ? d : control.progButton(key);
      });
    },
    async virtual_device_power_update(args) {
      return onDevice(args, (key) => control.power(key, args.on));
    },
    async virtual_device_restart(args) {
      return onDevice(args, (key) => control.restart(key));
    },
    async virtual_device_reset(args, tokenId) {
      const d = resolve(args.device);
      const open = tunnelsOf(control, d);
      const preview = { device: detail(d), open_tunnels: open };
      return guardedRun('virtual_device_reset', args, tokenId, { preview, keys: [d.key], warn: deviceWarns(control, d, 'reset') }, async () => done(await knownAsync(() => control.factoryReset(d.key))));
    },
    async virtual_group_write(args) {
      const dst = parseGroupAddress(args.ga);
      if (!dst) throw new ToolError(`Invalid group address ${JSON.stringify(args.ga)}.`);
      const value = encodeGroupValue(args);
      if (!control.lineIds().has(args.line)) throw unknownLine(args.line);
      refuseCoupled();
      const r = await knownAsync(() => control.groupWrite(args.line, { dst, ...value }, { before: refuseCoupled }));
      return { sent: true, line: args.line, ga: args.ga, raw: value.data.map((x) => x.toString(16).padStart(2, '0')).join(' '), source_address: r.source, since: r.since };
    },
  };
}
