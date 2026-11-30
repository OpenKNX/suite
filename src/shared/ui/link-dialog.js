import { el, NO_AUTOFILL, onDoubleClick } from './dom.js';
import { createDialog } from './dialog.js';
import { createDialogFrame } from './dialog-frame.js';
import { columnState, wireColumns } from './column-table.js';
import { t, tn } from './i18n.js';
import { numberSpinner, parseNumber } from './number-spinner.js';
import { deviceIconEl } from './device-icon.js';
import { createGaInput } from './ga-input.js';
import { createSearchBox } from './search-box.js';
import { guardDialogEsc } from './dialog-search.js';
import { revealRowCentered, revealGapCentered } from './reveal-row.js';
import { N_ } from '../core/i18n.js';
import { compileQuery } from '../core/search-query.js';

const LINK_FIELDS = [
  { key: 'ga', aliases: ['adresse', 'address', 'gruppenadresse', 'group'], kind: 'ga', label: N_('Gruppenadresse'), desc: N_('Gruppenadresse (4/1/2; 4/ = Hauptgruppe, 4/1/ = Mittelgruppe)') },
  { key: 'name', kind: 'text', label: N_('Name'), desc: N_('Name der Gruppenadresse') },
  { key: 'beschreibung', aliases: ['desc', 'description'], kind: 'text', label: N_('Beschreibung'), desc: N_('Beschreibung der Gruppenadresse') },
];
const linkGet = (g, k) => {
  switch (k) {
    case 'ga': return g.address || undefined;
    case 'name': return g.name || undefined;
    case 'beschreibung': return g.description || undefined;
    default: return undefined;
  }
};
const COLS_KEY = 'openknx.cols.linkDialog';
const LINK_COLUMNS = [
  { key: 'secure', title: N_('Sicherheit') },
  { key: 'address', title: N_('Gruppenadresse') },
  { key: 'name', title: N_('Name') },
  { key: 'description', title: N_('Beschreibung') },
];
const T_MIXED_DPT = N_('Datenpunktsubtypen');
const T_LINK_GA = N_('Mit Gruppenadresse verbinden');
const styleOf = (p) => p.gaStyle ?? (p.twoLevel ? 'TwoLevel' : 'ThreeLevel');

export function linkMessage({ kind = 'question', title = '', sub = '', text = '' } = {}) {
  const content = [
    ...(sub ? [el('p', 'link-msg-sub', { text: sub })] : []),
    el('hr', 'link-msg-rule'),
    el('p', 'link-msg-text', { text }),
  ];
  const buttons = kind === 'error'
    ? [{ label: t('OK'), value: false, primary: true }]
    : [{ label: t('OK'), value: true, primary: true }, { label: t('Abbrechen'), value: false }];
  const dlg = createDialog(document.body, { text: '', content, title, kind: kind === 'error' ? 'error' : 'question', buttons });
  dlg.element.classList.add('link-msg', `is-${kind}`);
  return dlg.result;
}

export async function linkAsking(call) {
  let adoptDpt = false;
  let mixedDpt = false;
  for (;;) {
    try { await call(adoptDpt, mixedDpt); return { ok: true }; } catch (e) {
      const rueckfrage = (title) => linkMessage({ kind: 'question', title: t(title), sub: (e.data?.gaTexts ?? []).join(', '), text: e.message });
      if (!mixedDpt && e.status === 409 && e.data?.code === 'divergentMainType') {
        if (await rueckfrage(T_MIXED_DPT)) { mixedDpt = true; continue; }
        return { ok: false, cancelled: true };
      }
      if (!adoptDpt && e.status === 409 && e.data?.code === 'divergentSize') {
        if (await rueckfrage(T_LINK_GA)) { adoptDpt = true; continue; }
        return { ok: false, cancelled: true };
      }
      return { ok: false, error: e };
    }
  }
}

export async function dptChangeAsking(call) {
  try { await call(false); return { ok: true }; } catch (e) {
    if (!(e.status === 409 && e.data?.code === 'divergentMainType')) throw e;
    if (!await linkMessage({ kind: 'question', title: t(T_MIXED_DPT), sub: (e.data?.gaTexts ?? []).join(', '), text: e.message })) return { ok: false, cancelled: true };
  }
  await call(true);
  return { ok: true };
}

