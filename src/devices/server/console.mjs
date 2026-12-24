import { N_ } from '../../shared/core/i18n.js';
import { ManagedError } from '../store/managed-store.mjs';
import { crossSite } from './flash.mjs';

export function createConsoleRoutes({ hub, probe = null, info = null, json, readJson, network = false, access = null }) {
  function route(req, res, url, fail) {
    const m = /^\/api\/console\/(open|keys|line|close|check|info)$/.exec(url.pathname);
    if (!m) return false;
    const run = async () => {
      if (network && !access?.required) throw new ManagedError(403, 'noPassword', N_('Ohne Passwort im Netzbetrieb nicht erlaubt: Konsole öffnen. Bitte OPENKNX_PASSWORD setzen.'));
      if (req.method !== 'POST') throw new ManagedError(405, 'method', N_('Diese Methode ist hier nicht erlaubt'));
      if (!access && crossSite(req)) throw new ManagedError(403, 'forbiddenOrigin', N_('Anfrage von einer fremden Seite abgelehnt'));
      const body = await readJson(req);
      const device = typeof body?.device === 'string' ? body.device : '';
      if (m[1] === 'open') return json(res, 200, await (body?.device !== undefined ? hub.openDevice(device) : hub.open(typeof body?.path === 'string' ? body.path : '')));
      if (m[1] === 'check') {
        if (!probe?.check(device)) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk nicht erkannt'));
        return json(res, 200, { ok: true });
      }
      if (m[1] === 'info') {
        if (!info) throw new ManagedError(404, 'unknownDevice', N_('Dieses Gerät wird im Netzwerk nicht erkannt'));
        info.ask(device);
        return json(res, 200, { ok: true });
      }
      const id = typeof body?.id === 'string' ? body.id : '';
      if (m[1] === 'keys') { await hub.keys(id, body?.data); return json(res, 200, { ok: true }); }
      if (m[1] === 'line') { await hub.line(id, body?.line); return json(res, 200, { ok: true }); }
      await hub.close(id, body?.reason === 'flash' ? 'flash' : 'client');
      return json(res, 200, { ok: true });
    };
    run().catch((e) => fail(res, e));
    return true;
  }
  return { route };
}
