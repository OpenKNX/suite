import { N_ } from '../../shared/core/i18n.js';
import { parseAddress } from '../../shared/core/line-scan.js';
import { iaText } from '../../shared/core/knxip.js';
import { ManagedError } from '../store/managed-store.mjs';
import { crossSite } from './flash.mjs';
import { pingIp, isCanonicalIpv4 } from '../system/ip-ping.mjs';

export function createPing({ files, send = () => {}, helpers, access = null, managed = null, now = () => Date.now(), ipPing = pingIp } = {}) {
  const results = new Map();

  const record = (kind, target, reachable, fw) => {
    const entry = { kind, target, reachable, at: now(), ...(kind === 'knx' ? { firmware: fw?.firmware ?? null, version: fw?.version ?? null } : {}) };
    results.set(`${kind}:${target}`, entry);
    send('ping', entry);
    return entry;
  };
  const shape = ({ target, reachable, at, firmware, version }) => ({ target, reachable, at, ...(firmware !== undefined ? { firmware, version } : {}) });

  function route(req, res, url, fail) {
    if (url.pathname !== '/api/ping') return false;
    const run = async () => {
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const body = await helpers.readJson(req);
      const hasAddress = body?.address !== undefined && body?.address !== null && body?.address !== '';
      const hasIp = body?.ip !== undefined && body?.ip !== null && body?.ip !== '';
      let ia = null;
      if (hasAddress) {
        ia = parseAddress(body.address);
        if (ia === null || ia === 0 || ia === 0xffff) throw new ManagedError(400, 'badAddress', N_('Ungültige Physikalische Adresse des Geräts'));
      }
      if (hasIp && !isCanonicalIpv4(body.ip)) throw new ManagedError(400, 'badIp', N_('Ungültige IP-Adresse des Geräts'));
      if (!hasAddress && !hasIp) throw new ManagedError(400, 'badAddress', N_('Ungültige Physikalische Adresse des Geräts'));

      const [ipRes, knxRes] = await Promise.allSettled([
        hasIp ? ipPing(body.ip) : Promise.resolve(undefined),
        hasAddress ? files.ping(ia) : Promise.resolve(undefined),
      ]);
      const out = { knx: null, ip: null };
      if (hasIp) out.ip = shape(record('ip', body.ip, ipRes.status === 'fulfilled' ? ipRes.value : null));
      if (hasAddress) {
        if (knxRes.status === 'fulfilled') {
          const v = knxRes.value;
          const fw = v?.reachable ? v.firmware : null;
          out.knx = shape(record('knx', iaText(ia), Boolean(v?.reachable), fw));
          if (fw) { try { managed?.observeFirmware(iaText(ia), fw); } catch { } }
        }
        else if (!(hasIp && knxRes.reason instanceof ManagedError && knxRes.reason.code === 'noConnection')) throw knxRes.reason;
      }
      return helpers.json(res, 200, out);
    };
    run().catch((e) => fail(res, e));
    return true;
  }

  return { route, snapshot: () => [...results.values()] };
}
