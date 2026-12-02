import { el, NO_AUTOFILL } from './dom.js';
import { t } from './i18n.js';

function partsOf(style, max) {
  if (style === 'Free') return [{ max: max ?? 65535, label: t('Adresse') }];
  if (style === 'TwoLevel') return [{ max: 31, label: t('Hauptgruppe') }, { max: max ?? 2047, label: t('Untergruppe') }];
  return [{ max: 31, label: t('Hauptgruppe') }, { max: 7, label: t('Mittelgruppe') }, { max: max ?? 255, label: t('Untergruppe') }];
}

export function createGaInput({ style = 'ThreeLevel', value = '', max, onInput, drop } = {}) {
  const parts = partsOf(style, max).map((p) => ({ ...p, digits: String(p.max).length }));
  const root = el('span', 'ga-input', { role: 'group', 'data-style': style });
  const inputs = parts.map((p) => el('input', 'ga-input-part', {
    type: 'text', inputmode: 'numeric', maxlength: String(p.digits), 'aria-label': p.label, spellcheck: 'false', ...NO_AUTOFILL,
  }));
  inputs.forEach((inp, i) => {
    inp.style.width = `${parts[i].digits + 0.5}ch`;
    if (i) root.append(el('span', 'ga-input-sep', { text: '/', 'aria-hidden': 'true' }));
    root.append(inp);
  });

  let dropBtn = null;
  if (drop) {
    dropBtn = el('button', 'ga-input-drop', { type: 'button', tabindex: '-1', title: drop.title ?? '', 'aria-label': drop.title ?? '', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' },
      el('span', 'mdi mdi-chevron-down', { 'aria-hidden': 'true' }));
    dropBtn.addEventListener('click', () => drop.onClick?.());
    root.classList.add('has-drop');
    root.append(dropBtn);
  }

  const emit = () => onInput?.(getValue());
  function getValue() {
    const vals = inputs.map((i) => i.value);
    if (vals.every((v) => v === '')) return '';
    return vals.join('/');
  }
  const goto = (i, atEnd) => {
    const inp = inputs[i];
    if (!inp) return;
    inp.focus();
    if (atEnd) inp.setSelectionRange(inp.value.length, inp.value.length);
    else inp.setSelectionRange(0, inp.value.length);
  };
  function fill(text, from = 0) {
    const tokens = style === 'Free' ? [String(text).replace(/\D/g, '')] : String(text).split(/[\s/.]+/).map((s) => s.replace(/\D/g, '')).filter(Boolean);
    let i = from;
    for (const tok of tokens) {
      if (i >= inputs.length) break;
      inputs[i].value = tok.slice(0, parts[i].digits);
      i += 1;
    }
    return Math.min(i, inputs.length) - 1;
  }

  inputs.forEach((inp, i) => {
    const last = i === inputs.length - 1;
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('input', () => {
      const clean = inp.value.replace(/\D/g, '');
      if (clean !== inp.value) inp.value = clean;
      if (!last && clean !== '' && inp.selectionStart === clean.length && (clean.length >= parts[i].digits || Number(clean) * 10 > parts[i].max)) goto(i + 1, false);
      emit();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/' || e.key === '.') { e.preventDefault(); if (!last) goto(i + 1, false); return; }
      if (e.key.length === 1 && !/\d/.test(e.key)) { e.preventDefault(); return; }
      const atStart = inp.selectionStart === 0 && inp.selectionEnd === 0;
      const atEnd = inp.selectionStart === inp.value.length && inp.selectionEnd === inp.value.length;
      if (e.key === 'Backspace' && inp.value === '' && i > 0) { e.preventDefault(); goto(i - 1, true); emit(); }
      else if (e.key === 'ArrowLeft' && atStart && i > 0) { e.preventDefault(); goto(i - 1, true); }
      else if (e.key === 'ArrowRight' && atEnd && !last) { e.preventDefault(); inputs[i + 1].focus(); inputs[i + 1].setSelectionRange(0, 0); }
    });
    inp.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text') ?? '';
      if (!/\d/.test(text)) { e.preventDefault(); return; }
      e.preventDefault();
      goto(fill(text, i), true);
      emit();
    });
  });
  const focusEdge = () => goto((inputs.findIndex((x) => x.value === '') + inputs.length) % inputs.length, false);
  root.addEventListener('mousedown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    if (dropBtn?.contains(e.target)) return;
    focusEdge();
  });

  function setValue(v) {
    for (const inp of inputs) inp.value = '';
    if (v !== null && v !== undefined && v !== '') fill(String(v), 0);
  }
  setValue(value);

  return {
    element: root,
    getValue,
    get value() { return getValue(); },
    set value(v) { setValue(v); },
    setValue,
    focus() { goto(0, false); },
    select() { goto(0, false); },
    focusEdge,
    setReadOnly(on) { for (const inp of inputs) inp.readOnly = !!on; root.classList.toggle('is-readonly', !!on); },
    setInvalid(on) { root.classList.toggle('is-invalid', !!on); },
    setDropOpen(on) { if (!dropBtn) return; root.classList.toggle('is-open', !!on); dropBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); },
    setDropDisabled(on) { if (dropBtn) dropBtn.disabled = !!on; },
    destroy() { root.remove(); },
  };
}