export async function dptChangeAskingMany(ids, call, undo) {
  const done = [];
  const pending = [];
  const texts = [];
  let text = '';
  for (const id of ids) {
    try { await call(id, false); done.push(id); } catch (e) {
      if (!(e.status === 409 && e.data?.code === 'divergentMainType')) throw e;
      pending.push(id);
      texts.push(...(e.data?.gaTexts ?? []));
      text ||= e.message;
    }
  }
  if (!pending.length) return { ok: true };
  if (!await linkMessage({ kind: 'question', title: t(T_MIXED_DPT), sub: texts.join(', '), text })) {
    for (const id of done) await undo(id);
    return { ok: false, cancelled: true };
  }
  for (const id of pending) await call(id, true);
  return { ok: true };
}

export function mediumRefusal(e) {
  if (e?.data?.code !== 'mediumMismatch') return null;
  return linkMessage({ kind: 'error', title: t('Validierung fehlgeschlagen'), sub: [e.data.manufacturer, e.data.name].filter(Boolean).join(' > '), text: e.message });
}

export function createLinkDialog(host, initial = {}) {
  let props = { device: '', coms: [], gas: [], target: null, placeholder: '', onClose: null, ...initial };
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  let chosen = null;
  let text = '';
  let query = compileQuery('', LINK_FIELDS, { gaStyle: styleOf(props) });

  const frame = createDialogFrame({ kind: 'info', size: 'm', title: t('Mit Gruppenadresse verbinden'), icon: 'link-variant', className: 'link-dialog', enterSubmits: false, escape: false, onCancel: () => done(null) });
  const dlg = frame.dialog;
  const head = el('div', 'link-dialog-head');
  const searchInput = el('input', '', { type: 'text', placeholder: t('Suchen'), 'aria-label': t('Suchen'), spellcheck: 'false', ...NO_AUTOFILL });
  const search = el('div', 'search-box link-dialog-search', {}, searchInput);
  const list = el('div', 'link-dialog-list');
  const pathEl = el('div', 'link-dialog-path');
  const prefixEl = el('span', 'link-dialog-prefix');
  const addrSpin = numberSpinner({ commitDelay: 0, min: 0, ariaLabel: t('Adresse'), attrs: NO_AUTOFILL });
  const addr = addrSpin.input;
  const name = el('input', 'link-dialog-name', { type: 'text', 'aria-label': t('Name'), ...NO_AUTOFILL });
  const error = el('div', 'link-dialog-error', { role: 'alert' });
  const ok = el('button', 'msg-btn is-primary', { type: 'button' });
  const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
  const addrIcon = el('span', 'mdi mdi-view-grid-outline is-ga');
  const addrLabel = el('label', 'link-dialog-addr', {}, addrIcon, prefixEl, addrSpin.element);
  addrLabel.addEventListener('mousedown', (e) => {
    if (!ga || ga.element.contains(e.target)) return;
    e.preventDefault();
    ga.focusEdge();
  });
  addrLabel.addEventListener('click', (e) => { if (ga && !(e.target instanceof HTMLInputElement)) e.preventDefault(); });
  let ga = null;
  let gaKey = '';
  let columns = null;
  function useGa(on) {
    if (!on) { if (ga) { ga.element.replaceWith(addrSpin.element); ga = null; gaKey = ''; } return; }
    const lay = props.layout;
    const key = `${lay.style}|${lay.max ?? ''}`;
    if (ga && gaKey === key) return;
    const old = ga ? ga.element : addrSpin.element;
    ga = createGaInput({ style: lay.style, max: lay.max, value: typed ?? '', onInput: onGaInput });
    gaKey = key;
    old.replaceWith(ga.element);
  }
  const newBox = el('div', 'link-dialog-new', {}, addrLabel, name);
  let typed = null;
  let prevTyped = null;
  let typedName = '';
  let nameEdit = null;
  let gapKey = '';
  const normAddr = (a) => { const p = String(a).trim().split('/'); return p.every((x) => /^\d{1,5}$/.test(x)) ? p.map(Number).join('/') : null; };
  const gaIdOf = (v) => {
    const n = normAddr(v);
    return n === null ? null : (props.gas.find((g) => normAddr(g.address) === n)?.id ?? null);
  };
  const fullKey = (a) => {
    const n = normAddr(a);
    if (n === null) return null;
    const k = n.split('/').map(Number);
    return k.length === ({ ThreeLevel: 3, TwoLevel: 2, Free: 1 }[props.layout?.style] ?? 3) ? k : null;
  };
  const cmpKey = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0); } return 0; };
  function revealInsertion(v) {
    const key = fullKey(v);
    if (!key) { gapKey = ''; return; }
    const id = key.join('/');
    if (id === gapKey) return;
    gapKey = id;
    let before = null;
    let after = null;
    let bk = null;
    let ak = null;
    for (const tr of list.querySelectorAll('tbody tr[data-ga]')) {
      const k = fullKey(gaById(tr.dataset.ga)?.address);
      if (!k) continue;
      const c = cmpKey(k, key);
      if (c < 0 && (!bk || cmpKey(k, bk) > 0)) { before = tr; bk = k; }
      if (c > 0 && (!ak || cmpKey(k, ak) < 0)) { after = tr; ak = k; }
    }
    revealGapCentered(before, after);
  }
  function onGaInput(v) {
    typed = v;
    const id = gaIdOf(v);
    if (id !== chosen) {
      chosen = id;
      renderList();
      revealRowCentered(list.querySelector('tr.selected'));
    }
    if (id === null) revealInsertion(v); else gapKey = '';
    renderFields();
  }
  const label = el('div', 'link-dialog-label', { text: t('Gruppenadresse') });
  frame.body.append(el('div', 'link-dialog-main', {}, head, search, list, label, pathEl, newBox, error));
  frame.setButtons([ok, cancel]);

  const done = (v) => {
    if (closed) return;
    closed = true;
    columns?.destroy();
    searchBox.destroy();
    frame.close();
    props.onClose?.(v);
    resolve(v);
  };
  const gaById = (id) => props.gas.find((g) => g.id === id);

  function renderHead() {
    if (props.subject) {
      const sj = props.subject;
      head.replaceChildren(el('div', 'link-dialog-obj', {}, el('span', `mdi mdi-${sj.icon ?? 'circle-small'} ${sj.iconCls ?? ''}`.trim()), el('span', '', { text: sj.label ?? '' })));
      return;
    }
    const coms = props.coms ?? [];
    head.replaceChildren(
      el('div', 'link-dialog-obj', {}, deviceIconEl(), el('span', '', { text: props.device })),
      el('div', 'link-dialog-obj is-com', {}, el('span', 'mdi mdi-swap-horizontal is-com'),
        el('span', '', { text: coms.length === 1 ? coms[0].label : tn(coms.length, '1 Kommunikationsobjekt', '{n} Kommunikationsobjekte') })),
    );
  }

  function renderList() {
    columns?.destroy();
    columns = null;
    const rows = props.gas.filter((g) => query.empty || query.match((k) => linkGet(g, k)));
    if (chosen && !(props.layout ? props.gas : rows).some((g) => g.id === chosen)) chosen = null;
    const st = columnState(COLS_KEY, LINK_COLUMNS);
    const allCols = LINK_COLUMNS.map((c) => ({ ...c, title: t(c.title) }));
    const byKey = new Map(allCols.map((c) => [c.key, c]));
    const cols = st.order.filter((k) => !st.hidden.has(k)).map((k) => byKey.get(k));
    const cell = (g, c) => (c.key === 'secure'
      ? el('td', '', {}, el('span', `mdi mdi-${g.secure ? 'shield-lock-outline' : 'view-grid-outline'} is-ga`))
      : el('td', '', { text: (c.key === 'address' ? g.address : c.key === 'name' ? g.name : g.description) ?? '' }));
    const body = el('tbody');
    for (const g of rows) {
      const tr = el('tr', g.id === chosen ? 'selected' : '', { 'data-ga': g.id }, ...cols.map((c) => cell(g, c)));
      tr.addEventListener('click', () => {
        if (props.layout) {
          if (chosen === g.id) { chosen = null; typed = prevTyped ?? typed; prevTyped = null; }
          else { if (!chosen) prevTyped = typed; chosen = g.id; typed = g.address; }
        } else chosen = chosen === g.id ? null : g.id;
        renderList(); renderFields();
      });
      onDoubleClick(tr, () => { chosen = g.id; done({ ga: g.id }); });
      body.append(tr);
    }
    const table = el('table');
    const colEls = new Map(cols.map((c) => [c.key, el('col', '', st.widths[c.key] ? { style: `width:${st.widths[c.key]}px` } : {})]));
    const thead = el('thead', '', {}, el('tr', '', {}, ...cols.map((c) => el('th', '', { 'data-key': c.key, ...(c.key === 'secure' ? { title: c.title } : {}) }, el('span', '', { text: c.title })))));
    let fixed = false;
    const pin = () => {
      if (fixed) return;
      fixed = true;
      thead.querySelectorAll('th[data-key]').forEach((th) => { const col = colEls.get(th.dataset.key); if (!col.style.width && th.offsetWidth) col.style.width = `${th.offsetWidth}px`; });
      table.style.tableLayout = 'fixed';
    };
    columns = wireColumns(thead, st, allCols, {
      width: (th) => th.offsetWidth,
      setWidth: (c) => { pin(); colEls.get(c.key).style.width = `${st.widths[c.key]}px`; },
      resetWidth: (c) => {
        colEls.get(c.key).style.width = '';
        if (!Object.keys(st.widths).length) { fixed = false; table.style.tableLayout = ''; colEls.forEach((col) => { col.style.width = ''; }); }
      },
      onChange: renderList,
    });
    if (cols.some((c) => st.widths[c.key])) { table.style.tableLayout = 'fixed'; fixed = true; }
    table.append(el('colgroup', '', {}, ...colEls.values()), thead, body);
    list.replaceChildren(table, ...(rows.length ? [] : [el('div', 'link-dialog-empty', { text: t('Keine passende Gruppenadresse.') })]));
  }

  function renderFields() {
    const g = chosen ? gaById(chosen) : null;
    const tg = props.target;
    pathEl.replaceChildren(...(g?.path ?? tg?.path ?? []).flatMap((p, i) => [
      ...(i ? [el('span', 'mdi mdi-chevron-right')] : []), el('span', `mdi mdi-${p.icon ?? 'view-grid-outline'} ${p.iconCls ?? ''}`.trim()), el('span', '', { text: p.text }),
    ]));
    if (props.layout) {
      addrLabel.classList.add('is-full');
      prefixEl.textContent = '';
      if (typed === null) typed = props.layout.first ?? '';
      useGa(true);
      ga.setReadOnly(false);
      if (ga.getValue() !== typed) ga.setValue(typed);
      if (g) {
        addrLabel.classList.remove('is-invalid');
        ga.setInvalid(false);
        if (nameEdit && nameEdit.id !== g.id) nameEdit = null;
        name.value = nameEdit ? nameEdit.value : g.name ?? '';
        name.placeholder = '';
        name.readOnly = false;
        ok.textContent = t('Verbinden');
        ok.disabled = false;
        error.textContent = '';
        return;
      }
      nameEdit = null;
      name.value = typedName;
      name.placeholder = props.placeholder ?? '';
      name.readOnly = false;
      ok.textContent = t('Erstellen & Verbinden');
      check();
      return;
    }
    if (g) {
      prefixEl.textContent = '';
      addrLabel.classList.remove('is-invalid');
      useGa(false);
      addr.value = g.address;
      name.value = g.name ?? '';
      name.placeholder = '';
      addr.readOnly = true; addrSpin.sync();
      name.readOnly = true;
      ok.textContent = t('Verbinden');
      ok.disabled = false;
      error.textContent = '';
      return;
    }
    useGa(false);
    addr.readOnly = !tg; addrSpin.sync();
    name.readOnly = !tg;
    prefixEl.textContent = tg ? `${tg.prefix}/` : '';
    if (!tg) { addr.value = ''; name.value = ''; }
    else if (addr.value === '' || addr.dataset.free !== String(tg.free)) { addr.value = tg.free ?? ''; addr.dataset.free = String(tg.free); }
    addrSpin.setRange(0, tg?.max ?? 255);
    name.placeholder = props.placeholder ?? '';
    ok.textContent = t('Erstellen & Verbinden');
    check();
  }
  function resolveFull(textIn) {
    const lay = props.layout;
    const text = String(textIn).trim();
    const bad = { error: t('Ungültige Adresse.') };
    const taken = (a) => ({ error: t('Adresse {address} ist schon vergeben.', { address: a }) });
    if (lay.style === 'Free') {
      if (!/^\d{1,5}$/.test(text)) return bad;
      const n = Number(text);
      if (n < 1 || n > 65535) return bad;
      if (lay.used?.has(n)) return taken(String(n));
      const range = (lay.ranges ?? []).filter((r) => n >= r.start && n <= r.end).sort((a, b) => b.depth - a.depth)[0];
      if (!range) return { error: t('Kein Gruppenbereich enthält die Adresse {address}.', { address: String(n) }) };
      return { parent: range.id, address: n, groups: [], path: [] };
    }
    const two = lay.style === 'TwoLevel';
    const m = (two ? /^(\d{1,2})\/(\d{1,4})$/ : /^(\d{1,2})\/(\d{1,2})\/(\d{1,3})$/).exec(text);
    if (!m) return bad;
    const [main, middle, sub] = two ? [Number(m[1]), null, Number(m[2])] : [Number(m[1]), Number(m[2]), Number(m[3])];
    if (main > 31 || (middle !== null && middle > 7) || sub > (lay.max ?? (two ? 2047 : 255))) return bad;
    if (main === 0 && !middle && sub === 0) return bad;
    const shown = two ? `${main}/${sub}` : `${main}/${middle}/${sub}`;
    const mainNode = (lay.mains ?? []).find((x) => x.address === main) ?? null;
    const midNode = two ? null : mainNode?.middles?.find((x) => x.address === middle) ?? null;
    if ((two ? mainNode : midNode)?.used?.has(sub)) return taken(shown);
    const groups = [];
    if (!mainNode) groups.push({ level: 'main', address: main, parent: null });
    if (!two && !midNode) groups.push({ level: 'middle', address: middle, parent: mainNode?.id ?? null });
    const path = [mainNode, midNode].filter(Boolean).map((n, i) => ({ text: `${n.address} ${n.name ?? ''}`.trim(), icon: 'view-grid-outline', iconCls: i ? 'is-ga-middle' : 'is-ga-main' }));
    return { parent: (two ? mainNode : midNode)?.id ?? null, address: sub, groups, path };
  }
  let resolved = null;
  function check() {
    const tg = props.target;
    if (chosen) return true;
    let msg = '';
    if (props.layout) {
      resolved = resolveFull(ga ? ga.getValue() : addr.value);
      msg = resolved.error ?? '';
      addrLabel.classList.toggle('is-invalid', !!msg);
      ga?.setInvalid(!!msg);
      if (!msg) pathEl.replaceChildren(...resolved.path.flatMap((p, i) => [
        ...(i ? [el('span', 'mdi mdi-chevron-right')] : []), el('span', `mdi mdi-${p.icon} ${p.iconCls}`), el('span', '', { text: p.text }),
      ]));
      else pathEl.replaceChildren();
    } else if (!tg) {
      msg = props.twoLevel ? t('Keine Hauptgruppe für eine neue Gruppenadresse – bitte eine vorhandene wählen.')
        : t('Keine Mittelgruppe für eine neue Gruppenadresse – bitte eine vorhandene wählen.');
    } else {
      const n = parseNumber(addr.value, true);
      if (n === null || n < 0 || n > (tg.max ?? 255) || ((tg.zero ?? tg.prefix === '0/0') && n === 0)) msg = t('Ungültige Adresse.');
      else if (tg.used?.has(n)) msg = t('Adresse {address} ist schon vergeben.', { address: `${tg.prefix}/${n}` });
    }
    error.textContent = msg;
    ok.disabled = !!msg;
    return !msg;
  }
  function submit() {
    if (chosen) {
      const nv = props.layout && nameEdit?.id === chosen ? name.value.trim() : '';
      done(nv && nv !== (gaById(chosen)?.name ?? '') ? { ga: chosen, name: nv } : { ga: chosen });
      return;
    }
    if (!check()) return;
    if (props.layout) { done({ create: { parent: resolved.parent, address: resolved.address, name: name.value.trim() || props.placeholder || '', groups: resolved.groups } }); return; }
    done({ create: { parent: props.target.parent, address: parseNumber(addr.value, true), name: name.value.trim() || props.placeholder || '' } });
  }

  const searchBox = createSearchBox(search, { history: false, fields: LINK_FIELDS, gaStyle: styleOf(props),
    onChange: (v, q) => { text = v; query = q ?? compileQuery(v, LINK_FIELDS, { gaStyle: styleOf(props) }); renderList(); renderFields(); } });
  addr.addEventListener('input', () => { if (props.layout) typed = addr.value; check(); });
  name.addEventListener('input', () => {
    if (!props.layout || name.readOnly) return;
    if (chosen) nameEdit = { id: chosen, value: name.value }; else typedName = name.value;
  });
  for (const inp of [addr, name, searchInput, addrLabel]) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp !== searchInput) { e.preventDefault(); submit(); } });
  ok.addEventListener('click', submit);
  cancel.addEventListener('click', () => done(null));
  guardDialogEsc(dlg, search, () => done(null));

  renderHead();
  if (props.layout && props.layout.first != null && !chosen) { typed = props.layout.first; chosen = gaIdOf(typed); }
  renderList();
  renderFields();
  frame.open(host);
  if (chosen) revealRowCentered(list.querySelector('tr.selected'));
  if (ga) ga.focusEdge();
  else {
    (props.target || props.layout ? addr : searchInput).focus();
    if (props.target || props.layout) addr.select?.();
  }

  return {
    result,
    element: dlg,
    update(next = {}) {
      if (closed) return;
      const style = styleOf(props);
      props = { ...props, ...next };
      if (styleOf(props) !== style) { searchBox.update({ gaStyle: styleOf(props) }); query = compileQuery(text, LINK_FIELDS, { gaStyle: styleOf(props) }); }
      renderHead();
      renderList();
      renderFields();
    },
    destroy() { done(null); },
  };
}

export const openLinkDialog = (props) => createLinkDialog(document.body, props).result;
