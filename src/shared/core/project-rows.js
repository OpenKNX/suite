import { deviceProduct, displayManufacturer, displayManufacturerOf } from './meta.js';
import { parseAppProgramId } from './etsapp-match.js';
import { appName } from './app-name.js';
import { etsVersion } from './format.js';
import { N_ } from './i18n.js';
import { COMPLETION_STATUS, COMPLETION_DEFAULT, serialText } from './project-info.js';
import { secureState } from './device-security.js';
import { deviceName, deviceLabel, deviceAddressText } from './device-label.js';
import { busCurrentOf } from './bus-current.js';
import { deviceLine, findLine, ownLineName, lineDefaultName } from './topology.js';
import { findSpace, spaceLabel } from './buildings.js';
import { walkTrades, functionTypeLabel } from './functions.js';
import { walkGa, gaStyleOf, gaText, gaNumber } from './group-addresses.js';
import { freeRangeText } from './group-free.js';

export const PRIORITY = { Low: N_('Niedrig'), High: N_('Hoch'), Alert: N_('Alarm'), System: N_('System') };

export function dptLength(bits) {
  if (!bits) return '';
  if (bits < 8) return `${bits} bit`;
  const b = Math.ceil(bits / 8);
  return b === 1 ? '1 byte' : `${b} bytes`;
}

