import { BusError } from './bus-util.js';
import { OBJECT_TYPE, PID } from '../../../shared/core/knxip-mgmt.js';
import { iaText } from '../../../shared/core/knxip.js';
import { MgmtError } from './interface-mgmt.js';

export const UNIQUE_STATUS = 0x25;
export const UNIQUE_NAME = 'E_NO_MORE_UNIQUE_CONNECTIONS';
export const UNIQUE_TIMING = Object.freeze({ chunk: 15, totalMs: 6000 });
export const UNIQUE_MGMT_TIMING = Object.freeze({ connectMs: 1500, ackMs: 2000, ackRepeats: 1, replyMs: 1500 });
const NONE = 0xffff;
const IP_OBJECT = OBJECT_TYPE.KNXNETIP_PARAMETER;
const words = (b) => { const out = []; for (let i = 0; i + 1 < b.length; i += 2) out.push((b[i] << 8) | b[i + 1]); return out; };

export const isUniqueError = (e) => e instanceof BusError && e.code === 'status' && e.detail === UNIQUE_NAME;

export function analyze(list, deviceIa) {
  const byValue = new Map();
  list.forEach((v, i) => { if (v !== NONE) byValue.set(v, [...(byValue.get(v) ?? []), i + 1]); });
  const duplicates = [...byValue].filter(([, idx]) => idx.length > 1).map(([address, indexes]) => ({ address, indexes })).sort((a, b) => a.indexes[0] - b.indexes[0]);
  const own = Number.isInteger(deviceIa) && deviceIa !== NONE ? list.map((v, i) => (v === deviceIa ? i + 1 : 0)).filter(Boolean) : [];
  const empty = list.map((v, i) => (v === NONE ? i + 1 : 0)).filter(Boolean);
  return { duplicates, own, empty, deviceNone: deviceIa === NONE };
}

const unreadable = (detail) => ({ state: 'unreadable', detail });
const mgmtDetail = (e) => (e instanceof MgmtError ? { noReply: 'mgmtNoReply', refused: 'mgmtRefused', busy: 'mgmtBusy' }[e.code] ?? 'mgmtError' : 'mgmtError');

export async function readAddresses(session, chunk = UNIQUE_TIMING.chunk) {
  const head = await session.read({ objectType: IP_OBJECT, pid: PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, start: 0, count: 1 });
  if (head.error !== undefined || head.data.length < 2) return null;
  const n = (head.data[0] << 8) | head.data[1];
  const list = [];
  for (let start = 1; start <= n;) {
    const count = Math.min(chunk, n - start + 1);
    const r = await session.read({ objectType: IP_OBJECT, pid: PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, start, count });
    if (r.error === undefined && r.data.length >= count * 2) { list.push(...words(r.data).slice(0, count)); start += count; continue; }
    if (count === 1) return null;
    for (let i = 0; i < count; i++) {
      const one = await session.read({ objectType: IP_OBJECT, pid: PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, start: start + i, count: 1 });
      if (one.error !== undefined || one.data.length < 2) return null;
      list.push(words(one.data)[0]);
    }
    start += count;
  }
  return list;
}
async function readDeviceIa(session) {
  const r = await session.read({ objectType: IP_OBJECT, pid: PID.KNX_INDIVIDUAL_ADDRESS, start: 1, count: 1 });
  return r.error === undefined && r.data.length >= 2 ? (r.data[0] << 8) | r.data[1] : null;
}

export async function readTunnels({ openMgmt, log = () => {}, timing = {} }) {
  const T = { ...UNIQUE_TIMING, ...timing };
  let session;
  try { session = await openMgmt(); } catch (e) {
    if (e?.name === 'AbortError') throw e;
    const detail = mgmtDetail(e);
    log('unique-unreadable', { detail });
    return unreadable(detail);
  }
  log('unique-mgmt', { channel: session.channel });
  try {
    const list = await readAddresses(session, T.chunk);
    if (!list) { log('unique-unreadable', { detail: 'readFailed' }); return unreadable('readFailed'); }
    log('unique-read', { pid: PID.ADDITIONAL_INDIVIDUAL_ADDRESSES, count: list.length, list: list.map(iaText).join(',') || '-' });
    const deviceIa = await readDeviceIa(session);
    if (deviceIa === null) { log('unique-unreadable', { detail: 'readFailed' }); return unreadable('readFailed'); }
    log('unique-read', { pid: PID.KNX_INDIVIDUAL_ADDRESS, ia: iaText(deviceIa) });
    const a = analyze(list, deviceIa);
    log('unique-reason', {
      duplicates: a.duplicates.map((d) => `${iaText(d.address)}@${d.indexes.join('=')}`).join(',') || '-',
      own: a.own.join(',') || '-', empty: a.empty.join(',') || '-', deviceNone: a.deviceNone ? 'yes' : 'no',
    });
    return { state: 'ok', list, deviceIa, ...a };
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    const detail = mgmtDetail(e);
    log('unique-unreadable', { detail });
    return unreadable(detail);
  } finally { await session.close(); }
}
