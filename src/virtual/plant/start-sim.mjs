import { iaText, KNXIP_PORT, KNXIP_MULTICAST } from '../bridge/editor-core.mjs';
import { startEndpoint, serialBytes, macBytes } from '../knxip/endpoint.mjs';
import { buildTopology, routerTunnelIas, BACKBONE } from '../bus/topology.mjs';
import { parseIa } from '../bus/addresses.mjs';
import { buildDevice } from './legacy-config.mjs';
import { startSearchListener, blockedBy, joinable } from '../knxip/search-listener.mjs';
import { startRoutingCoupling } from '../knxip/routing-coupling.mjs';
import { routingDomain } from '../knxip/secure-routing.mjs';
import { serviceFamilies } from '../knxip/families.mjs';
import { netmaskOf } from '../knxip/netmask.mjs';

export { lanAddress, serviceNameOf } from '../knxip/endpoint.mjs';
export { blockedBy };
export { formatLogLine } from '../knxip/frame-info.mjs';

export const routerName = (ia) => `OpenKNX Virtual Router ${iaText(ia)}`.slice(0, 30);
export const rfInterfaceName = (ia) => `OpenKNX Virtual RF ${iaText(ia)}`.slice(0, 30);
export const ipDeviceName = (dev) => `OpenKNX Virtual IP ${iaText(dev.ia)}`.slice(0, 30);

const hex4 = (n) => n.toString(16).padStart(4, '0');
const noSearch = () => ({ joined: false, reason: 'off', stop: async () => {} });

function hubOf(topo, options) {
  let stopped = false;
  return {
    central: false, get host() { return this.routers?.[0]?.host ?? options.host ?? '127.0.0.1'; }, port: null, advertise: options.advertise ?? null, name: options.name ?? '', tunnelIas: [], line: null, devices: [], faults: {}, ipLog: [],
    channels: () => [], slots: () => [], ipFrames: () => [], disconnectAll: async () => {}, answerSearch: () => false,
    async stop() { if (stopped) return; stopped = true; topo.stop(); },
  };
}

