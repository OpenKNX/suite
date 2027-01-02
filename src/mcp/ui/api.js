import { createAuth, AUTH_HEADER } from '../../shared/core/auth-session.js';
import { createWriteTracker } from '../../shared/core/write-tracker.js';
import { createBusy } from '../../shared/core/busy.js';
import { createUpdateClient } from '../../shared/core/update-client.js';
import { createMcpAccessClient } from '../../shared/core/mcp-access-client.js';
import { createMcpTokenClient } from '../../shared/core/mcp-token-client.js';
import { t } from '../../shared/ui/i18n.js';

const RETRY_MS = 2000;

export class ApiError extends Error {
  constructor(status, error = {}) {
    super(error.text ? t(error.text, error.params ?? undefined) : (error.msg ?? error.code ?? `HTTP ${status}`));
    this.name = 'ApiError';
    this.status = status;
    this.code = error.code ?? (status === 401 ? 'auth' : status === 429 ? 'throttle' : 'error');
  }
}

export function createApi({ fetchImpl = (...a) => fetch(...a), auth = createAuth() } = {}) {
  const busy = createBusy();
  const writes = createWriteTracker();

  async function send(path, { method = 'GET', headers = auth.header(), body, background = false, signal } = {}) {
    const reading = method === 'GET';
    const done = background ? null : busy.begin(undefined, reading ? 'read' : 'write');
    const sending = fetchImpl(path, {
      method, cache: 'no-store', credentials: 'same-origin', signal,
      headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!reading) writes.track(sending);
    try {
      const res = await sending;
      if (!background) busy.reached(![502, 503, 504].includes(res.status));
      return res;
    } catch (e) {
      if (!background) busy.reached(false);
      throw new ApiError(0, { code: 'network', msg: e?.message });
    } finally { done?.(); }
  }

  async function call(path, method = 'GET', body = undefined, { background = false } = {}) {
    const sent = auth.header()[AUTH_HEADER] ?? null;
    const res = await send(`api/${path}`, { method, body, background });
    let data = null;
    try { data = await res.json(); } catch { }
    if (!res.ok) {
      const error = new ApiError(res.status, data?.error ?? {});
      if (res.status === 401 && error.code === 'auth') auth.lost(sent);
      throw error;
    }
    return data;
  }

  async function status({ password } = {}) {
    const res = await send('api/auth', { headers: password !== undefined ? auth.headerFor(password) : auth.header() });
    let data = null;
    try { data = await res.json(); } catch { }
    if (!res.ok) throw new ApiError(res.status, data?.error ?? {});
    if (data?.required) auth.markRequired(true);
    return data;
  }

  function logEvents({ onOpen = () => {}, onEvent, onState = () => {} }) {
    let closed = false;
    let ac = null;
    let timer = null;
    let wake = () => {};
    const pause = () => new Promise((resolve) => { wake = resolve; timer = setTimeout(resolve, RETRY_MS); });
    (async () => {
      while (!closed) {
        ac = new AbortController();
        const sent = auth.header()[AUTH_HEADER] ?? null;
        try {
          const res = await fetchImpl('api/log/events', { cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'text/event-stream', ...auth.header() }, signal: ac.signal });
          if (res.status === 401) auth.lost(sent);
          if (res.ok && res.body) {
            onState('open');
            onOpen();
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buf = '';
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
              let i;
              while ((i = buf.indexOf('\n\n')) >= 0) {
                const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
                buf = buf.slice(i + 2);
                if (!data) continue;
                let event = null;
                try { event = JSON.parse(data); } catch { }
                if (event) onEvent(event);
              }
            }
          }
        } catch { }
        if (!closed) { onState('retry'); await pause(); }
      }
    })();
    return { close() { closed = true; clearTimeout(timer); wake(); ac?.abort(); } };
  }

  return {
    auth: {
      status,
      set: (password) => auth.set(password),
      clear: () => auth.clear(),
      onLost: (fn) => auth.onLost(fn),
      stash: () => auth.stash(),
      restore: () => auth.restore(),
      get active() { return auth.active; },
      header: () => auth.header(),
    },
    busy,
    update: createUpdateClient((method, sub) => fetchImpl(`../_update${sub}`, { method, cache: 'no-store', credentials: 'same-origin', headers: { ...auth.header() } })),
    watchWrites: () => writes.watch(),
    about: () => call('about'),
    language: { get: () => call('language', 'GET', undefined, { background: true }), set: (lang) => call('language', 'PUT', { lang }) },
    mcpAccess: createMcpAccessClient({ call: (method, path, body, opts) => call(path, method, body, opts) }),
    mcpToken: createMcpTokenClient({ call: (method, path, body, opts) => call(path, method, body, opts) }),
    log: {
      list: () => call('log', 'GET', undefined, { background: true }),
      settings: { get: () => call('log/settings', 'GET', undefined, { background: true }), set: (days) => call('log/settings', 'PUT', { days }) },
    },
    instructions: Object.fromEntries(['base', 'additional'].map((part) => [part, {
      get: () => call(`instructions/${part}`, 'GET', undefined, { background: true }),
      put: (body) => call(`instructions/${part}`, 'PUT', body),
    }])),
    logEvents,
  };
}
