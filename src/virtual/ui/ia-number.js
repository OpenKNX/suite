import { el, t, wheelStep } from './bridge/editor-ui.mjs';

export const IA_NUMBER_MIN = 0;
export const IA_NUMBER_MAX = 255;
export const iaNumberError = () => t('Die Teilnehmernummer muss eine ganze Zahl von {min} bis {max} sein.', { min: IA_NUMBER_MIN, max: IA_NUMBER_MAX });
export const iaNumberValid = (text) => /^\d{1,3}$/.test(String(text).trim()) && Number(text) <= IA_NUMBER_MAX;

export function createIaNumber({ prefix, value = '', label, placeholder = '', readonly = false, title, onStep = null, onInput = null }) {
  const fixed = el('input', 'project-input project-address-bl virtual-ia-prefix', { type: 'text', value: prefix, readOnly: true, tabindex: '-1', 'aria-label': t('{label}: Bereich.Linie', { label }) });
  const input = el('input', 'ui-input ui-number project-address-num virtual-prop-input', { type: 'text', inputmode: 'numeric', value, placeholder, spellcheck: 'false', autocomplete: 'off', 'aria-label': label, 'data-prop': label });
  if (readonly) { input.readOnly = true; if (title) { input.title = title; fixed.title = title; } }
  const up = el('button', 'ui-updown-btn ui-updown-up', { type: 'button', tabindex: '-1', 'aria-label': t('Erhöhen') });
  const down = el('button', 'ui-updown-btn ui-updown-down', { type: 'button', tabindex: '-1', 'aria-label': t('Verringern') });
  const spin = el('div', `ui-updown${readonly ? ' is-disabled' : ''}`, {}, input, el('span', 'ui-updown-btns', {}, up, down));
  const sync = () => {
    const n = parseInt(input.value, 10);
    up.disabled = readonly || n >= IA_NUMBER_MAX;
    down.disabled = readonly || n <= IA_NUMBER_MIN;
  };
  const step = (d) => {
    if (readonly) return;
    const n = Math.min(IA_NUMBER_MAX, Math.max(IA_NUMBER_MIN, (parseInt(input.value, 10) || 0) + d));
    if (String(n) === input.value) return;
    input.value = String(n);
    sync();
    input.classList.remove('is-invalid');
    onInput?.();
    onStep?.(n);
  };
  for (const [b, d] of [[up, 1], [down, -1]]) {
    b.addEventListener('mousedown', (ev) => ev.preventDefault());
    b.addEventListener('click', () => step(d));
  }
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); step(ev.key === 'ArrowUp' ? 1 : -1); }
  });
  input.addEventListener('input', () => { sync(); });
  wheelStep(input, { step, enabled: () => !readonly });
  sync();
  const element = el('div', 'project-address virtual-ia-number', {}, fixed, el('span', 'project-address-dot', { text: '.' }), spin);
  return { element, input, invalid: (on) => { input.classList.toggle('is-invalid', on); spin.classList.toggle('is-invalid', on); } };
}
