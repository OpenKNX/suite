import { parseAddress } from '../../shared/core/line-scan.js';
import { iaText } from '../../shared/core/knxip.js';
import { addressChoice, addressProblem, UNPROGRAMMED } from './address-choice.mjs';
import { foundFields, reportedFields, mergeFound, enrichPorts } from './found-merge.mjs';
import { normalizeKnxSerial } from './identity.mjs';

const OCTET = '(?:0|[1-9]\\d{0,2})';
const IPV4 = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`);

export const isIp = (s) => {
  if (typeof s !== 'string' || !IPV4.test(s)) return false;
  const o = s.split('.').map(Number);
  return o.every((x) => x <= 255) && o[0] >= 1 && o[0] <= 223 && o[0] !== 127;
};

export function ipOf(node) {
  const live = node?.found ?? node?.live ?? null;
  const now = live ? foundFields(live) : null;
  const list = [...(now?.addresses ?? []), ...(node?.managed?.addresses ?? []), node?.managed?.ip];
  return list.find(isIp) ?? null;
}

function sharedUnprogrammed(state) {
  const isDefault = (a) => Boolean(a) && parseAddress(a) === UNPROGRAMMED;
  const found = mergeFound({ discovered: state?.discovered, drives: state?.drives, ports: enrichPorts(state?.serialPorts, state?.serialInfo), usb: state?.usb });
  const serials = new Set(found.map((f) => normalizeKnxSerial(f.serial)).filter(Boolean));
  const ips = new Set(found.flatMap((f) => foundFields(f).addresses));
  const keys = new Set();
  for (const f of found) if (isDefault(foundFields(f).address)) keys.add(normalizeKnxSerial(f.serial) ?? f);
  for (const m of state?.managed?.values?.() ?? []) {
    const sn = normalizeKnxSerial(m.serial);
    if (isDefault(m.pa ?? m.address) && !(sn ? serials.has(sn) : [m.ip, ...(m.addresses ?? [])].some((ip) => ip && ips.has(ip)))) keys.add(sn ?? m);
  }
  return keys.size > 1;
}

export function pingIa(node, state) {
  const address = addressChoice(node).address;
  const problem = addressProblem(address);
  return problem === null || (problem === 'unprogrammed' && !sharedUnprogrammed(state)) ? parseAddress(address) : null;
}

export const entry = (state, kind, target) => (target ? state?.reachability?.get?.(`${kind}:${target}`) ?? null : null);

export function fwOf(node, state = null) {
  const live = node?.found ?? node?.live ?? null;
  const now = live ? reportedFields(live) : null;
  const scanned = live?.bus ? { firmware: live.bus.firmware, version: live.bus.version } : null;
  const m = node?.managed ?? null;
  let ping = null;
  if (state?.reachability?.size) {
    const ia = pingIa(node, state);
    const e = ia !== null ? entry(state, 'knx', iaText(ia)) : null;
    if (e?.firmware) ping = e;
  }
  const order = [now, ping, scanned, m];
  const first = (k) => order.find((o) => o?.[k])?.[k] ?? null;
  return { firmware: first('firmware'), version: first('version') };
}
