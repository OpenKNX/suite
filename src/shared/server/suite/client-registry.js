import crypto from 'node:crypto';

export const CLIENT_PING_MS = 15_000;
const APPS = ['start', 'editor', 'devices', 'virtual', 'mcp'];
const MAX_ID = 100;
const MAX_PROJECTS = 100;
const POLICY = 1008;
const GOING_AWAY = 1001;

const isId = (v) => typeof v === 'string' && v !== '' && v.length <= MAX_ID;
const isProjects = (v) => Array.isArray(v) && v.length <= MAX_PROJECTS && v.every(isId);
const optional = (v, ok) => v === undefined || ok(v);
const isFlag = (v) => typeof v === 'boolean';

export function createClientRegistry({ now = () => Date.now(), pingMs = CLIENT_PING_MS, maxClients = 1000, maxPerSession = 100, maxMessages = 200 } = {}) {
  const clients = new Set();
  const listeners = new Set();
  let closed = false;
  let greetings = 0;

  function changed() {
    for (const fn of [...listeners]) {
      try { Promise.resolve(fn()).catch(() => {}); } catch { }
    }
  }
  function shown(windowId) {
    let best = null;
    for (const c of clients) if (c.page?.windowId === windowId && !(best?.greeting > c.greeting)) best = c;
    return best;
  }
  const entry = (windowId) => { const c = shown(windowId); return c ? JSON.stringify([c.id, c.page]) : ''; };
  function update(windowIds, apply) {
    const before = windowIds.map(entry);
    apply();
    if (windowIds.some((w, i) => entry(w) !== before[i])) changed();
  }
  function remove(c) {
    if (!clients.has(c)) return;
    clearInterval(c.timer);
    update(c.page ? [c.page.windowId] : [], () => clients.delete(c));
  }
  const drop = (c, code) => { remove(c); c.conn.close(code); };

  function authorized(c) { try { return c.info.authorized() === true; } catch { return false; } }
  function check(c) {
    if (!c.greeted || !authorized(c)) return drop(c, POLICY);
    if (c.waiting) { remove(c); return c.conn.destroy(); }
    c.messages = 0;
    c.waiting = true;
    c.conn.ping();
    return c.conn.sendText('{"type":"alive"}');
  }

  function setPage(c, page, greeted = false) {
    const windowIds = [...new Set([c.page?.windowId ?? page.windowId, page.windowId])];
    update(windowIds, () => {
      c.page = page;
      if (greeted) c.greeting = ++greetings;
    });
  }
  function receive(c, text) {
    let m;
    try { m = JSON.parse(text); } catch { return false; }
    if (typeof m?.type !== 'string') return false;
    const { app, windowId, pageId, visible, projects } = m;
    if (m.type === 'hello') {
      if (!APPS.includes(app) || !isId(windowId) || !isId(pageId) || !isFlag(visible) || !optional(projects, isProjects)) return false;
      c.greeted = true;
      setPage(c, { app, windowId, pageId, visible, projects: projects ?? [] }, true);
    } else if (m.type === 'state') {
      if (!optional(visible, isFlag) || !optional(projects, isProjects)) return false;
      if (c.page) setPage(c, { ...c.page, visible: visible ?? c.page.visible, projects: projects ?? c.page.projects });
    }
    return true;
  }

  function add(conn, { session = null, address = '', userAgent = '', ownWindow = false, authorized: ok }) {
    if (closed || clients.size >= maxClients) return null;
    if (session !== null && [...clients].filter((c) => c.info.session === session).length >= maxPerSession) return null;
    const c = { conn, info: { session, address, userAgent, ownWindow, authorized: ok }, id: crypto.randomUUID(), since: now(), page: null, greeting: 0, greeted: false, waiting: false, messages: 0, timer: null };
    c.timer = setInterval(() => check(c), pingMs);
    c.timer.unref?.();
    clients.add(c);
    return {
      onText(text) { if (clients.has(c) && (++c.messages > maxMessages || !receive(c, text))) drop(c, POLICY); },
      onPong() { c.waiting = false; },
      onClose() { remove(c); },
    };
  }

  return {
    add,
    list: () => [...clients].filter((c) => c.page && shown(c.page.windowId) === c).map(({ id, since, page, info: { address, userAgent } }) => ({ id, ...page, projects: [...page.projects], address, userAgent, since })),
    onChange(fn) { const own = () => fn(); listeners.add(own); return () => { listeners.delete(own); }; },
    dropWhere(fn) { for (const c of [...clients]) if (fn({ session: c.info.session, ownWindow: c.info.ownWindow })) drop(c, POLICY); },
    closeAll() { closed = true; for (const c of [...clients]) drop(c, GOING_AWAY); },
  };
}
