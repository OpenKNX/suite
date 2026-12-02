import { createImportDialog } from './import-dialog.js';
import { tn } from './i18n.js';

export const OPEN_DELAY = 300;
export const RETRY = 100;
export const MIN_SHOWN = 600;

export function createCatalogAddProgress(host, { title, labels, openDelay = OPEN_DELAY, minShown = MIN_SHOWN, cancellable = true, holdOnWarning = false }) {
  const rows = labels.map(() => ({ state: 'waiting', text: '' }));
  let dlg = null;
  let openedAt = 0;
  let timer = null;
  let ended = false;
  const apply = (i) => { if (dlg && !dlg.closed) dlg.set(i, { state: rows[i].state, text: rows[i].text }); };
  const open = () => {
    timer = null;
    if (ended) return;
    if (host.ownerDocument.querySelector('dialog[open]')) { timer = setTimeout(open, RETRY); return; }
    build();
  };
  const build = () => {
    dlg = createImportDialog(host, { title, steps: [], log: true, total: labels.length });
    if (!cancellable) dlg.update({ cancellable: false });
    openedAt = Date.now();
    labels.forEach((label, i) => dlg.add({ label, state: rows[i].state, text: rows[i].text }));
  };
  timer = setTimeout(open, openDelay);
  const set = (i, state, text = '') => { rows[i] = { state, text }; apply(i); };

  const api = {
    start: (i, text) => set(i, 'running', text),
    ok: (i, text) => set(i, 'ok', text),
    warn: (i, text) => set(i, 'warning', text),
    error: (i, text) => set(i, 'error', text),
    skip: (i) => { set(i, 'cancelled'); },
    get cancelled() { return !!dlg?.cancelled; },
    get failed() { return rows.filter((r) => r.state === 'error').length; },
    async finish() {
      if (timer) { clearTimeout(timer); timer = null; }
      ended = true;
      const hold = () => api.failed || (holdOnWarning && rows.some((r) => r.state === 'warning'));
      if (!dlg && hold()) build();
      if (!dlg || dlg.closed) return;
      const wait = openedAt + minShown - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (dlg.closed) return;
      const failed = api.failed;
      const warned = holdOnWarning ? rows.filter((r) => r.state === 'warning').length : 0;
      if (!failed && !warned) { dlg.destroy(); return; }
      if (!failed) dlg.finish(tn(warned, '1 von {total} Einträgen mit Hinweis beendet.', '{n} von {total} Einträgen mit Hinweis beendet.', { total: labels.length }));
      else dlg.finish(tn(failed, '1 von {total} Einträgen mit Fehler beendet.', '{n} von {total} Einträgen mit Fehler beendet.', { total: labels.length }));
      await dlg.result;
    },
    destroy() {
      if (timer) { clearTimeout(timer); timer = null; }
      ended = true;
      dlg?.destroy();
    },
  };
  return api;
}
