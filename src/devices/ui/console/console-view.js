import { el } from '../../../shared/ui/dom.js';
import { createToolbarFit } from '../../../shared/ui/toolbar-fit.js';
import { t, tn, pt } from '../../../shared/ui/i18n.js';
import { writeClipboard } from '../../../shared/ui/app-context-menu.js';
import { createAnsiScreen, MAX_LINES } from './ansi-screen.js';
import { errorText } from '../labels.js';
import { notify } from '../dialog-kit.js';
import { keyData } from './console-keys.js';
import { pasteKeys } from '../../usb/console-text.mjs';

export const KEY_BATCH_MS = 15;
export const MAX_LINE = 255;
const PROMPT = '$ ';

export function statusText(state, reason) {
  if (state === 'connecting') return t('Verbinde …');
  if (state === 'open') return t('Verbunden');
  if (state === 'lost') return t('Getrennt – warte auf das Gerät …');
  if (state === 'busy') return t('Anschluss belegt');
  if (state === 'error') return t('Nicht verbunden');
  if (state === 'closed') {
    if (reason === 'unplugged' || reason === 'lost') return t('Gerät abgesteckt');
    if (reason === 'unreachable') return t('Gerät über das Netzwerk nicht erreichbar');
    if (reason === 'busy') return t('Anschluss belegt');
    if (reason === 'changed') return t('Am Anschluss hängt jetzt ein anderes Gerät');
    if (reason === 'client') return t('Getrennt');
    if (reason === 'flash') return t('Konsole für das Firmware-Update geschlossen');
    return t('Verbindung zum Programm verloren');
  }
  return '';
}

