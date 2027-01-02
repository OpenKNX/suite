import { parseCemi } from '../../../shared/core/cemi.js';
import { openToolLink, guardLink, forTarget } from './tool-link.js';

export const READ_TIMEOUT_MS = 5000;

export class GroupValueError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export function createGroupValueService({ bus, groupSend = null, groupSendTargets = null, groupObjects = null, fixedOf = null, multicastOf = null, reserved = null, telegramLog = null, lastValues = null, timing = {} } = {}) {
  const busOf = typeof bus === 'function' ? bus : () => bus;
  let running = false;

  function securedOf(project, ga) {
    if (!groupSend || !groupSendTargets) return null;
    let f = null;
    try { f = groupSendTargets(project, ga); } catch { throw new GroupValueError('projectUnreadable'); }
    return f?.secure ? f : null;
  }

  async function exclusive(fn) {
    if (running) throw new GroupValueError('busy');
    running = true;
    try { return await fn(); } finally { running = false; }
  }

  const logged = (meta, fn) => (telegramLog ? telegramLog.run(meta, fn) : fn(null));

  async function withLink(project, fn) {
    const forIa = forTarget(null, fixedOf?.(project) ?? null, multicastOf?.(project) ?? null, project);
    const b = busOf(null, forIa);
    if (!b.status(undefined, { forIa }).target) { b.requireChoice?.({ forIa }); throw new GroupValueError('none'); }
    let lease = null;
    let guard = null;
    try {
      lease = await b.acquire({ forIa });
      const opened = await openToolLink(b, { reserved, project });
      guard = guardLink(opened.link);
      const r = await fn(b, opened.link, guard.signal);
      if (guard.failure()) throw guard.failure();
      return r;
    } catch (e) { throw guard?.failure() ?? e; } finally {
      guard?.stop();
      lease?.release();
    }
  }

  const write = ({ project, ga, text = '', data = [], small = false }) => exclusive(async () => {
    const secured = securedOf(project, ga);
    if (secured) {
      const r = await groupSend.send({ project, ga, text: secured.text ?? text, data, small, targets: secured.targets });
      lastValues?.setFor(project, { dst: ga, data, small });
      return { secure: true, device: r.device };
    }
    await logged({ kind: 'group-send', project, ga: text }, () => withLink(project, (b) => b.send({ ga, service: 'write', data, small, project })));
    lastValues?.setFor(project, { dst: ga, data, small });
    return { secure: false };
  });

  const read = ({ project, ga, text = '', timeoutMs = null }) => exclusive(async () => {
    const secured = securedOf(project, ga);
    if (secured) {
      const objectsOf = (t) => { try { return groupObjects ? groupObjects(project, t.id, ga) : []; } catch { return []; } };
      const r = await groupSend.read({ project, ga, text: secured.text ?? text, targets: secured.targets, objectsOf, timeoutMs });
      const value = r.value ? { data: [...r.value.data], small: !!r.value.small } : null;
      if (value) lastValues?.receive(project, { group: true, dst: ga, service: 'response', ...value, src: r.ia }, 'in');
      return { secure: true, device: r.device, answered: !!value, value, source: r.ia ?? null };
    }
    const answer = await logged({ kind: 'group-read', project, ga: text }, () => withLink(project, async (b, link, signal) => {
      let done = null;
      const got = new Promise((resolve) => { done = resolve; });
      const off = link.listen((raw) => {
        const t = parseCemi(raw);
        if (t && t.kind === 'ind' && t.group && t.dst === ga && t.service === 'response') done(t);
      });
      let timer = null;
      const stop = () => done(null);
      try {
        await b.send({ ga, service: 'read', data: [], project });
        timer = setTimeout(stop, timing.readMs ?? timeoutMs ?? READ_TIMEOUT_MS);
        signal.addEventListener('abort', stop, { once: true });
        if (signal.aborted) stop();
        return await got;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        off?.();
      }
    }));
    if (!answer) return { secure: false, answered: false, value: null, source: null };
    lastValues?.receive(project, answer, 'in');
    return { secure: false, answered: true, value: { data: [...answer.data], small: !!answer.small }, source: answer.src };
  });

  return { write, read, busy: () => running };
}
