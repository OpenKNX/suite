const RETRY_MS = [1000, 2000, 5000, 15000, 60000, 300000];
const MAX_ATTEMPTS = 5;
const STABLE_MS = 30_000;
const SILENT_MS = 45_000;
const MAX_PROJECTS = 100;
const MAX_ID = 100;
const OPEN = 1;

export function clientsUrl(rel, href) {
  try {
    const url = new URL(rel, href);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = '';
    url.hash = '';
    return url.href;
  } catch { return null; }
}

export function createClientLink({ url, app, identity, projects = () => [], doc = globalThis.document, win = globalThis.window, WebSocketImpl = globalThis.WebSocket, retryMs = RETRY_MS }) {
  let socket = null;
  let sent = null;
  let started = false;
  let paused = false;
  let everOpen = false;
  let failed = 0;
  let step = 0;
  let retry = null;
  let stable = null;
  let silent = null;
  let forget = null;
  let linked = null;
  const subs = new Set();

  function tell(fn) {
    try { fn(linked); } catch { }
  }
  function setLinked(value) {
    if (linked === value) return;
    linked = value;
    for (const fn of [...subs]) tell(fn);
  }
  const visible = () => doc?.visibilityState !== 'hidden';
  function projectIds() {
    try { return [...new Set(projects())].filter((id) => typeof id === 'string' && id !== '' && id.length <= MAX_ID).slice(0, MAX_PROJECTS); } catch { return []; }
  }
  function send(message) {
    if (socket?.readyState !== OPEN) return;
    try { socket.send(JSON.stringify(message)); } catch { }
  }
  function hello(to) {
    if (socket !== to || to.readyState !== OPEN) return;
    sent = { visible: visible(), projects: projectIds() };
    send({ type: 'hello', app, windowId: identity.windowId, pageId: identity.pageId, ...sent });
  }
  function greet(to) {
    const go = () => { try { hello(to); } catch { } };
    Promise.resolve(identity.ready).then(go, go);
  }
  function report(key, value) {
    if (!sent || JSON.stringify(sent[key]) === JSON.stringify(value)) return;
    sent = { ...sent, [key]: value };
    send({ type: 'state', [key]: value });
  }

  function release() {
    clearTimeout(stable);
    clearTimeout(silent);
    const old = socket;
    socket = null;
    sent = null;
    return old;
  }
  function close(old) {
    try { old?.close(1000); } catch { }
  }
  function halt() {
    clearTimeout(retry);
    retry = null;
    close(release());
  }
  function reconnect() {
    if (!everOpen && ++failed >= MAX_ATTEMPTS) return;
    retry = setTimeout(connect, retryMs[Math.min(step++, retryMs.length - 1)]);
  }
  function listen() {
    clearTimeout(silent);
    silent = setTimeout(() => { close(release()); setLinked(false); reconnect(); }, SILENT_MS);
  }
  function connect() {
    retry = null;
    let next;
    try { next = new WebSocketImpl(url); } catch { setLinked(false); return; }
    socket = next;
    next.onopen = () => {
      if (socket !== next) return;
      everOpen = true;
      stable = setTimeout(() => { step = 0; }, STABLE_MS);
      listen();
      greet(next);
      setLinked(true);
    };
    next.onmessage = () => { if (socket === next) listen(); };
    next.onerror = () => { };
    next.onclose = () => {
      if (socket !== next) return;
      release();
      setLinked(false);
      reconnect();
    };
  }

  const onVisibility = () => {
    report('visible', visible());
    if (visible() && retry !== null) { clearTimeout(retry); connect(); }
  };
  const onHide = () => { paused = true; halt(); };
  const onShow = () => {
    if (!paused) return;
    paused = false;
    if (everOpen || failed < MAX_ATTEMPTS) connect();
  };

  return {
    get linked() { return linked; },
    subscribe(fn) {
      subs.add(fn);
      if (linked !== null) tell(fn);
      return () => subs.delete(fn);
    },
    start() {
      if (started || !url || typeof WebSocketImpl !== 'function') return;
      started = true;
      doc?.addEventListener('visibilitychange', onVisibility);
      win?.addEventListener('pagehide', onHide);
      win?.addEventListener('pageshow', onShow);
      forget = identity.onChange?.(() => { if (socket) greet(socket); });
      connect();
    },
    update() { if (sent) report('projects', projectIds()); },
    destroy() {
      started = true;
      doc?.removeEventListener('visibilitychange', onVisibility);
      win?.removeEventListener('pagehide', onHide);
      win?.removeEventListener('pageshow', onShow);
      forget?.();
      subs.clear();
      halt();
    },
  };
}
