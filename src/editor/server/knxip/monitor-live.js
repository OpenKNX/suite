const PREFIX = 'monitor:';

export function monitorText({ status, mark }) {
  const { lastId, count: _c, received, dropped: _d, connection, ...rest } = status ?? {};
  const base = Number.isFinite(lastId) && Number.isFinite(received) ? lastId - received : null;
  const conn = connection?.secure ? { ...connection, secure: { synced: connection.secure.synced } } : connection;
  return JSON.stringify({ status: { ...rest, connection: conn }, base, mark });
}

export function createMonitorLive({ topics, stateOf, needUsb = null, everyMs = 500, log = null }) {
  const last = new Map();
  const failed = new Set();
  let timer = null;
  let closed = false;

  const stop = () => { if (timer) clearTimeout(timer); timer = null; };

  function compare(topic) {
    const snap = stateOf(topic.slice(PREFIX.length));
    if (snap === undefined) { last.delete(topic); return; }
    const next = monitorText(snap);
    const prev = last.get(topic);
    last.set(topic, next);
    if (prev !== undefined && prev !== next) topics.note(topic);
  }

  function check() {
    if (closed) return;
    stop();
    const wanted = topics.topics(PREFIX);
    for (const topic of [...last.keys()]) if (!wanted.includes(topic)) { last.delete(topic); failed.delete(topic); }
    if (!wanted.length) return;
    try { needUsb?.(); } catch { }
    for (const topic of wanted) {
      try { compare(topic); failed.delete(topic); } catch (e) {
        if (!failed.has(topic)) { failed.add(topic); try { log?.(`Monitore melden: ${e?.message ?? e}`); } catch { } }
      }
    }
    timer = setTimeout(check, everyMs);
    timer.unref?.();
  }

  topics.onChange?.(check);

  return {
    check,
    close() { closed = true; stop(); last.clear(); },
  };
}
