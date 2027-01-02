import { iaText, isTunnel, hasRouting, routingInterfaces, routingSecuredBySearch, FAMILY } from '../../../shared/core/knxip.js';

const secured = (d) => d.secure === true || (d.secured ?? []).some((f) => f.id === FAMILY.TUNNELLING && f.version > 0);
const iaOf = (v) => (typeof v === 'number' ? iaText(v) : typeof v === 'string' ? v : null);

export function connectionRows({ monitor = null, connections = null, hub = null } = {}) {
  monitor?.needUsb?.();
  const state = monitor?.state() ?? {};
  const result = state.result ?? {};
  const rows = [];
  for (const d of result.devices ?? []) {
    if (!d.control) continue;
    const address = iaOf(d.individualAddress);
    rows.push({
      id: `tunnel:${d.control.ip}:${d.control.port}`, type: d.connection ? 'own_tunnel' : hasRouting(d) ? 'router' : isTunnel(d) ? 'interface' : 'device', name: d.connection?.name || d.name || '', ip: d.control.ip, port: d.control.port,
      ...(address && { individual_address: address }), secure: d.unreachable ? null : secured(d), routing: hasRouting(d), configured: !!d.connection, reachable: !d.unreachable,
    });
  }
  for (const c of connections?.list() ?? []) {
    const id = `tunnel:${c.ip}:${c.port}`;
    if (!rows.some((r) => r.id === id)) rows.push({ id, type: 'own_tunnel', name: c.name ?? '', ip: c.ip, port: c.port, secure: null, configured: true, reachable: null });
  }
  if ((result.devices ?? []).some(hasRouting)) {
    for (const i of routingInterfaces(result)) rows.push({ id: `routing:${i.name}`, type: 'routing', name: i.name, ip: i.address, secure: routingSecuredBySearch(result, i) });
  }
  for (const u of state.usb?.devices ?? []) rows.push({ id: `usb:${u.id}`, type: 'usb', name: u.name ?? '', secure: false });
  const held = (hub?.entries() ?? []).filter((e) => e.state === 'open' || e.state === 'opening');
  return rows.map((r) => {
    const users = [...new Set(held.filter((e) => e.key === r.id).map((e) => (e.busmon ? 'busmonitor' : 'link')))];
    return { ...r, in_use: users.length > 0, ...(users.length && { used_by: users }) };
  });
}
