import { t, tn } from '../../shared/ui/i18n.js';
import { createFormDialog } from '../../shared/ui/form-dialog.js';
import { viewStorage } from '../../shared/platform/view-storage.js';
import { parseLine } from '../../shared/core/line-scan.js';
import { errorText } from './labels.js';

export const LINE_KEY = 'openknx.devices.busScanLine';
const ICON = 'radar';

const storedLine = () => { try { return viewStorage().getItem(LINE_KEY) ?? ''; } catch { return ''; } };
const rememberLine = (line) => { try { viewStorage().setItem(LINE_KEY, line); } catch { } };
const lineOf = (text) => { const ln = parseLine(text); return ln ? `${ln.b}.${ln.l}` : null; };

export function openBusScanDialog({ store, onError = () => {} }) {
  return store.state.busScan?.running ? progressDialog(store, onError) : startDialog(store);
}

function startDialog(store) {
  let started = false;
  let dlg = null;
  const lineStep = () => ({
    text: '',
    fields: [{ key: 'line', label: t('Linie'), value: storedLine(), placeholder: '1.0', required: true }],
    okLabel: t('Scannen'),
    validate: (v) => (v.line.trim() && !lineOf(v.line) ? t('Die Linie hat die Form Bereich.Linie (0–15.0–15), z. B. 1.0') : ''),
    note: (v) => { const line = lineOf(v.line ?? ''); return line ? t('prüft {from} bis {to}', { from: `${line}.0`, to: `${line}.255` }) : ''; },
    onSubmit: async (v) => {
      const line = lineOf(v.line);
      rememberLine(line);
      try { await store.busScan(line); } catch (e) { return errorText(e); }
      started = true;
      return '';
    },
  });
  const catalogStep = () => ({
    text: t('Der Katalog ist noch nicht geladen. Erst mit ihm lassen sich OpenKNX-Geräte erkennen.'),
    fields: [],
    okLabel: t('Katalog laden'),
    validate: null,
    note: null,
    onSubmit: async () => {
      try {
        await store.loadCatalog();
        if (!store.state.catalogModel) await store.refreshCatalog({ force: true });
      } catch (e) { return errorText(e); }
      if (!store.state.catalogModel) {
        const error = store.state.catalog?.error;
        return error?.text ? t(error.text, error.params ?? undefined) : t('Der Katalog konnte nicht geladen werden.');
      }
      dlg.update(lineStep());
      queueMicrotask(() => { const input = dlg.element.querySelector('.form-input'); input?.focus(); input?.select(); });
      return false;
    },
  });
  const loaded = Boolean(store.state.catalogModel);
  dlg = createFormDialog(document.body, { title: t('Bus-Scan'), icon: ICON, size: 's', ...(loaded ? lineStep() : catalogStep()) });
  if (!loaded) dlg.element.querySelector('.msg-btn.is-primary')?.focus();
  return { result: dlg.result.then(() => (started ? 'started' : null)), destroy: () => dlg.destroy() };
}

function progressDialog(store, onError) {
  const text = () => {
    const s = store.state.busScan;
    return `${t('Linie {line}: {done} von {total} Adressen geprüft.', { line: s.line, done: s.done, total: s.total })} ${tn(s.answered, '{n} Gerät hat bisher geantwortet.', '{n} Geräte haben bisher geantwortet.')}`;
  };
  const dlg = createFormDialog(document.body, {
    title: t('Bus-Scan'), icon: ICON, kind: 'info', size: 's', text: text(),
    choices: [{ label: t('Scan abbrechen'), value: 'cancel' }, { label: t('Schließen'), value: null, primary: true }],
  });
  const off = store.on((ev) => {
    if (ev.kind !== 'busscan' && ev.kind !== 'loaded') return;
    if (store.state.busScan?.running) dlg.update({ text: text() });
    else dlg.destroy();
  });
  const result = dlg.result.then(async (choice) => {
    off();
    if (choice === 'cancel') { try { await store.cancelBusScan(); } catch (e) { onError(e); } }
    return null;
  });
  return { result, destroy: () => dlg.destroy() };
}