export async function startSim(options = {}) {
  const topo = buildTopology(options, { buildDevice: (d, o) => buildDevice(d, { resolveApp: options.resolveApp, ...o }) });
  const { line, lineBase, ifaceIa, tunnelIas, tunnelLine, buses, couplers, busOf } = topo;

  const searchBase = options.multicastSearch && options.multicastSearch !== true ? options.multicastSearch : {};
  let searchOpt = options.multicastSearch ? searchBase : null;
  const searchPort = searchOpt?.port ?? KNXIP_PORT;
  const shares = (p) => !!searchOpt && p === searchPort;
  const logOf = (label) => (options.onIpLog ? (entry) => options.onIpLog(entry, label) : undefined);
  const mainOptions = options.central === false ? { ...options, host: '127.0.0.1', port: 0, advertise: undefined, onIpLog: logOf('central interface') } : { ...options, reuseAddr: shares(options.port), onIpLog: logOf('central interface') };
  let centralIa = ifaceIa;
  const main = options.noCentral ? hubOf(topo, options) : await startEndpoint(mainOptions, topo, {
    families: () => serviceFamilies(options.ipServices), name: options.name ?? 'OpenKNX Simulator', line, lineBase, ifaceIa: () => centralIa, tunnelIas,
    setIfaceIa: (v) => { centralIa = v & 0xffff; }, setTunnelIas: (list) => { tunnelIas.splice(0, tunnelIas.length, ...list.map((v) => v & 0xffff)); }, serial: serialBytes(options.serial ?? '00FA:53494D01'), mac: macBytes(options.mac ?? '02:00:53:49:4D:01'),
    programmingMode: options.programmingMode ?? false, owner: true, secure: options.secureIp ?? null,
  });
  Object.assign(main, {
    lines: Object.fromEntries(buses), couplers, tunnelLine: line ? tunnelLine : null, logs: Object.fromEntries([...buses].map(([n, l]) => [n, l.log])),
    allDevices: () => [...new Set([...buses.values()].flatMap((l) => l.devices))],
    routers: [], ipDevices: [], rfInterfaces: [],
  });

  const setCurrentIp = (dev, endpoint) => {
    const octets = String(endpoint.advertise ?? '').split('.').map(Number);
    if (octets.length === 4 && octets.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)) dev.ipObject?.setCurrent({ ip: octets, mask: netmaskOf(endpoint.advertise, { networkInterfaces: options.networkInterfaces ?? undefined }) ?? [255, 255, 255, 0], gateway: [0, 0, 0, 0] });
  };
  const ipConfigOf = (dev) => () => {
    const raw = (pid) => dev.coupler?.stored?.(pid) ?? dev.ipObject?.stored?.(pid);
    const four = (pid, def) => { const b = raw(pid); return b && b.length >= 4 ? [...b.subarray(0, 4)] : def; };
    const cur = dev.ipObject?.current?.();
    const method = raw(55)?.[0];
    return {
      ...(raw(51) ? { projectId: [...raw(51).subarray(0, 2)] } : {}), ...(method !== undefined ? { method } : {}),
      ip: four(60, [0, 0, 0, 0]), mask: four(61, [0, 0, 0, 0]), gateway: four(62, [0, 0, 0, 0]), multicast: four(66, [224, 0, 23, 12]),
      ...(cur ? { currentMethod: cur.method, currentMask: cur.mask.some(Boolean) ? cur.mask : [255, 255, 255, 0], currentGateway: cur.gateway } : {}),
    };
  };
  const stopMain = main.stop;
  const endpointsOf = () => [...main.routers, ...main.ipDevices, ...main.rfInterfaces];
  main.endpoints = endpointsOf;
  main.stop = async () => { for (const r of endpointsOf()) await r.sim.stop(); await stopMain(); };
  let index = 0;
  const ROUTING_FAMILY_VERSION = Object.freeze({ router: 1, ipDevice: 0 });
  const ipServicesOf = (dev, eo, kind) => {
    const s = { ...dev.profile?.ipServices, ...(eo.core ? { core: eo.core } : {}), ...(eo.tunnelling ? { tunnelling: eo.tunnelling } : {}) };
    return { ...s, routing: main.coupling ? ROUTING_FAMILY_VERSION[kind] : 0 };
  };
  async function startRouter(c) {
    {
      const e = c.spec.endpoint;
      if (e === false || !(e || c.kind === 'ipRouter' || (c.kind === 'segment' && c.dev.mask === 0x091a))) return;
      const eo = typeof e === 'object' ? e : {};
      const dev = c.dev;
      const wanted = eo.tunnels ?? c.spec.tunnels;
      const defaults = () => (Array.isArray(wanted) ? wanted.map(parseIa) : routerTunnelIas(dev.ia, wanted ?? 4));
      const cur = { seen: -1, extra: [] };
      const tunnelList = () => {
        if (cur.seen !== dev.restarts) { cur.seen = dev.restarts; cur.extra = dev.coupler.additionalAddresses(); }
        return cur.extra.length ? cur.extra : defaults();
      };
      tunnelList();
      const n = index++;
      const mac = macBytes(eo.mac ?? `02:00:5A:${n.toString(16).padStart(2, '0')}:${hex4(dev.ia).replace(/(..)(..)/, '$1:$2')}`);
      const wantPort = n === 0 && options.routerPort ? options.routerPort : eo.port || 0;
      let sim;
      try { sim = await startEndpoint({ host: options.host, advertise: options.advertise, port: wantPort, reuseAddr: shares(wantPort), maxApdu: eo.maxApdu ?? options.maxApdu, mgmtConnections: options.mgmtConnections, heartbeatTimeoutMs: options.heartbeatTimeoutMs,
        ackTimeoutMs: options.ackTimeoutMs, mgmtAckTimeoutMs: options.mgmtAckTimeoutMs, mgmt: eo.mgmt ?? options.mgmt, faults: eo.faults, onIpLog: logOf(`IP router ${iaText(dev.ia)}`), tcpIdleMs: options.tcpIdleMs, tcpConnections: options.tcpConnections,
        secureAuthTimeoutMs: options.secureAuthTimeoutMs, secureIdleTimeoutMs: options.secureIdleTimeoutMs, secureSessions: options.secureSessions }, topo, {
        families: () => serviceFamilies(ipServicesOf(dev, eo, 'router')), medium: 0x02, busmonitor: false, ipConfig: ipConfigOf(dev), mask: () => dev.mask, busConnected: () => dev.powered, name: () => dev.coupler?.friendlyName?.() ?? eo.name ?? routerName(dev.ia), line: busOf(c.secondary), lineBase: () => dev.ia & 0xff00, ifaceIa: () => dev.ia, tunnelIas: tunnelList,
        serial: dev.serialBytes, mac, programmingMode: () => dev.snapshot().progMode, owner: false, secure: () => dev.ipSecure ?? null, localDevice: dev,
      }); } catch (e) {
        if (e && typeof e === 'object') e.endpoint = { kind: 'ipRouter', ia: iaText(dev.ia), serial: dev.serial, host: options.host ?? '127.0.0.1', port: wantPort };
        throw e;
      }
      dev.ipObject?.setMac(mac);
      setCurrentIp(dev, sim);
      dev.restartHooks.push(({ power = false } = {}) => { sim.disconnectAll({ drain: !power }); });
      c.router = { dev, get host() { return sim.host; }, get port() { return sim.port; }, get advertise() { return sim.advertise; }, sim, primary: c.primary, secondary: c.secondary, get ia() { return dev.ia; }, get tunnelIas() { return sim.tunnelIas; } };
      main.routers.push(c.router);
    }
  }
  async function startIpDevice(spec) {
    const dev = spec.dummy;
    const eo = spec.endpoint ?? {};
    const ias = (spec.tunnels ?? []).map((x) => (typeof x === 'string' ? parseIa(x) : x));
    const tunnelState = { seen: -1, extra: [] };
    const tunnelList = () => {
      if (tunnelState.seen !== dev.restarts) { tunnelState.seen = dev.restarts; tunnelState.extra = dev.ipObject?.additionalAddresses() ?? []; }
      return tunnelState.extra.length ? tunnelState.extra : ias;
    };
    tunnelList();
    const n = index++;
    const wantPort = eo.port || 0;
    const mac = macBytes(eo.mac ?? `02:00:5A:${(0x80 + n).toString(16).padStart(2, '0')}:${hex4(dev.ia).replace(/(..)(..)/, '$1:$2')}`);
    let sim;
    try { sim = await startEndpoint({ host: options.host, advertise: options.advertise, port: wantPort, reuseAddr: shares(wantPort), maxApdu: eo.maxApdu ?? options.maxApdu, mgmtConnections: options.mgmtConnections, heartbeatTimeoutMs: options.heartbeatTimeoutMs,
      ackTimeoutMs: options.ackTimeoutMs, mgmtAckTimeoutMs: options.mgmtAckTimeoutMs, mgmt: eo.mgmt ?? options.mgmt, faults: eo.faults, onIpLog: logOf(`IP device ${iaText(dev.ia)}`), tcpIdleMs: options.tcpIdleMs, tcpConnections: options.tcpConnections,
        secureAuthTimeoutMs: options.secureAuthTimeoutMs, secureIdleTimeoutMs: options.secureIdleTimeoutMs, secureSessions: options.secureSessions }, topo, {
      families: () => serviceFamilies(ipServicesOf(dev, eo, 'ipDevice')), medium: 0x20, ipConfig: ipConfigOf(dev), mask: () => dev.mask, busConnected: () => dev.powered, name: () => dev.ipObject?.friendlyName() ?? eo.name ?? ipDeviceName(dev), line: busOf(BACKBONE), lineDomain: () => dev.routingDomain(), lineBase: () => 0, ifaceIa: () => dev.ia, tunnelIas: tunnelList,
      serial: dev.serialBytes, mac, programmingMode: () => dev.snapshot().progMode, owner: false, secure: () => dev.ipSecure ?? null, localDevice: dev,
    }); } catch (e) {
      if (e && typeof e === 'object') e.endpoint = { kind: 'ipDevice', ia: iaText(dev.ia), serial: dev.serial, host: options.host ?? '127.0.0.1', port: wantPort };
      throw e;
    }
    dev.ipObject?.setMac(mac);
    setCurrentIp(dev, sim);
    dev.restartHooks.push(({ power = false } = {}) => { sim.disconnectAll({ drain: !power }); });
    const entry = { dev, kind: 'ipDevice', get host() { return sim.host; }, get port() { return sim.port; }, get advertise() { return sim.advertise; }, sim, get ia() { return dev.ia; }, get tunnelIas() { return sim.tunnelIas; } };
    main.ipDevices.push(entry);
    return entry;
  }
  async function startRfInterface(spec) {
    const { iface } = spec;
    const eo = spec.endpoint ?? {};
    const bus = busOf(spec.bus);
    if (bus.medium !== 'RF') throw new RangeError(`RF interface ${iaText(iface.ia())}: bus ${spec.bus} is not RF`);
    const n = index++;
    const wantPort = eo.port || 0;
    const mac = macBytes(eo.mac ?? `02:00:5A:${(0xc0 + n).toString(16).padStart(2, '0')}:${hex4(iface.ia()).replace(/(..)(..)/, '$1:$2')}`);
    let sim;
    try { sim = await startEndpoint({ host: options.host, advertise: options.advertise, port: wantPort, reuseAddr: shares(wantPort), maxApdu: spec.maxApdu ?? 238, mgmtConnections: options.mgmtConnections, heartbeatTimeoutMs: options.heartbeatTimeoutMs,
      ackTimeoutMs: options.ackTimeoutMs, mgmtAckTimeoutMs: options.mgmtAckTimeoutMs, faults: eo.faults, onIpLog: logOf(`RF interface ${iaText(iface.ia())}`), tcpIdleMs: options.tcpIdleMs, tcpConnections: options.tcpConnections,
      secureAuthTimeoutMs: options.secureAuthTimeoutMs, secureIdleTimeoutMs: options.secureIdleTimeoutMs, secureSessions: options.secureSessions }, topo, {
      families: () => serviceFamilies({ ...(eo.core ? { core: eo.core } : {}), ...(eo.tunnelling ? { tunnelling: eo.tunnelling } : {}) }), name: () => spec.name ?? rfInterfaceName(iface.ia()), line: bus, lineBase: () => iface.ia() & 0xff00,
      ifaceIa: () => iface.ia(), tunnelIas: () => iface.tunnelIas(), serial: iface.serialBytes, mac, programmingMode: false, owner: false,
      rf: { cell: iface.cell ?? null, doa: () => iface.doa(), setDoa: (b) => iface.setDoa(b), setIa: (v) => iface.setIa(v), serverIa: () => iface.serverIa(), setServerIa: (v) => iface.setServerIa(v), setTunnelIas: (l) => iface.setTunnelIas(l) },
    }); } catch (e) {
      if (e && typeof e === 'object') e.endpoint = { kind: 'rfInterface', ia: iaText(iface.ia()), serial: iface.serial, host: options.host ?? '127.0.0.1', port: wantPort };
      throw e;
    }
    const entry = { kind: 'rfInterface', id: iface.id, iface, bus: spec.bus, get host() { return sim.host; }, get port() { return sim.port; }, get advertise() { return sim.advertise; }, sim, get ia() { return iface.ia(); }, get tunnelIas() { return sim.tunnelIas; } };
    main.rfInterfaces.push(entry);
    return entry;
  }
  try {
    for (const c of couplers) await startRouter(c);
    for (const spec of options.ipDevices ?? []) await startIpDevice(spec);
    for (const spec of options.rfInterfaces ?? []) await startRfInterface(spec);
  } catch (e) { await main.stop(); throw e; }
  const startSearch = (iface) => startSearchListener({ interface: iface, port: searchPort, group: searchOpt.group, createSocket: searchOpt.createSocket, env: searchOpt.env, endpoints: () => [...(options.noCentral ? [] : [main]), ...endpointsOf().map((r) => r.sim)] });
  const syncLines = () => { for (const [n, l] of buses) if (!(n in main.lines)) { main.lines[n] = l; main.logs[n] = l.log; } };
  main.busOf = (n) => { const b = busOf(n); syncLines(); return b; };
  main.addCoupler = async (spec) => {
    const entry = topo.addCoupler(spec);
    syncLines();
    try { await startRouter(entry); } catch (e) { topo.removeCoupler(entry); throw e; }
    return entry;
  };
  main.removeCoupler = async (entry) => {
    let disconnected = 0;
    const r = entry.router;
    if (r) {
      disconnected = r.sim.channels().length;
      await r.sim.disconnectAll();
      await r.sim.stop();
      const i = main.routers.indexOf(r);
      if (i >= 0) main.routers.splice(i, 1);
      entry.router = null;
    }
    topo.removeCoupler(entry);
    return disconnected;
  };
  main.removeBus = (n) => { const ok = topo.removeBus(n); delete main.lines[n]; delete main.logs[n]; return ok; };
  main.addIpDevice = (spec) => startIpDevice(spec);
  main.removeIpDevice = async (dev) => {
    const i = main.ipDevices.findIndex((x) => x.dev === dev);
    if (i < 0) return 0;
    const entry = main.ipDevices[i];
    const disconnected = entry.sim.channels().length;
    await entry.sim.disconnectAll();
    await entry.sim.stop();
    main.ipDevices.splice(i, 1);
    return disconnected;
  };
  main.removeRfInterface = async (iface) => {
    const i = main.rfInterfaces.findIndex((x) => x.iface === iface);
    if (i < 0) return 0;
    const entry = main.rfInterfaces[i];
    const disconnected = entry.sim.channels().length;
    await entry.sim.disconnectAll();
    await entry.sim.stop();
    main.rfInterfaces.splice(i, 1);
    return disconnected;
  };
  main.search = noSearch();
  if (searchOpt) main.search = await startSearch(searchOpt.interface ?? options.host);
  const stopAll = main.stop;
  main.stop = async () => {
    await main.stopCoupling('stopped'); await main.search.stop(); await stopAll();
  };

  const couplingOpt = options.routingCoupling ?? {};
  const couplingListeners = new Set();
  main.coupling = null;
  let sendLimitOn = options.sendLimit !== false;
  Object.defineProperty(main, 'sendLimit', { get: () => sendLimitOn, enumerable: true, configurable: true });
  let couplingError = null;
  const keyring = options.keyring ?? null;
  const legacyHex = typeof options.backboneKey === 'string' && /^[0-9A-Fa-f]{32}$/.test(options.backboneKey) ? options.backboneKey.toUpperCase() : null;
  const keyringTtlMs = Number.isFinite(options.keyringTtlMs) ? Math.max(0, options.keyringTtlMs) : 2000;
  let keyringRead = { at: -Infinity, key: null };
  let bridgeSig;
  function keyringKey() {
    const t = Date.now();
    if (t - keyringRead.at < keyringTtlMs) return keyringRead.key;
    let k = null;
    try { k = keyring?.backboneKey?.() ?? null; } catch { k = null; }
    keyringRead = { at: t, key: k?.length === 16 ? Uint8Array.from(k) : null };
    return keyringRead.key;
  }
  function bridgeKey() {
    const k = keyringKey();
    const b = k ? { key: k, source: 'keyring' } : legacyHex ? { key: Uint8Array.from(Buffer.from(legacyHex, 'hex')), source: 'plant' } : null;
    const sig = b ? `${b.source}:${Buffer.from(b.key).toString('hex')}` : '';
    if (bridgeSig !== undefined && sig !== bridgeSig) queueMicrotask(() => emitCoupling('backboneKey'));
    bridgeSig = sig;
    return b;
  }
  const backboneKeyBytes = () => bridgeKey()?.key ?? null;
  Object.defineProperty(main, 'backboneKeySet', { get: () => !!bridgeKey(), enumerable: true, configurable: true });
  const mcMemory = new Map();
  const mcNow = () => (couplingOpt.now ?? Date.now)();
  const mcGroup = () => couplingOpt.group ?? KNXIP_MULTICAST;
  const mcConfigsOf = (id) => [...main.routers.filter((r) => r.primary === BACKBONE), ...main.ipDevices].map((e) => e.dev.ipSecure)
    .filter((cfg) => { try { return !!cfg && routingDomain(cfg, mcGroup()) === id; } catch { return false; } });
  const mcTimers = {
    get(id) {
      const mem = mcMemory.get(id) ?? null;
      const stored = Math.max(0, ...mcConfigsOf(id).map((c) => c.resumeMcTimer?.() ?? 0));
      const memNow = mem ? mem.value + Math.max(0, mcNow() - (mem.at ?? mcNow())) : 0;
      if (mem && memNow >= stored) return mem;
      return stored > 0 ? { value: stored, at: mcNow() } : mem;
    },
    set(id, saved) {
      mcMemory.set(id, saved);
      for (const c of mcConfigsOf(id)) c.storeMcTimer?.(Math.floor(saved.value));
    },
    has: (id) => mcMemory.has(id),
    delete: (id) => mcMemory.delete(id),
    persist(id, value) {
      const v = Math.floor(value);
      for (const c of mcConfigsOf(id)) if (c.mustPersistMcTimer?.(v)) c.storeMcTimer(v);
    },
  };
  const couplingParticipants = () => {
    const iaOf = (e) => new Set([e.ia, ...(Array.isArray(e.tunnelIas) ? e.tunnelIas : [])]);
    const hooks = (dev) => ({
      onOverflowToIp: () => dev.ipObject?.count('overflowToIp'),
      onOverflowToKnx: () => dev.ipObject?.count('overflowToKnx'),
      onTransmitToIp: () => dev.ipObject?.count('transmitToIp'),
    });
    const twOf = (dev) => { const b = dev.coupler?.stored?.(78); return b ? (b[0] << 8) | b[1] : 100; };
    const secureOf = (dev) => ({ secure: () => dev.ipSecure ?? null, serial: () => dev.serialBytes });
    return [
      ...main.routers.filter((r) => r.primary === BACKBONE).map((r) => ({ id: `router:${r.dev.serial}`, kind: 'ipRouter', owns: (f, meta) => meta?.by === r.dev || (!(meta && 'by' in meta) && iaOf(r).has(f.src)), tw: () => twOf(r.dev), ...hooks(r.dev), ...secureOf(r.dev) })),
      ...main.ipDevices.map((e) => ({ id: `ipDevice:${e.dev.serial}`, kind: 'ipDevice', owns: (f, meta) => !(meta && 'by' in meta) && iaOf(e).has(f.src), tw: () => twOf(e.dev), ...hooks(e.dev), ...secureOf(e.dev) })),
    ];
  };
  const participants = () => ({
    routers: main.routers.filter((r) => r.primary === BACKBONE).length,
    couplers: couplers.filter((c) => !c.router && (c.primary === BACKBONE || c.secondary === BACKBONE)).length,
    ipDevices: main.ipDevices.length,
  });
  const couplingCard = () => couplingOpt.interface ?? main.routers[0]?.host ?? main.ipDevices[0]?.host ?? options.host ?? null;
  const blockedEnv = () => (couplingOpt.createSocket?.fake === true ? null : blockedBy(couplingOpt.env ?? process.env));
  const isolatedReason = () => (options.isolated ? 'option' : blockedEnv() ? 'tests' : !joinable(couplingCard()) ? 'interface' : couplingError ? 'error' : null);
  const emitCoupling = (reason = null) => { for (const fn of [...couplingListeners]) { try { fn(main.couplingInfo(), reason); } catch { } } };
  main.couplingInfo = () => {
    const c = main.coupling;
    const reason = c ? null : isolatedReason();
    return {
      coupled: !!c, reason, env: reason === 'tests' ? blockedEnv() : null, error: reason === 'error' ? couplingError : null,
      interface: c?.interface ?? null, group: c?.group ?? couplingOpt.group ?? KNXIP_MULTICAST, port: c?.port ?? couplingOpt.port ?? KNXIP_PORT, since: c?.since ?? null,
      stats: c?.stats() ?? null, card: couplingCard(), usable: joinable(couplingCard()), participants: participants(), sendLimit: sendLimitOn, backboneKey: !!backboneKeyBytes(), backboneKeySource: bridgeKey()?.source ?? null,
    };
  };
  const keyringState = () => {
    if (!keyring) return 'none';
    let st;
    try { st = keyring.state(); } catch { return 'error'; }
    if (!st?.exists) return 'missing';
    if (st.damaged) return 'damaged';
    if (st.locked) return 'locked';
    return st.backbone?.hasKey ? 'key' : 'noKey';
  };
  const keyringProtected = () => { try { return !!keyring?.state?.().protected; } catch { return false; } };
  const backboneDomains = () => [...main.routers.filter((r) => r.primary === BACKBONE).map((r) => [r, 'ipRouter']), ...main.ipDevices.map((e) => [e, 'ipDevice'])].map(([e, kind]) => {
    let domain = null;
    try { const c = e.dev.ipSecure; domain = c?.routingSecured?.() ? routingDomain(c, mcGroup()) : null; } catch { domain = null; }
    return { e, kind, domain };
  });
  main.backboneInfo = () => {
    const b = bridgeKey();
    const list = backboneDomains();
    const secured = list.filter((x) => x.domain).length;
    const mine = b ? routingDomain({ routingSecured: () => true, backboneKey: () => b.key }, mcGroup()) : null;
    return { keySet: !!b, source: b?.source ?? (secured ? 'participants' : null), keyring: keyringState(), protected: keyringProtected(), secured, unused: !!b && !list.some((x) => x.domain === mine) };
  };
  const rereadKey = () => { keyringRead = { at: -Infinity, key: null }; const before = bridgeSig; bridgeKey(); try { main.coupling?.refresh?.(); } catch { } if (bridgeSig === before || before === undefined) queueMicrotask(() => emitCoupling('keyring')); };
  main.keyringUnlock = keyring ? (password) => { keyring.unlock(password); rereadKey(); } : null;
  main.keyringLock = keyring ? () => { keyring.lock(); rereadKey(); } : null;
  main.backboneConflicts = () => {
    const bytes = backboneKeyBytes();
    if (!bytes) return [];
    const mine = routingDomain({ routingSecured: () => true, backboneKey: () => bytes }, mcGroup());
    return backboneDomains().filter((x) => x.domain && x.domain !== mine).map((x) => ({ dev: x.e.dev, kind: x.kind, ia: x.e.ia }));
  };
  main.setSendLimit = (on) => {
    const next = on !== false;
    if (next === sendLimitOn) return sendLimitOn;
    sendLimitOn = next;
    emitCoupling('sendLimit');
    return sendLimitOn;
  };
  main.persistNow = () => { main.coupling?.saveTimers?.(); };
  main.onCoupling = (fn) => { couplingListeners.add(fn); return () => couplingListeners.delete(fn); };
  main.stopCoupling = async (reason = 'stopped') => {
    const c = main.coupling;
    if (!c) return false;
    main.coupling = null;
    await c.stop();
    emitCoupling(reason);
    return true;
  };
  main.startCoupling = async (reason = null) => {
    await main.stopCoupling(reason ?? 'rebind');
    couplingError = null;
    if (!isolatedReason()) {
      const c = await startRoutingCoupling({
        ...couplingOpt, interface: couplingCard(), bus: topo.busOf(BACKBONE), participants: couplingParticipants, sendLimit: () => sendLimitOn, backboneKey: backboneKeyBytes, mcTimers,
        onLog: (entry) => { options.onIpLog?.(entry, `Routing ${KNXIP_MULTICAST}`); },
      });
      if (c.coupled) main.coupling = c; else if (c.reason === 'error') couplingError = c.error;
    }
    emitCoupling(reason);
    return main.couplingInfo();
  };

  main.rebindAll = async ({ host: nextHost, advertise, multicast, searchInterface } = {}) => {
    const wasSearch = searchOpt;
    const prevInterface = main.search.interface ?? searchOpt?.interface ?? options.host;
    const want = multicast ?? !!searchOpt;
    searchOpt = want ? searchBase : null;
    const eps = [...(options.central === false || options.noCentral ? [] : [main]), ...endpointsOf().map((r) => r.sim)];
    const before = eps.map((e) => ({ e, host: e.host, advertise: e.advertise, reuseAddr: !!wasSearch && e.port === searchPort }));
    await main.search.stop();
    let disconnected = 0;
    const done = [];
    try {
      for (const e of eps) { disconnected += await e.rebind({ host: nextHost, advertise, reuseAddr: want && e.port === searchPort }); done.push(e); }
    } catch (err) {
      for (const e of done) { const b = before.find((x) => x.e === e); try { await e.rebind({ host: b.host, advertise: b.advertise, reuseAddr: b.reuseAddr }); } catch { } }
      searchOpt = wasSearch;
      main.search = wasSearch ? await startSearch(prevInterface) : noSearch();
      throw err;
    }
    main.search = searchOpt ? await startSearch(searchInterface ?? searchOpt.interface ?? nextHost) : noSearch();
    for (const e of endpointsOf()) setCurrentIp(e.dev, e.sim);
    const wasCoupled = !!main.coupling;
    await main.startCoupling('rebind');
    return { disconnected, search: main.search, coupled: !!main.coupling, uncoupled: wasCoupled && !main.coupling };
  };
  await main.startCoupling(null);
  return main;
}
