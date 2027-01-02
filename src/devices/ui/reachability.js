import { t, locale } from '../../shared/ui/i18n.js';
import { parseAddress } from '../../shared/core/line-scan.js';
import { iaText } from '../../shared/core/knxip.js';
import { addressChoice, addressProblem, connectionReason, filesChoice } from './files/files-model.js';
import { scanOnly } from './devices-found.js';
import { ipOf, pingIa, entry } from '../core/reach.mjs';
export { isIp, ipOf, fwOf } from '../core/reach.mjs';

const timeText = (at) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

export function reachState(node, state = {}, found = false) {
  const live = node?.found ?? node?.live ?? null;
  const mdns = Boolean(live?.sources?.includes('mdns'));
  const ia = pingIa(node, state);
  const knx = ia !== null ? entry(state, 'knx', iaText(ia)) : null;
  const ip = entry(state, 'ip', ipOf(node));
  const parts = [];
  const onlyScan = scanOnly(live);
  let ok = Boolean(found) && !onlyScan;
  let down = false;
  if (knx) {
    if (knx.reachable === true) { ok = true; parts.push(t('KNX: erreichbar')); }
    else if (knx.reachable === false) { down = true; parts.push(t('KNX: keine Antwort ({time})', { time: timeText(knx.at) })); }
  }
  if (mdns) parts.push(t('IP: über mDNS gefunden'));
  else if (ip) {
    if (ip.reachable === true) { ok = true; parts.push(t('IP: erreichbar')); }
    else if (ip.reachable === false) { down = true; parts.push(t('IP: keine Antwort ({time})', { time: timeText(ip.at) })); }
    else parts.push(t('IP: nicht prüfbar'));
  }
  if (found && !mdns && !onlyScan) parts.push(t('Erreichbar'));
  const id = ok ? (down ? 'partial' : 'reachable') : down ? 'unreachable' : 'unknown';
  return { id, text: parts.length ? parts.join(' · ') : t('Erreichbarkeit unbekannt') };
}

export function wayStates(node, state = {}) {
  const live = node?.found ?? node?.live ?? null;
  const mdns = Boolean(live?.sources?.includes('mdns'));
  const address = addressChoice(node).address;
  const ia = pingIa(node, state);
  const way = (e, yes, no, unknown) => (e?.reachable === true ? { id: 'reachable', text: yes } : e?.reachable === false ? { id: 'unreachable', text: no(e.at) } : { id: 'unknown', text: unknown });
  const knx = ia === null && addressProblem(address) === 'unprogrammed' ? { id: 'unknown', text: t('KNX: nicht programmiert') } : ia === null ? null : way(entry(state, 'knx', iaText(ia)), t('KNX: erreichbar'), (at) => t('KNX: keine Antwort ({time})', { time: timeText(at) }), t('KNX: ungeprüft'));
  const target = ipOf(node);
  const ip = !target ? null : mdns ? { id: 'reachable', text: t('IP: über mDNS gefunden') }
    : way(entry(state, 'ip', target), t('IP: erreichbar'), (at) => t('IP: keine Antwort ({time})', { time: timeText(at) }), entry(state, 'ip', target) ? t('IP: nicht prüfbar') : t('IP: ungeprüft'));
  return { knx, ip, ipTarget: target };
}

export function pingChoice(node, state = {}, way = null) {
  const c = filesChoice(node, { ...state, knxKeyLocked: false });
  const ip = node?.kind === 'device' ? ipOf(node) : null;
  const scanning = state.busScan?.running === true;
  let address = c.target?.address ?? null;
  let hint = c.hint;
  if (node?.kind === 'device' && addressProblem(addressChoice(node).address) === 'unprogrammed') {
    const ia = pingIa(node, state);
    hint = ia === null ? t('Mehrere Geräte haben die Adresse 15.15.255 – ein Ping wäre nicht eindeutig') : connectionReason(state);
    address = hint ? null : iaText(ia);
  }
  if (scanning && node?.kind === 'device' && way !== 'ip') { address = null; hint = t('Es läuft gerade ein Bus-Scan'); }
  const a = way === 'ip' ? null : address;
  const i = way === 'knx' ? null : ip;
  if (way === 'ip') return { enabled: Boolean(ip), hint: ip ? null : t('Keine IP-Adresse bekannt'), address: null, ip };
  return { enabled: Boolean(a || i), hint: a || i ? null : hint, address: a, ip: i };
}

export function pingKeys(c) {
  return [c?.address ? `knx:${iaText(parseAddress(c.address))}` : null, c?.ip ? `ip:${c.ip}` : null].filter(Boolean);
}

export function pingTargets(nodes, state = {}, way = null) {
  const requests = [];
  const seen = new Set();
  let hint = null;
  for (const n of nodes) {
    const c = pingChoice(n, state, way);
    if (!c.enabled) { if (!hint && way !== 'ip' && pingIa(n, state) !== null) hint = c.hint; continue; }
    const key = c.address ? iaText(parseAddress(c.address)) : c.ip;
    if (seen.has(key)) continue;
    seen.add(key);
    requests.push({ ...(c.address ? { address: c.address } : {}), ...(c.ip ? { ip: c.ip } : {}) });
  }
  const none = way === 'knx' ? t('Kein Gerät mit prüfbarer PA') : way === 'ip' ? t('Kein Gerät mit bekannter IP') : t('Kein Gerät mit prüfbarem Weg');
  return { requests, hint: requests.length ? null : hint ?? none };
}
