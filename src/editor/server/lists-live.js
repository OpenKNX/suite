export function createListsLive({ send, wanted = () => true, waitMs = 300, minorMs = 5000 }) {
  const lists = new Map();
  let closed = false;

  function flush(what) {
    const x = lists.get(what);
    x.timer = null;
    x.sentAt = Date.now();
    try { send('listChanged', { what }); } catch { }
  }

  const listens = () => { try { return !!wanted(); } catch { return true; } };

  return {
    note(what, { minor = false } = {}) {
      if (closed || !listens()) return;
      let x = lists.get(what);
      if (!x) lists.set(what, x = { timer: null, due: 0, sentAt: -Infinity });
      const now = Date.now();
      const delay = minor ? Math.max(waitMs, Math.min(minorMs, x.sentAt + minorMs - now)) : waitMs;
      if (x.timer && x.due <= now + delay) return;
      clearTimeout(x.timer);
      x.due = now + delay;
      x.timer = setTimeout(() => flush(what), delay);
      x.timer.unref?.();
    },
    close() {
      closed = true;
      for (const x of lists.values()) clearTimeout(x.timer);
      lists.clear();
    },
  };
}
