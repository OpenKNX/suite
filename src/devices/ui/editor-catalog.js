import { t } from '../../shared/ui/i18n.js';
import { openWaitDialog } from './wait-dialog.js';

export const EDITOR_WAIT_MS = 300;

const entryText = ({ name, version, file } = {}) => {
  const app = [name, version].filter(Boolean).join(' ');
  if (!file) return app;
  return app ? t('{app}, Datei „{file}“', { app, file }) : t('Datei „{file}“', { file });
};
function resultText(res, name) {
  if (res.status === 'added') return t('{name} wurde in den Katalog des Editors übernommen.', { name });
  if (res.status === 'identical') return t('{name} ist im Katalog des Editors schon vorhanden. Es wurde nichts überschrieben.', { name });
  const entry = entryText(res.entry);
  if (res.status === 'superseded') {
    return entry ? t('{name}: Diese Produktdatei wurde im Katalog des Editors schon durch eine andere ersetzt ({entry}). Es wurde nichts überschrieben.', { name, entry })
      : t('{name}: Diese Produktdatei wurde im Katalog des Editors schon durch eine andere ersetzt. Es wurde nichts überschrieben.', { name });
  }
  return entry ? t('{name} wurde nicht übernommen: Der Katalog des Editors enthält diese Applikationsversion schon ({entry}).', { name, entry })
    : t('{name} wurde nicht übernommen: Der Katalog des Editors enthält diese Applikationsversion schon.', { name });
}

export function createEditorCatalog({ store, editor, onError = () => {}, setStatus = () => {}, isAlive = () => true, signal = new AbortController().signal }) {
  async function transfer(ref, fileName, hand) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    signal.addEventListener('abort', stop, { once: true });
    const wait = openWaitDialog({
      title: t('Wird in den Katalog des Editors übernommen …'), text: t('Die Produktdatei wird erstellt.'), icon: 'open-in-app',
      onCancel: stop, signal, delay: EDITOR_WAIT_MS,
    });
    const fail = (e) => { wait.close(); if (isAlive() && !ctl.signal.aborted) onError(e); return null; };
    try {
      let out;
      try { out = await store.knxprodExport({ ...ref, signal: ctl.signal }); } catch (e) { return fail(e); }
      if (!isAlive() || ctl.signal.aborted) return null;
      wait.lock(t('Der Editor importiert die Produktdatei. Das kann einen Moment dauern.'));
      let result;
      try { result = await hand({ blob: out.blob, name: out.name ?? `${String(fileName ?? '').replace(/\.zip$/i, '')}.nosign.knxprod` }); } catch (e) { return fail(e); }
      wait.close();
      return isAlive() ? { result, warnings: out.warnings ?? [] } : null;
    } finally {
      wait.close();
      signal.removeEventListener('abort', stop);
    }
  }

  async function toCatalog(ref, { name, fileName }) {
    const done = await transfer(ref, fileName, (file) => editor.toCatalog(file));
    if (!done) return;
    const { result, warnings } = done;
    for (const w of warnings) setStatus(t(w.text, w.params ?? undefined), 'hint');
    setStatus(resultText(result, name), result.status === 'added' && !warnings.length ? 'note' : 'hint');
    return result.status;
  }

  const toProject = async (ref, { fileName, projectId }) => Boolean(await transfer(ref, fileName, (file) => (projectId ? editor.load({ ...file, projectId }) : editor.toCatalog(file))));

  return { toCatalog, toProject };
}
