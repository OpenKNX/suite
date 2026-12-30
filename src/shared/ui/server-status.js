import { el } from './dom.js';
import { t } from './i18n.js';

export { createBusy } from '../core/busy.js';

export const SERVER_STATUS_MIN_MS = 250;

export function createServerStatus(host, busy) {
  host.replaceChildren(el('span', 'mdi mdi-server', { 'aria-hidden': 'true' }), ...['down', 'up'].map((d) => el('span', `mdi dir ${d} mdi-arrow-${d}-bold`, { 'aria-hidden': 'true' })));
  host.hidden = false;
  let timer = null;
  let shown = '';
  let linked = null;
  let offLink = null;
  const titles = () => ({
    '': linked === null ? t('Server: keine Anfrage') : linked ? t('Mit dem Server verbunden') : t('Keine Verbindung zum Server'),
    'is-read': t('Server: Daten werden gelesen …'),
    'is-write': busy.label || t('Server: wird gespeichert …'),
    'is-off': t('Server nicht erreichbar.'),
  });
  const paint = (st) => {
    shown = st;
    host.classList.remove('is-read', 'is-write', 'is-off');
    if (st) host.classList.add(st);
    describe();
  };
  const describe = () => {
    const text = titles()[shown];
    host.title = text;
    host.setAttribute('aria-label', text);
  };
  const wanted = () => {
    if (busy.count > 0) return busy.kinds.write ? 'is-write' : 'is-read';
    return busy.kinds.offline ? 'is-off' : '';
  };
  paint('');
  let since = 0;
  const off = busy.subscribe((n) => {
    clearTimeout(timer);
    timer = null;
    if (n > 0) {
      if (shown !== 'is-read' && shown !== 'is-write') since = Date.now();
      paint(wanted());
      return;
    }
    if (shown !== 'is-read' && shown !== 'is-write') { paint(wanted()); return; }
    timer = setTimeout(() => { timer = null; if (!busy.count) paint(wanted()); }, Math.max(0, SERVER_STATUS_MIN_MS - (Date.now() - since)));
  });
  return {
    attach(link) {
      if (!link?.subscribe) return;
      offLink?.();
      offLink = link.subscribe((value) => {
        linked = value;
        host.classList.toggle('is-linked', value === true);
        host.classList.toggle('is-unlinked', value === false);
        describe();
        if (value === true) busy.reached?.(true);
      });
    },
    refresh: describe,
    destroy() { clearTimeout(timer); timer = null; off?.(); offLink?.(); offLink = null; },
  };
}
