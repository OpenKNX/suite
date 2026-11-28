import { el, NO_AUTOFILL } from './dom.js';
import { spinArrow } from './project-props.js';
import { t } from './i18n.js';
import { wheelStep } from './wheel-step.js';
import { uiSelect, boxedSelect } from './ui-select.js';
import { createDialogFrame } from './dialog-frame.js';

const ids = { n: 0 };

export function addNumberField(value, { min, max, label, disabled = false, cls = '', onChange }) {
  const fb = Math.min(max, Math.max(min, 0));
  const inp = el('input', `add-dialog-num ${cls}`.trim(), { type: 'text', inputmode: 'numeric', value: String(value), spellcheck: 'false', 'aria-label': label, ...NO_AUTOFILL });
  inp.disabled = disabled;
  const sync = () => {
    const n = parseInt(inp.value, 10);
    up.disabled = disabled || !(n < max);
    down.disabled = disabled || !(n > min);
  };
  const set = (n) => { const v = Math.min(max, Math.max(min, n)); inp.value = String(v); sync(); onChange(v); };
  const spinBtn = (dir, title) => {
    const b = el('button', `project-spin-btn is-${dir}`, { type: 'button', tabindex: '-1', title, 'aria-label': title }, spinArrow(dir));
    b.addEventListener('click', () => set((parseInt(inp.value, 10) || fb) + (dir === 'up' ? 1 : -1)));
    return b;
  };
  const up = spinBtn('up', t('Erhöhen'));
  const down = spinBtn('down', t('Verringern'));
  inp.addEventListener('input', () => { const n = parseInt(inp.value, 10); if (Number.isInteger(n)) onChange(Math.min(max, Math.max(min, n))); sync(); });
  inp.addEventListener('change', () => set(parseInt(inp.value, 10) || fb));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set((parseInt(inp.value, 10) || fb) + (e.key === 'ArrowUp' ? 1 : -1)); }
  });
  wheelStep(inp, { step: (d) => set((parseInt(inp.value, 10) || fb) + d), enabled: () => !disabled });
  sync();
  return { box: el('span', 'add-dialog-spin', {}, inp, el('span', 'project-spin', {}, up, down)), input: inp };
}

