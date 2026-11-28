import { createDeviceSession, PROG_TIMING, ProgModeError } from '../../shared/core/prog-mode.js';
import { createSendQueue } from '../../shared/core/scan-transport.js';

export const PING_TIMING = Object.freeze({ ...PROG_TIMING, ackMs: 3000, replyMs: 3000, repeats: 0, appRetries: 0 });
export const PING_ATTEMPTS = 2;

export function createPingQueue({ link, timing = {} } = {}) {
  return createSendQueue({ link, conMs: { ...PING_TIMING, ...timing }.conMs });
}

async function attempt({ link, ia, createSession, timing, signal, queue }) {
  const session = createSession({ link, ia, own: link.ia, timing, maxApdu: 15, repeats: 0, signal, ...(queue ? { queue } : {}) });
  try {
    try {
      await session.open();
    } catch (e) {
      if (e instanceof ProgModeError && e.code === 'noReply') return 'free';
      if (e instanceof ProgModeError && e.code === 'closed') return 'yes';
      throw e;
    }
    try {
      await session.deviceDescriptor();
      return 'yes';
    } catch (e) {
      if (!(e instanceof ProgModeError)) throw e;
      if (e.code === 'closed') return 'yes';
      if (e.code === 'noReply') return e.acked ? 'yes' : 'no';
      throw e;
    }
  } finally {
    await session.close().catch(() => {});
  }
}

export async function pingAddress({ link, ia, createSession = createDeviceSession, timing = {}, signal = null, queue = null } = {}) {
  const T = { ...PING_TIMING, ...timing };
  for (let n = 0; n < PING_ATTEMPTS; n += 1) {
    const r = await attempt({ link, ia, createSession, timing: T, signal, queue });
    if (r === 'yes') return true;
    if (r === 'free') return false;
  }
  return false;
}
