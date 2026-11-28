import { el } from './dom.js';
import { t } from './i18n.js';
import { wheelStep } from './wheel-step.js';

export function parseNumber(text, integer = true) {
  const raw = String(text ?? '').trim();
  if (integer) return /^\d+$/.test(raw) ? Number(raw) : null;
  return /^-?\d+([.,]\d+)?$/.test(raw) ? Number(raw.replace(',', '.')) : null;
}

export function numberSpinner({ commitDelay = 400, id, value, min = null, max = null, step = 1, skip = null, integer = true, ariaLabel, title, disabled = false, extra = null, inputClass = '', boxClass = '', attrs = {}, upLabel, downLabel } = {}) {
  let lo = min, hi = max;
  const box = el('div', `ui-updown ui-updown-std ${boxClass}`.trim());
  const input = el('input', `ui-input ui-number ${inputClass}`.trim(), { type: 'text', inputmode: integer ? 'numeric' : 'decimal', id, value: value === undefined || value === null ? '' : String(value), disabled, 'aria-label': ariaLabel, title, ...attrs });
  const up = el('button', 'ui-updown-btn ui-updown-up', { type: 'button', tabindex: '-1', 'aria-label': upLabel ?? t('Erhöhen') });
  const down = el('button', 'ui-updown-btn ui-updown-down', { type: 'button', tabindex: '-1', 'aria-label': downLabel ?? t('Verringern') });
  let last = parseNumber(input.value, integer);

  const parse = () => parseNumber(input.value, integer);
  let timer = null;
  const sync = () => {
    const off = input.disabled || input.readOnly;
    const n = parse();
    box.classList.toggle('is-disabled', input.disabled);
    if (lo !== null) input.dataset.min = String(lo); else delete input.dataset.min;
    if (hi !== null) input.dataset.max = String(hi); else delete input.dataset.max;
    input.setAttribute('role', 'spinbutton');
    if (lo !== null) input.setAttribute('aria-valuemin', String(lo)); else input.removeAttribute('aria-valuemin');
    if (hi !== null) input.setAttribute('aria-valuemax', String(hi)); else input.removeAttribute('aria-valuemax');
    if (n !== null) input.setAttribute('aria-valuenow', String(n)); else input.removeAttribute('aria-valuenow');
    btns.hidden = input.readOnly;
    up.disabled = off || (n !== null && hi !== null && n >= hi);
    down.disabled = off || (n !== null && lo !== null && n <= lo);
  };
  const stepBy = (dir) => {
    if (input.disabled || input.readOnly) return;
    const n = parse();
    const from = n ?? last ?? (lo ?? 0);
    let next = Math.round((from + dir * step) * 1e10) / 1e10;
    if (skip && next >= skip[0] && next <= skip[1]) next = dir > 0 ? skip[1] + 1 : skip[0] - 1;
    if (lo !== null) next = Math.max(lo, next);
    if (hi !== null) next = Math.min(hi, next);
    if (next === from && n !== null) return;
    const comma = !integer && input.value.includes(',');
    input.value = comma ? String(next).replace('.', ',') : String(next);
    last = next;
    sync();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    clearTimeout(timer);
    if (commitDelay > 0) timer = setTimeout(flush, commitDelay);
    else { timer = null; input.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  function flush() {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  up.addEventListener('click', () => stepBy(1));
  down.addEventListener('click', () => stepBy(-1));
  input.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); stepBy(1); } else if (e.key === 'ArrowDown') { e.preventDefault(); stepBy(-1); } });
  input.addEventListener('input', sync);
  input.addEventListener('blur', flush);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') flush(); });
  input.addEventListener('change', () => { clearTimeout(timer); timer = null; const n = parse(); if (n !== null) last = n; sync(); });
  wheelStep(input, { step: stepBy, enabled: () => !input.disabled && !input.readOnly });
  const btns = el('span', 'ui-updown-btns', {}, up, down);
  box.append(input, ...(extra ? [extra] : []), btns);
  sync();
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); } });
  input.spinner = { sync };
  return {
    element: box, input, up, down, sync, flush,
    setRange(a, b) { lo = a; hi = b; sync(); },
    set(v) { input.value = v === null || v === undefined ? '' : String(v); const n = parse(); if (n !== null) last = n; sync(); },
  };
}