export function stampText(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function tradeNames(project) {
  const m = new Map();
  walkTrades(project.trades, (tr) => { for (const id of tr.devices ?? []) if (!m.has(id)) m.set(id, tr.name); });
  return m;
}

export function makerOfDevice(e, app, dv) {
  if (e) return displayManufacturerOf(e, app) ?? dv.product?.manufacturer;
  const no = parseAppProgramId(dv.appId)?.number;
  return displayManufacturer(dv.product?.manufacturerId, dv.product?.manufacturer, no ? Number.parseInt(no, 16) : undefined);
}

export function deviceRow(dv, { project, catalog, t, lang, trades = null, changedAt = '' }) {
  const e = catalog.find((x) => x.id === dv.pid);
  const app = e?.apps?.find((a) => a.id === dv.appId);
  const item = deviceProduct(e, dv);
  const modified = [dv.modified ?? dv.created, changedAt].filter(Boolean).sort().pop() ?? '';
  const line = deviceLine(dv);
  const space = dv.space ? findSpace(project.buildings ?? { spaces: [] }, dv.space)?.space ?? null : null;
  const completion = COMPLETION_STATUS.find((x) => x.value === (dv.status || COMPLETION_DEFAULT));
  return {
    id: dv.id, address: dv.address ?? '', line: line ?? '', lineName: line ? ownLineName(findLine(project.topology, line)?.name, line, t) || lineDefaultName(line, findLine(project.topology, line)?.medium, t) : '',
    room: space ? spaceLabel(space, t) : '', description: dv.description ?? '', name: deviceName(dv),
    app: app ? `${appName(app, lang)} ${etsVersion(app.version)}` : dv.appId, manufacturer: makerOfDevice(e, app, dv) ?? '',
    order: item?.product?.orderNumber ?? dv.product?.orderNumber ?? '', product: item?.name ?? dv.product?.text ?? '',
    loaded: dv.loaded ?? {}, serial: serialText(dv.serialNumber),
    secureCommissioning: dv.secureCommissioning === true && !!app?.secure,
    secureState: secureState(dv, !!app?.secure),
    modified,
    lastDownload: dv.lastDownload ?? '',
    trade: (trades ?? tradeNames(project)).get(dv.id) ?? '', completion: completion ? t(completion.label) : dv.status || COMPLETION_DEFAULT, completionKey: dv.status || COMPLETION_DEFAULT,
    spaceType: space?.type || '',
    programmed: stampText(dv.lastDownload), changed: stampText(modified), linked: Object.values(dv.links ?? {}).some((l) => Array.isArray(l) && l.length > 0),
    busCurrent: busCurrentOf(item?.product?.busCurrent) || null, productKnown: !!item, powerSupply: item?.product?.powerSupply === true,
  };
}

export function eachGa(tree, fn) {
  if (gaStyleOf(tree) === 'Free') { walkGa(tree, (node, level, _m, _mi, chain) => fn({ level, node, main: null, middle: null, chain, text: level === 'range' ? freeRangeText(node) : String(node.address) })); return; }
  walkGa(tree, (node, level, main, middle) => fn({
    level, node, main, middle: level === 'main' ? null : middle,
    text: level === 'main' ? gaText(main.address) : level === 'middle' ? gaText(main.address, middle.address) : gaText(main.address, middle?.address, node.address),
  }));
}

export const gaEntryNumber = (g) => (g.main ? gaNumber(g.main, g.middle, g.node) : g.node.address);

export function gaRow(g, { t, bits, dptText, counts, use = [], last = '' }) {
  return {
    id: g.node.id, address: g.text, name: g.node.name ?? '', description: g.node.description ?? '', central: g.node.central ? t('Ja') : t('Nein'), centralOn: !!g.node.central,
    dpt: g.node.dpt ? dptText(g.node.dpt) : '', dptId: g.node.dpt ?? '', length: dptLength(bits), count: String(counts.get(g.node.id) ?? 0),
    last,
    func: use.map((u) => u.func.name || functionTypeLabel(u.func.type, t)).join(', '),
    part: [...new Set(use.map((u) => spaceLabel(u.space, t)))].join(', '),
  };
}

export function linkCounts(devices) {
  const out = new Map();
  for (const dv of devices) for (const list of Object.values(dv.links ?? {})) for (const g of list) out.set(g, (out.get(g) ?? 0) + 1);
  return out;
}

export function lineRow(line, node, count, t) {
  return { key: line, address: line, name: ownLineName(node.name, line, t) || lineDefaultName(line, node.medium, t), description: node.description ?? '', medium: node.medium, devices: count };
}

export function assocSortKey(address, number) {
  return `${address || '\uFFFF'}|${String(number ?? '').padStart(6, '0')}`;
}

export function assocRow(a, { gaId, t, dv, row = {}, dptText, gaText: textOfGa }) {
  const flag = (on, ch) => (on ? ch : '-');
  const gas = (a.gas ?? []).map(textOfGa).filter(Boolean).join(', ');
  if (a.busInterface !== undefined) {
    return {
      key: `${a.device}:bi:${a.ref}`, dev: a.device, ga: gaId, bus: true, send: '', dpt: '', c: '', r: '', w: '', t: '', u: '', size: '', priority: '',
      object: t('Busschnittstelle „{name}“', { name: a.busInterface }), sortObject: assocSortKey(dv?.address, null),
      device: dv ? deviceLabel(dv) : a.device, devName: row.name ?? '', address: dv ? deviceAddressText(dv) : '', product: row.product ?? '', app: row.app ?? '',
      gas, description: dv?.description ?? '',
    };
  }
  return {
    key: `${a.device}:${a.com}`, dev: a.device, com: a.com, number: a.number, ga: gaId, hidden: a.visible === false, flags: a.flags,
    object: ((o) => (a.visible === false ? t('{object} (ausgeblendet)', { object: o }) : o))(a.number != null ? `${a.number}: ${[a.text, a.fn].filter(Boolean).join(' - ')}` : a.com),
    sortObject: assocSortKey(dv?.address, a.number),
    device: dv ? deviceLabel(dv) : a.device, devName: row.name ?? '', address: dv ? deviceAddressText(dv) : '', send: a.send ? 'S' : '', dpt: a.dpt ? dptText(a.dpt) : '',
    c: flag(a.flags?.c, t('K')), r: flag(a.flags?.r, t('L')), w: flag(a.flags?.w, t('S')), t: flag(a.flags?.t, t('Ü')), u: flag(a.flags?.u, t('A')),
    product: row.product ?? '', app: row.app ?? '', size: (a.size ?? '').replace(/Bits?$/, (x) => x.toLowerCase()).replace(/Bytes?$/, (x) => x.toLowerCase()),
    priority: t(PRIORITY[a.priority] ?? PRIORITY.Low),
    gas, description: dv?.description ?? '',
  };
}
