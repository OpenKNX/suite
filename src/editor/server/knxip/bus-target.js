import { FAMILY, isRouterTunnel, iaText, classify as classifyFamilies } from '../../../shared/core/knxip.js';
import { parseAddress } from '../../../shared/core/line-scan.js';

export const mediumOfDevice = (dev) => { const m = dev?.medium ?? dev?.device?.medium ?? null; return typeof m === 'string' && m ? m.toUpperCase() : null; };

export function targetFromSearch(st, key, known) {
  if (!key) return null;
  const result = st.result ?? {};
  if (key.startsWith('routing:')) {
    const name = key.slice(8);
    const i = (result.interfaces ?? []).find((x) => x.name === name);
    if (!i) return null;
    const routers = (result.devices ?? []).filter((d) => ['router', 'both'].includes(classifyFamilies(d.families ?? [])) && (d.found ?? []).includes(i.address) && typeof d.individualAddress === 'string')
      .map((d) => parseAddress(d.individualAddress)).filter(Number.isInteger);
    return { key, kind: 'routing', name, address: i.address, routers };
  }
  const m = /^tunnel:([\d.]+):(\d+)$/.exec(key);
  if (!m) return null;
  const dev = (result.devices ?? []).find((d) => d.control?.ip === m[1] && d.control?.port === Number(m[2]));
  if (!dev && known.has(key)) return known.get(key);
  const local = (dev?.found ?? []).find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a)) ?? null;
  const ifaceIa = typeof dev?.individualAddress === 'string' ? parseAddress(dev.individualAddress) : null;
  const router = isRouterTunnel(result, key);
  const secured = (dev?.secured ?? []).some((f) => f.id === FAMILY.TUNNELLING && f.version > 0);
  const securedMgmt = (dev?.secured ?? []).some((f) => f.id === FAMILY.DEVICE_MGMT && f.version > 0);
  const out = { key, kind: 'tunnel', name: dev?.connection?.name || dev?.name || m[1], ip: m[1], port: Number(m[2]), nat: !!dev?.connection?.nat, protocol: dev?.connection?.protocol ?? null, local, router, secured, securedMgmt, serial: dev?.serial ?? null, mac: dev?.mac ?? null,
    hostIa: ifaceIa !== null ? iaText(ifaceIa) : null,
    apdu: Number.isInteger(dev?.tunnelling?.maxApdu) ? dev.tunnelling.maxApdu : null, deviceIa: ifaceIa,
    medium: mediumOfDevice(dev),
    tunnelVersion: (dev?.families ?? []).find((f) => f.id === FAMILY.TUNNELLING)?.version ?? null,
    tunnels: (dev?.tunnelling?.slots ?? []).map((x) => x.individualAddress).filter((x) => typeof x === 'string'),
    addresses: [...new Set([...(dev?.tunnelling?.slots ?? []).map((x) => x.individualAddress), ...(Array.isArray(dev?.addresses) ? dev.addresses : [])].filter((x) => typeof x === 'string'))] };
  if (dev) { known.delete(key); known.set(key, out); while (known.size > 32) known.delete(known.keys().next().value); }
  return out;
}
