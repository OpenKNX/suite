
const sortedKeys = (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
const byText = (a, b) => { const x = JSON.stringify(a); const y = JSON.stringify(b); return x < y ? -1 : x > y ? 1 : 0; };

function stableResult(result) {
  if (!result) return result;
  const { startedAt: _s, durationMs: _d, timeoutMs: _t, partial: _p, unicast: _u, devices, interfaces, ...rest } = result;
  return {
    ...rest,
    ...(devices && { devices: devices.map(({ sourceIp: _i, described: _b, found, via, ...d }) => ({ ...d, ...(found && { found: [...found].sort(byText) }), ...(via && { via: [...via].sort(byText) }) })) }),
    ...(interfaces && { interfaces: interfaces.map((i) => ({ ...i, ...(typeof i.count === 'number' && { count: i.count > 0 }), ...(typeof i.routers === 'number' && { routers: i.routers > 0 }) })) }),
  };
}

function stableAnswer(answer) {
  if (!answer) return answer;
  const { running: _r, revision: _v, projects: _p, result, usb, uses, ...rest } = answer;
  const { running: _u, ...status } = usb?.status ?? {};
  return {
    ...rest,
    ...(result !== undefined && { result: stableResult(result) }),
    ...(usb && { usb: { ...usb, status } }),
    ...(uses && { uses: Object.fromEntries(Object.entries(uses).map(([k, list]) => [k, [...list].sort(byText)])) }),
  };
}

export const stableText = ({ state, connection, mark }) => JSON.stringify({ state: stableAnswer(state), connection: stableAnswer(connection), mark }, sortedKeys);

const PREFIX = 'connections';

export function createConnectionsLive({ topics, stateOf, needUsb = null, everyMs = 500, log = null, label = 'Verbindungen melden' }) {
  const last = new Map();
  const failed = new Set();
  let timer = null;
  let closed = false;

  const stop = () => { if (timer) clearTimeout(timer); timer = null; };

  function compare(topic) {
    const snap = stateOf(topic === PREFIX ? null : topic.slice(PREFIX.length + 1));
    if (snap === undefined) { last.delete(topic); return; }
    const next = stableText(snap);
    const prev = last.get(topic);
    last.set(topic, next);
    if (prev === undefined || prev === next) return;
    topics.note(topic);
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
        if (!failed.has(topic)) { failed.add(topic); try { log?.(`${label}: ${e?.message ?? e}`); } catch { } }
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