export function createAddDialog(host, initial = {}) {
  let props = { title: '', sub: '', rows: [{ count: 1, name: '' }], max: 255, startMax: 255, address: false, usages: null, onClose: null, ...initial };
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  let rows = (props.rows?.length ? props.rows : [{ count: 1, name: '' }]).map((r) => ({ count: clampCount(r.count), name: r.name ?? '', usage: r.usage ?? '' }));
  let mode = 'fill';
  let start = 0;
  let offset = 1;
  let pasteCount = 1;
  const uid = ++ids.n;

  function clampCount(v) {
    const n = parseInt(v, 10);
    return Number.isInteger(n) ? Math.min(props?.max ?? 255, Math.max(1, n)) : 1;
  }

  const frame = createDialogFrame({ kind: 'info', size: 'm', title: props.title, icon: props.paste ? 'content-paste' : 'plus-circle-outline', className: 'add-dialog', enterSubmits: false, onCancel: () => done(null) });
  const dlg = frame.dialog;
  const subEl = el('p', 'add-dialog-sub');
  const grid = el('div', 'add-dialog-rows', { role: 'group' });
  const group = el('fieldset', 'add-dialog-group');
  const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('OK') });
  const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
  frame.body.append(subEl, grid, group);
  frame.setButtons([ok, cancel]);

  const done = (v) => {
    if (closed) return;
    closed = true;
    frame.close();
    props.onClose?.(v);
    resolve(v);
  };
  const values = () => (props.paste ? { count: pasteCount, mode, start, offset } : { rows: rows.map((r) => ({ count: r.count, name: r.name.trim(), ...(props.usages && { usage: r.usage }) })), ...((props.address || props.paste) && { mode, start }) });
  const submit = () => done(values());

  const numField = addNumberField;

  function renderRows(focus = null) {
    if (props.paste) {
      const num = numField(pasteCount, { min: 1, max: props.max, label: t('Anzahl Objekte'), onChange: (v) => { pasteCount = v; } });
      num.input.id = `add-${uid}-count-0`;
      grid.replaceChildren(el('div', 'add-dialog-row is-paste', {}, el('label', 'add-dialog-label is-count', { for: num.input.id, text: t('Anzahl Objekte') }), num.box));
      return;
    }
    const head = el('div', 'add-dialog-row is-head', {},
      el('label', 'add-dialog-label is-count', { for: `add-${uid}-count-0`, text: t('Anzahl') }),
      el('label', 'add-dialog-label is-name' + (props.usages ? ' has-usage' : ''), { for: `add-${uid}-name-0`, text: t('Name') }),
      ...(props.usages ? [el('label', 'add-dialog-label is-usage', { for: `add-${uid}-usage-0`, text: t('Nutzung') })] : []),
      el('span', 'add-dialog-label is-rows', { text: t('Reihen') }));
    const lines = rows.map((r, i) => {
      const num = numField(r.count, { min: 1, max: props.max, label: t('Anzahl'), onChange: (v) => { r.count = v; } });
      num.input.id = `add-${uid}-count-${i}`;
      const name = el('input', 'add-dialog-name' + (props.usages ? ' has-usage' : ''), { id: `add-${uid}-name-${i}`, type: 'text', value: r.name, spellcheck: 'false', 'aria-label': t('Name'), ...NO_AUTOFILL });
      name.addEventListener('input', () => { r.name = name.value; });
      const plus = el('button', 'add-dialog-rowbtn', { type: 'button', title: t('Reihe hinzufügen'), 'aria-label': t('Reihe hinzufügen'), 'data-row': 'add' }, el('span', '', { text: '+' }));
      const minus = el('button', 'add-dialog-rowbtn', { type: 'button', title: t('Reihe entfernen'), 'aria-label': t('Reihe entfernen'), 'data-row': 'remove' }, el('span', '', { text: '-' }));
      minus.disabled = rows.length < 2;
      plus.addEventListener('click', () => { rows.splice(i + 1, 0, { count: 1, name: r.name, usage: r.usage }); renderRows(i + 1); });
      minus.addEventListener('click', () => { if (rows.length < 2) return; rows.splice(i, 1); renderRows(Math.min(i, rows.length - 1)); });
      let usage = null;
      if (props.usages) {
        usage = uiSelect('project-input project-select add-dialog-usage', { id: `add-${uid}-usage-${i}`, 'aria-label': t('Nutzung') }, props.usages);
        usage.value = r.usage;
        usage.addEventListener('change', () => { r.usage = usage.value; });
      }
      return el('div', 'add-dialog-row', { 'data-index': String(i) }, num.box, name, ...(usage ? [boxedSelect(usage)] : []), el('span', 'add-dialog-rowbtns', {}, plus, minus));
    });
    grid.replaceChildren(head, ...lines);
    if (focus !== null) {
      const name = grid.querySelectorAll('.add-dialog-name')[focus];
      name?.focus();
      name?.select();
    }
  }

  function renderGroup() {
    group.hidden = !(props.address || props.paste);
    if (!(props.address || props.paste)) { group.replaceChildren(); return; }
    const name = `add-${uid}-mode`;
    const sm = props.startMax ?? 255;
    const startNum = numField(start, { min: 0, max: sm, label: t('Starte mit'), disabled: mode !== 'start', cls: 'is-start', onChange: (v) => { start = v; } });
    const radio = (value, text, extra = null) => {
      const r = el('input', 'add-dialog-radio', { type: 'radio', name, value, id: `${name}-${value}` });
      r.checked = mode === value;
      r.addEventListener('change', () => { if (r.checked) { mode = value; renderGroup(); } });
      return el('div', 'add-dialog-choice', {}, r, el('label', '', { for: `${name}-${value}`, text }), extra);
    };
    group.replaceChildren(el('legend', 'add-dialog-legend', { text: t('Adresse erzeugen') }),
      radio('fill', t('Auffüllen (erste freie)')), radio('append', t('Anhängen')), radio('start', t('Starte mit'), startNum.box),
      ...(props.paste ? [radio('offset', t('Versatz'), numField(offset, { min: -sm, max: sm, label: t('Versatz'), disabled: mode !== 'offset', cls: 'is-start', onChange: (v) => { offset = v; } }).box)] : []));
  }

  function renderHead() {
    frame.setTitle(props.title);
    subEl.textContent = props.sub ?? '';
    subEl.hidden = !props.sub;
  }

  ok.addEventListener('click', submit);
  cancel.addEventListener('click', () => done(null));
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input')) { e.preventDefault(); e.target.dispatchEvent(new Event('change')); submit(); } });

  renderHead();
  renderRows();
  renderGroup();
  frame.open(host);
  const first = grid.querySelector('.add-dialog-name') ?? grid.querySelector('input');
  first?.focus();
  first?.select();

  return {
    result,
    element: dlg,
    update(next = {}) {
      if (closed) return;
      props = { ...props, ...next };
      if ('rows' in next) rows = (props.rows?.length ? props.rows : [{ count: 1, name: '' }]).map((r) => ({ count: clampCount(r.count), name: r.name ?? '', usage: r.usage ?? '' }));
      renderHead();
      renderRows();
      renderGroup();
    },
    destroy() { done(null); },
  };
}

export const askAdd = (props) => createAddDialog(document.body, props).result;
