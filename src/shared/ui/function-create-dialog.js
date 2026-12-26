import { el } from './dom.js';
import { t } from './i18n.js';
import { createDialogFrame } from './dialog-frame.js';
import { createColumnTable } from './column-table.js';
import { uiSelect, boxedSelect } from './ui-select.js';
import { functionRoles, suggestFunctionType, suggestRoles } from '../core/functions.js';

const ids = { n: 0 };
const addressKey = (a) => String(a ?? '').split('/').map((x) => x.padStart(5, '0')).join('/');

export function openFunctionCreateDialog({ gas, places, types, host = document.body }) {
  return new Promise((resolve) => {
    let closed = false;
    let table = null;
    const done = (result) => { if (closed) return; closed = true; table?.destroy(); frame.close(); resolve(result); };
    const frame = createDialogFrame({ kind: 'info', size: 'l', title: t('Funktion erzeugen'), icon: 'function-variant', className: 'form-dialog function-create-dialog', enterSubmits: true, onCancel: () => done(null) });
    const rows = [...gas].sort((a, b) => (addressKey(a.address) < addressKey(b.address) ? -1 : 1));
    const uid = ++ids.n;

    const field = (key, label, control) => el('div', 'form-field', {}, el('label', 'form-label', { for: `function-create-${key}-${uid}`, text: label }), control);
    const name = el('input', 'form-input', { id: `function-create-name-${uid}`, type: 'text', spellcheck: 'false', autocomplete: 'off' });
    const select = (key, label, options, props) => uiSelect('project-input project-select function-create-select', { id: `function-create-${key}-${uid}`, 'aria-label': label }, options, props);
    const type = select('type', t('Typ'), types);
    type.value = suggestFunctionType(rows, types.filter((o) => !o.disabled).map((o) => o.value));
    const place = select('space', t('Ort'), places, { placeholder: t('Ort wählen') });
    place.value = places.length === 1 ? places[0].value : '';
    const tableHost = el('div', 'function-create-table');
    frame.body.append(el('div', 'form-main', {},
      el('div', 'form-fields', {}, field('name', t('Name'), name), field('type', t('Typ'), boxedSelect(type)), field('space', t('Ort'), boxedSelect(place))),
      tableHost));

    const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('OK') });
    const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
    frame.setButtons([ok, cancel]);
    cancel.addEventListener('click', () => done(null));
    ok.addEventListener('click', () => {
      if (ok.disabled) return;
      done({
        name: name.value.trim(), type: type.value, space: place.value,
        groupAddresses: rows.map((g) => ({ ga: g.id, ...(roles.get(g.id) && { role: roles.get(g.id) }) })),
      });
    });

    const roles = new Map();
    const fields = new Map();
    const suggest = () => {
      const found = suggestRoles(type.value, rows);
      rows.forEach((g, i) => roles.set(g.id, found[i] ?? ''));
    };
    const roleLabel = (id) => { const p = functionRoles(type.value).find((x) => x.role === id); return p ? t(p.label) : ''; };
    function roleSelect(g) {
      const points = functionRoles(type.value);
      if (!points.length) return '';
      const sel = uiSelect('cell-select', { 'aria-label': t('Rolle für {ga}', { ga: g.address }) },
        [{ value: '', label: t('(keine)') }, ...points.map((p) => ({ value: p.role, label: t(p.label) }))]);
      sel.value = roles.get(g.id) ?? '';
      sel.addEventListener('change', () => {
        const role = sel.value;
        if (role) for (const [ga, r] of roles) if (r === role && ga !== g.id) { roles.set(ga, ''); const other = fields.get(ga); if (other) other.value = ''; }
        roles.set(g.id, role);
      });
      fields.set(g.id, sel);
      return sel;
    }
    const props = () => ({
      simple: true, cls: 'data-table project-devices-table function-create-grid', fit: true, items: rows,
      columns: [
        { key: 'address', title: t('Adresse'), fixedWidth: true, width: 90 },
        { key: 'name', title: t('Name'), grow: 1, minWidth: 140, shrink: 'end' },
        { key: 'dpt', title: t('Datentyp'), fixedWidth: true, width: 180 },
        { key: 'role', title: t('Rolle'), fixedWidth: true, width: 220 },
      ],
      value: (g, k) => (k === 'address' ? addressKey(g.address) : k === 'role' ? roleLabel(roles.get(g.id)) : String((k === 'dpt' ? g.dptText : g.name) ?? '').toLocaleLowerCase('de')),
      row: (g) => ({ tr: el('tr', '', { 'data-ga': g.id }), cells: { address: g.address, name: g.name, dpt: el('span', '', { title: g.dptText ?? '', text: g.dptText ?? '' }), role: roleSelect(g) } }),
    });

    const refresh = () => {
      ok.disabled = !place.value || !type.value;
      name.placeholder = types.find((o) => o.value === type.value)?.label ?? '';
    };
    place.addEventListener('change', refresh);
    type.addEventListener('change', () => { suggest(); fields.clear(); table.update(props()); refresh(); });

    suggest();
    frame.open(host);
    table = createColumnTable(tableHost, props());
    refresh();
    name.focus();
  });
}
