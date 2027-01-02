import { el, NO_AUTOFILL } from './dom.js';
import { t } from './i18n.js';

export function createInputButton({ id, type = 'text', value = '', readOnly = false, icon, text, title, onClick } = {}) {
  const clickable = !!(readOnly && onClick);
  const popup = clickable ? 'dialog' : undefined;
  const input = el('input', 'input-button-input', { id, type, readonly: readOnly, spellcheck: 'false', 'aria-haspopup': popup, ...NO_AUTOFILL });
  input.value = value;
  const button = el('button', 'input-button-action', { type: 'button', title, 'aria-label': text ? undefined : title, 'aria-haspopup': popup, tabindex: clickable ? '-1' : undefined });
  const element = el('div', 'input-button', {}, input, button);
  element.classList.toggle('is-clickable', clickable);
  element.classList.toggle('is-readonly', readOnly && !clickable);

  const setIcon = (name) => {
    button.classList.remove('has-text');
    button.replaceChildren(el('span', `mdi mdi-${name}`, { 'aria-hidden': 'true' }));
  };
  if (text) { button.classList.add('has-text'); button.textContent = text; } else if (icon) setIcon(icon);

  const setDisabled = (on) => {
    input.disabled = button.disabled = !!on;
    element.classList.toggle('is-disabled', !!on);
  };

  const fire = (e) => { if (!button.disabled) onClick?.(e); };
  if (clickable) {
    element.addEventListener('click', fire);
    input.addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      if (!e.repeat) fire(e);
    });
  } else button.addEventListener('click', fire);

  return { element, input, button, setIcon, setDisabled };
}

export function createPasswordInput(opts = {}) {
  const field = createInputButton({ ...opts, type: 'password', icon: 'eye-outline', title: t('Passwort anzeigen'), text: undefined, onClick: undefined });
  const { element, input, button } = field;
  element.classList.add('is-password');
  button.setAttribute('aria-pressed', 'false');
  button.tabIndex = -1;
  button.addEventListener('mousedown', (e) => e.preventDefault());
  button.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    const label = show ? t('Passwort verbergen') : t('Passwort anzeigen');
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(show));
    field.setIcon(show ? 'eye-off-outline' : 'eye-outline');
    input.focus();
  });
  return field;
}
