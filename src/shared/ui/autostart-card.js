import { el } from './dom.js';
import { t } from './i18n.js';
import { sectionHead } from './settings-card.js';

const GONE = new Set(['forbidden', 'unsupported']);

export function createAutostartCard(host, { bridge, fail, id = 'settings-autostart', doc = document }) {
  const ac = new AbortController();
  let state = null;
  let last = 0;
  let busy = false;

  const box = el('input', 'form-check', { type: 'checkbox', id: `${id}-on` });
  const info = el('p', 'settings-hint', { id: `${id}-info`, text: t('Die Suite startet dann ohne Fenster, nur mit dem Symbol neben der Uhr. So ist sie zum Beispiel für MCP erreichbar.') });
  const system = el('p', 'settings-hint is-warning', { id: `${id}-system`, role: 'status', hidden: true });
  const node = el('section', 'settings-section', { 'data-section': 'autostart' }, sectionHead('login', t('Autostart')),
    el('div', 'project-setting', {}, el('label', 'settings-check', {}, box, el('span', '', { text: t('Beim Anmelden starten') })), info, system));

  const moveFirst = () => t('Bitte zuerst die App in den Ordner „Programme“ verschieben.');
  function hintText(hint) {
    if (hint === 'applications-folder') return moveFirst();
    if (hint === 'requires-approval') return t('Bitte den Autostart in den Systemeinstellungen unter „Anmeldeobjekte“ freigeben.');
    return '';
  }
  function render() {
    if (!state) { node.remove(); return; }
    box.checked = state.enabled;
    box.disabled = busy || (state.hint === 'applications-folder' && !state.enabled);
    const text = hintText(state.hint);
    if (system.textContent !== text) system.textContent = text;
    system.hidden = !text;
    box.setAttribute('aria-describedby', text ? `${info.id} ${system.id}` : info.id);
    if (!node.isConnected) host.append(node);
  }
  const answerOf = async (run) => { try { return (await run()) ?? { error: 'failed' }; } catch { return { error: 'failed' }; } };

  async function refresh() {
    if (busy || ac.signal.aborted) return;
    const n = ++last;
    const answer = await answerOf(() => bridge.get());
    if (n !== last) return;
    if (GONE.has(answer.error)) state = null;
    else if (!answer.error) state = answer.state ?? null;
    else return;
    render();
  }

  async function toggle() {
    const wanted = box.checked;
    const focused = doc.activeElement === box;
    const n = ++last;
    busy = true;
    box.disabled = true;
    const answer = await answerOf(() => bridge.set(wanted));
    if (n !== last) return;
    busy = false;
    if (!answer.error) state = answer.state ?? null;
    else if (GONE.has(answer.error)) state = null;
    render();
    if (focused && !box.disabled && (!doc.activeElement || doc.activeElement === doc.body)) box.focus();
    if (answer.error && !GONE.has(answer.error)) {
      fail(answer.error === 'applications-folder' ? moveFirst() : t('Der Autostart konnte nicht geändert werden.'));
      refresh();
    }
  }

  box.addEventListener('change', toggle);
  doc.defaultView.addEventListener('focus', refresh, { signal: ac.signal });
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState !== 'hidden') refresh(); }, { signal: ac.signal });
  refresh();

  return {
    destroy() {
      last += 1;
      ac.abort();
      node.remove();
    },
  };
}
