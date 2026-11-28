import { el, NO_AUTOFILL } from './dom.js';
import { t } from './i18n.js';
import { uiSelect } from './ui-select.js';
import { createDialogFrame } from './dialog-frame.js';
import { addressField } from './address-field.js';
import { parseNumber } from './number-spinner.js';
import { defaultName, assignNumbers } from '../core/topology.js';

const ids = { n: 0 };

export function askTopologyAdd({ kind, title, under, medias, defaultMedium, min = 1, max = 15, taken = new Set(), prefix = '', suffix = '', label = (n) => String(n) }) {
  const uid = ++ids.n;
  const withNumbers = kind !== 'segment';
  const frame = createDialogFrame({ kind: 'info', size: 'm', title, icon: 'plus-circle-outline', className: 'add-dialog topology-add', enterSubmits: false, onCancel: () => done(null) });
  frame.titleEl.append(' ', el('span', 'add-dialog-under', { text: under }));
  frame.dialog.setAttribute('aria-label', `${title} ${under}`);
  const grid = el('div', 'add-dialog-rows', { role: 'group' });
  const group = el('fieldset', 'add-dialog-group');
  const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('OK') });
  const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
  frame.body.append(grid, ...(withNumbers ? [group] : []));
  frame.setButtons([ok, cancel]);

  let rows = [{ name: '', medium: defaultMedium }];
  let mode = 'fill';
  const firstFree = (() => { for (let n = min; n <= max; n++) if (!taken.has(n)) return n; return min; })();
  let start = firstFree;
  let field = null;
  let closed = false;
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  const done = (v) => { if (closed) return; closed = true; frame.close(); resolve(v); };

  function plan() {
    if (!withNumbers) return { numbers: null, message: '', where: '' };
    const r = assignNumbers({ count: rows.length, mode, start, taken, min, max });
    if (r.numbers) return { numbers: r.numbers, message: '', where: '' };
    const message = r.error === 'taken' ? t('{label} ist schon vergeben.', { label: label(r.n) })
      : r.error === 'range' ? t('Die Nummer muss zwischen {min} und {max} liegen.', { min, max })
        : t('Es sind nicht genug freie Nummern vorhanden.');
    return { numbers: null, message, where: r.error === 'full' && mode !== 'start' ? 'option' : 'field' };
  }
  const previewNumbers = () => (kind === 'segment' ? assignNumbers({ count: rows.length, mode: 'fill', taken, min, max }).numbers ?? [] : []);
  function check() {
    const { message, where } = plan();
    field?.setInvalid(where === 'field' ? message : '');
    group.querySelectorAll('.add-dialog-choice').forEach((c) => c.classList.toggle('is-invalid', where === 'option' && c.dataset.mode === mode));
    ok.disabled = !!message;
    if (message) ok.title = message; else ok.removeAttribute('title');
    const nums = previewNumbers();
    grid.querySelectorAll('.add-dialog-name').forEach((inp, i) => { inp.placeholder = defaultName(kind, rows[i].medium, t, nums[i] ?? ''); });
    return !message;
  }
  const submit = () => {
    if (!check()) return;
    const { numbers } = plan();
    done({ rows: rows.map((r, i) => ({ medium: r.medium, ...(r.name.trim() && { name: r.name.trim() }), ...(numbers && { number: numbers[i] }) })) });
  };

  function renderRows(focus = null) {
    const head = el('div', 'add-dialog-row is-head has-medium', {}, el('span', 'add-dialog-label', { text: t('Name') }), el('span', 'add-dialog-label', { text: t('Medientyp') }), el('span', 'add-dialog-label is-rows', { text: t('Reihen') }));
    const lines = rows.map((r, i) => {
      const name = el('input', 'add-dialog-name', { id: `topology-add-${uid}-name-${i}`, type: 'text', value: r.name, spellcheck: 'false', 'aria-label': t('Name'), ...NO_AUTOFILL });
      name.addEventListener('input', () => { r.name = name.value; });
      const sel = uiSelect('ui-select form-select', { 'aria-label': t('Medientyp') }, medias.map((m) => ({ value: m, label: m })));
      sel.value = r.medium;
      sel.addEventListener('change', () => { r.medium = sel.value; check(); });
      const remove = el('button', 'add-dialog-rowbtn', { type: 'button', title: t('Zeile entfernen'), 'aria-label': t('Zeile entfernen'), 'data-row': 'remove' }, el('span', 'mdi mdi-delete-outline'));
      if (rows.length < 2) remove.style.visibility = 'hidden';
      remove.addEventListener('click', () => { if (rows.length > 1) { rows.splice(i, 1); renderRows(Math.min(i, rows.length - 1)); } });
      const add = el('button', 'add-dialog-rowbtn', { type: 'button', title: t('Zeile darunter einfügen'), 'aria-label': t('Zeile darunter einfügen'), 'data-row': 'add' }, el('span', 'mdi mdi-plus'));
      add.addEventListener('click', () => { rows.splice(i + 1, 0, { name: r.name, medium: r.medium }); renderRows(i + 1); });
      return el('div', 'add-dialog-row has-medium', { 'data-index': String(i) }, name, sel, el('span', 'add-dialog-rowbtns', {}, remove, add));
    });
    grid.replaceChildren(head, ...lines);
    if (focus !== null) { const n = grid.querySelectorAll('.add-dialog-name')[focus]; n?.focus(); n?.select(); }
    check();
  }

  function renderGroup() {
    const name = `topology-add-${uid}-mode`;
    field = addressField({ value: start, min, max, prefix, suffix, commitDelay: 0, ariaLabel: t('Starte mit') });
    const pick = () => { if (mode !== 'start') { mode = 'start'; startRadio.checked = true; } const n = parseNumber(field.input.value); start = n === null ? NaN : n; check(); };
    for (const ev of ['input', 'change']) field.element.addEventListener(ev, pick);
    const radio = (value, text, extra = null) => {
      const r = el('input', 'add-dialog-radio', { type: 'radio', name, value, id: `${name}-${value}` });
      r.checked = mode === value;
      r.addEventListener('change', () => { if (r.checked) { mode = value; check(); } });
      return { r, node: el('div', 'add-dialog-choice', { 'data-mode': value }, r, el('label', '', { for: `${name}-${value}`, text }), extra) };
    };
    const fill = radio('fill', t('Auffüllen (erste freie)'));
    const append = radio('append', t('Anhängen'));
    const starting = radio('start', t('Starte mit'), field.element);
    const startRadio = starting.r;
    group.replaceChildren(el('legend', 'add-dialog-legend', { text: t('Adresse erzeugen') }), fill.node, append.node, starting.node);
  }

  ok.addEventListener('click', submit);
  cancel.addEventListener('click', () => done(null));
  frame.dialog.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input[type="text"]')) { e.preventDefault(); e.target.dispatchEvent(new Event('change')); if (!ok.disabled) submit(); } });

  if (withNumbers) renderGroup();
  renderRows();
  frame.open(document.body);
  const first = grid.querySelector('.add-dialog-name');
  first?.focus();
  return result;
}
