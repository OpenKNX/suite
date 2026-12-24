import { el } from './dom.js';
import { t } from './i18n.js';
import { createDialogFrame } from './dialog-frame.js';
import { keyringPasswordField, keyringPasswordOk } from './keyring-dialog.js';

export const keyringNeedsUnlock = (k) => !!(k && k.exists && k.protected && k.locked && !k.damaged);

const ids = { n: 0 };

export function createKeyringUnlockDialog(host, { text = '', manualLabel = null, unlock, onClose } = {}) {
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  let busy = false;
  const id = `keyring-unlock-${++ids.n}`;
  const frame = createDialogFrame({ kind: 'info', size: 'm', title: t('Schlüsselbund entsperren'), icon: 'lock-outline', className: 'keyring-dialog keyring-unlock-dialog', enterSubmits: false, onCancel: () => done('cancelled') });
  const { inp, box } = keyringPasswordField(id, 'password');
  const error = el('div', 'form-error', { role: 'alert' });
  frame.body.append(el('p', 'keyring-note', { text }), el('label', 'keyring-label', { for: id, text: t('Passwort des Schlüsselbunds') }), box, error);
  const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('Entsperren') });
  const manual = manualLabel ? el('button', 'msg-btn', { type: 'button', 'data-action': 'manual', text: manualLabel }) : null;
  const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
  frame.setButtons([ok, ...(manual ? [manual] : []), cancel]);

  const check = () => { ok.disabled = busy || !keyringPasswordOk(inp.value); };
  const done = (v) => {
    if (closed) return;
    closed = true;
    frame.close();
    onClose?.(v);
    resolve(v);
  };
  const submit = async () => {
    if (ok.disabled) return;
    busy = true;
    check();
    error.textContent = '';
    try {
      await unlock?.(inp.value);
    } catch (e) {
      busy = false;
      if (closed) return;
      error.textContent = e?.message ?? String(e);
      check();
      inp.focus();
      inp.select();
      return;
    }
    done('unlocked');
  };

  inp.addEventListener('input', () => { error.textContent = ''; check(); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  ok.addEventListener('click', submit);
  manual?.addEventListener('click', () => done('manual'));
  cancel.addEventListener('click', () => done('cancelled'));
  check();
  frame.open(host);
  inp.focus();

  return { result, element: frame.dialog, destroy() { done('cancelled'); } };
}