export function createConsoleView({ host, session: firstSession, label = '', toolsHost = null, onError = () => {}, setStatus = (text, art) => (art === true ? notify(text, { title: t('Fehler') }) : notify(text, { title: t('Hinweis') })), conn: firstConn = null }) {
  let session = firstSession;
  let conn = firstConn;
  let wanted = null;
  let switching = null;
  let pending = null;
  let alive = true;
  let pinned = true;
  let reasonNow = null;
  let focused = false;
  let keyBuf = '';
  let keyTimer = null;
  let sendChain = Promise.resolve();
  const ac = new AbortController();
  const { signal } = ac;

  const out = el('div', 'console-output', { role: 'textbox', tabindex: '0', 'aria-multiline': 'true', 'aria-readonly': 'false', 'aria-label': t('Konsole: Ausgabe und Eingabe'), spellcheck: 'false' });
  let net = false;
  const live = el('div', 'console-line');
  out.append(live);
  let typed = '';
  const inputRow = el('div', 'console-line console-input is-live');
  const drawInput = () => { inputRow.textContent = PROMPT + typed; };
  function applyMode() {
    net = session.kind === 'net';
    typed = '';
    drawInput();
    live.classList.toggle('is-live', !net);
    live.hidden = net && !live.textContent;
    if (net) out.append(inputRow); else inputRow.remove();
  }
  applyMode();

  const toggle = el('button', 'tool-btn', { type: 'button', 'data-action': 'toggle' }, el('span', 'mdi', { 'aria-hidden': 'true' }), el('span', 'tool-btn-text'));
  const clearBtn = el('button', 'tool-btn', { type: 'button', 'data-action': 'clear', title: t('Die Ausgabe leeren') }, el('span', 'mdi mdi-delete-outline', { 'aria-hidden': 'true' }), el('span', 'tool-btn-text', { text: t('Leeren') }));
  const copyBtn = el('button', 'tool-btn', { type: 'button', 'data-action': 'copy', title: t('Die ganze Ausgabe in die Zwischenablage kopieren') }, el('span', 'mdi mdi-content-copy', { 'aria-hidden': 'true' }), el('span', 'tool-btn-text', { text: t('Kopieren') }));
  const status = el('span', 'console-status', { role: 'status', 'aria-live': 'polite' });
  const tools = el('span', 'view-tools console-tools', {}, toggle, clearBtn, copyBtn, status);

  const element = el('div', 'view-frame console-frame', { 'data-console': label }, out);
  host.append(element);
  if (toolsHost) toolsHost.append(tools); else element.prepend(tools);
  toggle.dataset.fitPrio = '1';
  const toolFit = toolsHost ? createToolbarFit(tools, { room: () => toolsHost.clientWidth }) : null;

  const spanEl = (s) => el('span', `${s.fg ? `console-fg-${s.fg}` : ''}${s.bold ? ' console-bold' : ''}`.trim(), { text: s.text });
  const fill = (row, spans) => {
    row.className = `console-line${row === live && !net ? ' is-live' : ''}${spans.length === 1 && spans[0].note ? ' is-note' : ''}`;
    row.replaceChildren(...spans.map(spanEl));
  };
  const follow = () => { if (pinned) out.scrollTop = out.scrollHeight; };
  const screen = createAnsiScreen({
    maxLines: MAX_LINES,
    onCommit(spans, trimmed) {
      const row = el('div', 'console-line');
      fill(row, spans);
      live.before(row);
      for (let i = 0; i < trimmed; i += 1) { const first = out.firstElementChild; if (first && first !== live) first.remove(); }
    },
    onLive(spans) { fill(live, spans); if (net) live.hidden = !spans.length; follow(); },
  });
  out.addEventListener('scroll', () => { pinned = out.scrollTop + out.clientHeight >= out.scrollHeight - 4; }, { signal });

  function draw() {
    const s = session.state;
    const active = s === 'open' || s === 'lost' || s === 'busy' || s === 'connecting';
    toggle.querySelector('.mdi').className = `mdi mdi-${active ? 'connection' : 'power-plug-outline'}`;
    toggle.querySelector('.tool-btn-text').textContent = active ? pt('Konsole', 'Trennen') : pt('Konsole', 'Verbinden');
    toggle.title = active ? t('Die Konsole vom Gerät trennen') : t('Die Konsole mit dem Gerät verbinden');
    toggle.disabled = s === 'connecting' || switching !== null;
    status.textContent = statusText(s, reasonNow) + (s === 'open' && session.resetRisk ? ` – ${t('Das Öffnen kann den ESP32 neu gestartet haben')}` : '');
    status.classList.toggle('is-ok', s === 'open');
    status.classList.toggle('devices-warn', s === 'busy' || s === 'error' || s === 'closed' && reasonNow !== 'client' && reasonNow !== 'flash');
    out.classList.toggle('has-caret', focused && s === 'open');
    if (s !== 'open') keyBuf = '';
  }

  function onSession(ev) {
    if (!alive) return;
    if (ev.kind === 'data') {
      if (ev.dropped) screen.note(tn(ev.dropped, '1 Byte der Ausgabe ausgelassen (zu viel auf einmal)', '{n} Byte der Ausgabe ausgelassen (zu viel auf einmal)'));
      screen.write(ev.text);
      return;
    }
    reasonNow = ev.reason ?? null;
    if (ev.state === 'lost') screen.note(t('— Verbindung getrennt, warte auf das Gerät —'));
    else if (ev.state === 'open' && ev.reconnected) screen.note(t('— Verbindung wiederhergestellt —'));
    else if (ev.state === 'closed' && ev.reason === 'flash') screen.note(`— ${t('Konsole für das Firmware-Update geschlossen')} —`);
    else if (ev.state === 'closed' && ev.reason !== 'client') screen.note(`— ${statusText('closed', ev.reason)}${ev.reason === 'lost' && ev.detail && ev.detail !== 'closed' ? ` (${String(ev.detail).slice(0, 120)})` : ''} —`);
    else if (ev.state === 'error') {
      status.title = errorText(ev.error);
      screen.note(`— ${errorText(ev.error)} —`);
    }
    draw();
  }
  let offSession = session.on(onSession);

  function connect() {
    pending = (async () => {
      reasonNow = null;
      draw();
      const ok = await session.connect();
      if (alive) { draw(); if (ok) out.focus({ preventScroll: true }); }
      return ok;
    })();
    return pending;
  }

  async function runSwitch() {
    try {
      while (alive && wanted && wanted.way !== conn.way) {
        offSession();
        clearTimeout(keyTimer);
        keyTimer = null;
        keyBuf = '';
        await pending;
        await session.destroy();
        if (!alive) return;
        conn = wanted;
        wanted = null;
        session = conn.create();
        offSession = session.on(onSession);
        sendChain = Promise.resolve();
        reasonNow = null;
        status.title = '';
        pinned = true;
        applyMode();
        screen.note(`— ${t('Verbindungsweg gewechselt: {way}', { way: conn.name })} —`);
        follow();
        await connect();
      }
    } finally {
      switching = null;
      wanted = null;
      if (alive) draw();
    }
  }
  function switchTo(next) {
    if (!alive || !conn) return Promise.resolve();
    wanted = next;
    if (!switching) {
      if (next.way === conn.way) { wanted = null; return Promise.resolve(); }
      switching = runSwitch();
    }
    draw();
    return switching;
  }
  async function closeForFlash() {
    if (switching) { await switching; if (!alive || session.kind === 'net') return; }
    await session.closeForFlash();
  }
  toggle.addEventListener('click', () => { if (session.state === 'open' || session.state === 'lost' || session.state === 'busy') session.disconnect(); else connect(); }, { signal });
  clearBtn.addEventListener('click', () => { screen.clear(); out.replaceChildren(live, ...(net ? [inputRow] : [])); pinned = true; fill(live, []); if (net) live.hidden = true; }, { signal });
  copyBtn.addEventListener('click', async () => {
    const ok = await writeClipboard(screen.text());
    if (!ok && alive) setStatus(t('Kopieren nicht möglich – der Browser verweigert den Zugriff auf die Zwischenablage.'), true);
  }, { signal });

  const hint = (text) => setStatus(text, 'hint');
  function sendNow(data) {
    if (!data) return;
    pinned = true;
    follow();
    const s = session;
    sendChain = sendChain.then(async () => {
      if (!alive || s !== session || s.state !== 'open') return;
      try {
        await s.keys(data);
      } catch (err) {
        if (s !== session) return;
        if (err?.code === 'badText') hint(t('Die Eingabe ist leer, zu lang oder enthält nicht erlaubte Zeichen'));
        else if (err?.code === 'notConnected') draw();
        else if (err?.code === 'rateLimited') hint(t('Zu viele Eingaben auf einmal'));
        else { setStatus(errorText(err), true); onError(err); }
      }
    });
  }
  const NOT_SENT = () => t('Nicht verbunden – die Eingabe wird nicht gesendet');
  const setInput = (text) => {
    typed = text.slice(0, MAX_LINE);
    drawInput();
    pinned = true;
    follow();
    out.scrollLeft = 0;
  };
  function sendLine() {
    const line = typed;
    const s = session;
    setInput('');
    sendChain = sendChain.then(async () => {
      if (!alive || s !== session) return;
      try {
        await s.line(line);
      } catch (err) {
        if (!alive || s !== session) return;
        if (!typed) setInput(line);
        if (err?.code === 'badText' || err?.code === 'badLine') hint(t('Die Eingabe ist leer, zu lang oder enthält nicht erlaubte Zeichen'));
        else if (err?.code === 'notConnected') { draw(); hint(NOT_SENT()); }
        else if (err?.code === 'rateLimited') hint(t('Zu viele Eingaben auf einmal'));
        else { setStatus(errorText(err), true); onError(err); }
      }
    });
  }
  function typeLine(data) {
    if (session.state !== 'open') { hint(NOT_SENT()); return; }
    if (data === '\r\n') sendLine();
    else setInput(data === '\b' ? typed.slice(0, -1) : typed + data);
  }
  function flushKeys() {
    clearTimeout(keyTimer);
    keyTimer = null;
    const data = keyBuf;
    keyBuf = '';
    sendNow(data);
  }
  function typeKeys(data) {
    if (session.state !== 'open') { hint(t('Nicht verbunden – die Eingabe wird nicht gesendet')); return; }
    keyBuf += data;
    if (!keyTimer) keyTimer = setTimeout(flushKeys, KEY_BATCH_MS);
  }
  out.addEventListener('keydown', (e) => {
    const data = keyData(e);
    if (data === null) return;
    e.preventDefault();
    if (net) typeLine(data); else typeKeys(data);
  }, { signal });
  out.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') ?? '';
    const data = net ? text.split(/[\r\n]/, 1)[0].replace(/[^\x20-\x7e]/g, '') : pasteKeys(text);
    if (!data) return;
    if (session.state !== 'open') { hint(t('Nicht verbunden – die Eingabe wird nicht gesendet')); return; }
    if (net) { setInput(typed + data); return; }
    flushKeys();
    sendNow(data);
  }, { signal });
  out.addEventListener('focus', () => { focused = true; draw(); }, { signal });
  out.addEventListener('blur', () => { focused = false; draw(); }, { signal });
  out.addEventListener('click', () => { if (document.activeElement !== out && !(globalThis.getSelection?.()?.toString())) out.focus({ preventScroll: true }); }, { signal });

  draw();

  return {
    element, tools, screen,
    switchTo, closeForFlash,
    activate() { follow(); if (session.state === 'open') out.focus({ preventScroll: true }); },
    connect,
    destroy() {
      if (!alive) return;
      alive = false;
      clearTimeout(keyTimer);
      offSession();
      ac.abort();
      session.destroy();
      toolFit?.destroy();
      tools.remove();
      element.remove();
    },
  };
}
