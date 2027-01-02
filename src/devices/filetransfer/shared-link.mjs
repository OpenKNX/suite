import { TunnelError } from './tunnel-link.mjs';
import { parseLData } from '../../shared/core/line-scan.js';

function tunnelError(e) {
  if (e instanceof TunnelError || !/^[a-z]/.test(e?.code ?? '')) return e;
  const out = new TunnelError(e.code, e.code === 'timeout' ? '' : e.detail ?? '');
  if (e.params) out.params = e.params;
  return out;
}

export async function openSharedLink(share, { target, secureAccess = null, signal = null }) {
  let shared;
  try {
    shared = await share.open({
      connection: {
        key: target.key, label: target.name, ip: target.ip, port: target.port, nat: target.nat, protocol: target.protocol, secured: target.secured, securedMgmt: target.securedMgmt, router: target.router,
        serial: target.serial, hostIa: target.hostIa, apdu: target.apdu, deviceIa: target.deviceIa,
      },
      local: target.local ?? null, user: 'Gerätemanager', role: { kind: 'deviceManager', lane: null }, signal,
      secure: secureAccess && { resolve: () => secureAccess.resolve(target) },
    });
  } catch (e) { throw tunnelError(e); }

  const link = {
    ia: shared.ia,
    maxApdu: target.apdu ?? null,
    interfaceIa: target.deviceIa ?? null,
    endpoint: { key: target.key, ip: target.ip, port: target.port, local: target.local ?? null, nat: !!target.nat, secured: !!(shared.secure || target.secured || target.securedMgmt) },
    send(cemi) {
      if (!shared.isOpen()) return Promise.reject(new TunnelError('closed'));
      if (parseLData(cemi)?.kind !== 'req') return Promise.reject(new TunnelError('frameNotAllowed'));
      return shared.send(cemi).catch((e) => { throw tunnelError(e); });
    },
    listen(fn, onError) {
      return shared.listen(fn, typeof onError === 'function' ? (e) => onError(tunnelError(e)) : undefined);
    },
  };
  return { link, close: () => shared.close(), isOpen: () => shared.isOpen(), standing: { protocol: shared.transport, secure: shared.secure } };
}
