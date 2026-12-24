import { t, locale } from './i18n.js';
import { wayCap, ETS_MAX_COMMUNICATION_APDU, APDU_STD, APDU_MAX } from '../core/apdu.js';

export function apduText(a) {
  if (!a || !Number.isInteger(a.used)) return '';
  const na = t('nicht gemeldet');
  const p = { n: Number.isInteger(a.device) ? a.device : na, m: a.wayKnown === false ? na : a.way, k: a.used };
  if (a.adapted) return t('Gerät {n}, Weg {m}, genutzt {k} (nach Fehlern zurückgenommen)', p);
  if (a.probe) return a.proven ? t('Gerät {n}, Weg {m}, genutzt {k} (erprobt)', p) : t('Gerät {n}, Weg {m}, genutzt {k} (wird erprobt)', p);
  return t('Gerät {n}, Weg {m}, genutzt {k}', p);
}

const limiterText = (l) => (!l ? '' : l.kind === 'coupler' ? (l.address ? t('Koppler {address}', { address: l.address }) : t('Koppler')) : l.kind === 'interface' ? t('Schnittstelle') : t('Gerät'));
const fmt = (iso) => (iso ? new Date(iso).toLocaleString(locale()) : '');
const DASH = '–';

const isNum = (v) => Number.isInteger(v);

function wayParts(a) {
  const cap = wayCap(a?.cap ?? ETS_MAX_COMMUNICATION_APDU);
  const viaIp = a?.interfaceVia === 'ip';
  const ifAddr = a?.interfaceAddress ? String(a.interfaceAddress) : '';
  const segs = [
    ...(!viaIp && (isNum(a?.interface) || (a?.couplers ?? []).length) ? [{ kind: 'interface', value: isNum(a?.interface) ? a.interface : null, address: ifAddr }] : []),
    ...(a?.couplers ?? []).map((c) => ({ kind: 'coupler', address: String(c.address), ignored: c.ignored === true, value: isNum(c.apdu) ? c.apdu : (c.reason === 'noExtended' ? APDU_STD : null) })),
  ];
  const device = a && isNum(a.device) ? a.device : null;
  const counted = segs.filter((sg) => !sg.ignored);
  const wayKnown = !!a && a.wayKnown !== false && a.pathKnown !== false && isNum(a.way);
  const noSegs = segs.length === 0;
  const unknown = !a || a.pathKnown === false || a.wayKnown === false
    || (noSegs ? !wayKnown : ((!viaIp && !isNum(a.interface)) || counted.some((sg) => sg.value === null)));
  return { cap, viaIp, ifAddr, segs, device, counted, wayKnown, unknown };
}

export function apduEffective(a) {
  const { cap, counted, device, wayKnown, unknown } = wayParts(a);
  if (!unknown) {
    const secMin = Math.min(cap, ...counted.map((sg) => sg.value));
    const wayMin = wayKnown ? Math.min(secMin, a.way) : secMin;
    return Math.min(device ?? APDU_STD, wayMin);
  }
  return isNum(a?.used) && ((a.probe === true && a.proven === true) || a.source === 'file') ? a.used : null;
}

export function apduRows(a) {
  const num = (v) => (isNum(v) ? String(v) : DASH);
  const { cap, viaIp, ifAddr, segs, device, counted, wayKnown, unknown } = wayParts(a);
  const segText = (sg) => (sg.ignored ? t('{value} ({address}, nicht berücksichtigt)', { value: DASH, address: sg.address })
    : `${num(sg.value)} (${sg.address || t('Schnittstelle')})`);
  let effective = DASH;
  const value = apduEffective(a);
  if (!unknown) {
    const secMin = Math.min(cap, ...counted.map((sg) => sg.value));
    const dev = device ?? APDU_STD;
    const eff = value;
    const lk = a.limiter?.kind;
    const wayPart = wayKnown && a.way < secMin && a.way === eff
      ? { kind: (lk === 'interface' && !viaIp) || lk === 'coupler' ? lk : 'way', value: a.way, address: lk === 'coupler' ? a.limiter.address : (lk === 'interface' ? ifAddr : '') } : null;
    const hit = [...(wayPart ? [wayPart] : []), ...counted, { kind: 'device', value: dev }].find((p) => p.value === eff && eff < cap);
    const limiter = !hit ? (eff === cap && cap < APDU_MAX ? t('die Obergrenze {n}', { n: cap }) : '')
      : hit.kind === 'device' ? t('Gerät')
      : hit.kind === 'way' ? t('Weg')
      : hit.kind === 'interface' ? (hit.address ? t('Schnittstelle ({address})', { address: hit.address }) : t('Schnittstelle'))
      : (hit.address ? t('Koppler ({address})', { address: hit.address }) : t('Koppler'));
    effective = limiter ? t('{m}, begrenzt durch {limiter}', { m: eff, limiter }) : String(eff);
  } else if (value !== null) {
    effective = a.source === 'file' ? String(value) : t('{n} (erprobt)', { n: value });
  }
  return [
    [t('Gerät'), device !== null ? (a.deviceVia === 'coupler' ? t('{n} (als Koppler gemeldet)', { n: device }) : String(device)) : (a ? String(APDU_STD) : DASH)],
    [t('Weg'), segs.length ? segs.map(segText).join(', ') : (wayKnown ? String(a.way) : DASH)],
    [t('Effektiv'), effective],
    ...(a?.at ? [[t('Stand'), fmt(a.at)]] : []),
  ];
}

export function apduWayText(a) {
  if (!a || !Number.isInteger(a.way)) return '';
  const l0 = a.wayLimiter === undefined ? a.limiter : a.wayLimiter;
  const lim = limiterText(l0?.kind === 'interface' && a.interfaceVia === 'ip' ? null : l0);
  if (a.wayKnown === false || a.pathKnown === false) return lim ? t('{m} ({limiter}), Rest nicht gemeldet', { m: a.way, limiter: lim }) : '–';
  return lim ? t('{m} ({limiter})', { m: a.way, limiter: lim }) : String(a.way);
}
