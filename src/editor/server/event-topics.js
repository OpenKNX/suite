
export const MAX_TOPICS = 50;
const TOPIC_RE = /^(connections|progmode|(connections|monitor|values):[\s\S]{1,200})$/;

export const validTopics = (topics) => Array.isArray(topics) && topics.length <= MAX_TOPICS && topics.every((x) => typeof x === 'string' && TOPIC_RE.test(x));

export function createEventTopics({ events, waitMs = 200 }) {
  const subs = new Map();
  const pending = new Map();
  let closed = false;
  const listeners = [];
  const changed = () => { for (const fn of listeners) { try { fn(); } catch { } } };
  events.onClose((client) => { if (subs.delete(client)) changed(); });

  const has = (topic) => {
    for (const set of subs.values()) if (set.has(topic)) return true;
    return false;
  };

  function flush(topic) {
    pending.delete(topic);
    for (const [client, set] of subs) if (set.has(topic)) events.sendTo(client, 'changed', { topic });
  }

  return {
    set(client, topics) {
      if (!events.has(client)) return false;
      if (topics.length) subs.set(client, new Set(topics)); else subs.delete(client);
      changed();
      return true;
    },
    has,
    onChange(fn) { listeners.push(fn); },
    topics: (prefix) => [...new Set([...subs.values()].flatMap((s) => [...s]))].filter((x) => x.startsWith(prefix)),
    note(topic) {
      if (closed || pending.has(topic) || !has(topic)) return;
      const timer = setTimeout(() => flush(topic), waitMs);
      timer.unref?.();
      pending.set(topic, timer);
    },
    close() {
      closed = true;
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    },
  };
}
