import { createDialog } from '../../shared/ui/dialog.js';
import { loadingBox } from '../../shared/ui/loading-box.js';
import { t } from '../../shared/ui/i18n.js';

const LOCK_TEXT_MS = 300;

export function openWaitDialog({ title, text, icon = 'information-outline', onCancel, signal = null, delay = 0 }) {
  let dlg = null;
  let timer = null;
  let textTimer = null;
  let ended = false;
  let locked = false;
  const box = loadingBox(text, true);
  const setText = (next) => { box.querySelector('.devinfo-loading-text').textContent = next; };
  const buttons = () => [{ label: t('Abbrechen'), value: 'cancel', cancel: true, ariaDisabled: locked }];
  const show = () => {
    dlg = createDialog(document.body, { title, kind: 'info', icon, text: '', content: box, buttons: buttons() });
    dlg.update({ locked });
    dlg.result.then(() => { if (!ended) { ended = true; onCancel(); } });
  };
  const close = () => {
    ended = true;
    clearTimeout(timer);
    clearTimeout(textTimer);
    signal?.removeEventListener('abort', close);
    dlg?.destroy();
  };
  signal?.addEventListener('abort', close, { once: true });
  if (delay > 0) timer = setTimeout(show, delay); else show();
  return {
    lock(next) {
      if (ended) return;
      locked = true;
      if (!dlg) { setText(next); return; }
      dlg.update({ locked, buttons: buttons() });
      textTimer = setTimeout(() => setText(next), LOCK_TEXT_MS);
    },
    close,
  };
}
