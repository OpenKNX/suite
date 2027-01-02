import { el, NO_AUTOFILL } from './dom.js';
import { t, locale } from './i18n.js';
import { ask } from './dialog.js';
import { askForm } from './form-dialog.js';
import { createColumnTable, memoryColumnStore } from './column-table.js';
import { createTableSelection } from './table-select.js';
import { createContextMenu } from './context-menu.js';
import { copyButton } from './mcp-copy.js';
import { MCP_TOKEN_MAX, MCP_TOKEN_NAME_MAX } from '../core/mcp-token-client.js';

const dateText = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) : ''; };
const NAME_ID = 'settings-mcp-token-name';

export function renderMcpTokenSection(ctx, { sectionHead }) {
  const api = () => ctx.config.api.mcpToken;
  const message = (e) => e?.message ?? String(e);
  const st = { s: null, error: '', busy: false };
  const body = el('div', 'settings-mcp-body');
  const reveal = el('div', 'settings-mcp-reveal', { hidden: true });
  let shown = null;
  let watch = null;
  let seq = 0;
  let selected = null;
  let tbl = null;
  let sel = null;
  const sortStore = memoryColumnStore();
  const ctxMenu = createContextMenu();

  const nameInput = el('input', 'project-input settings-mcp-name', { type: 'text', id: NAME_ID, 'data-field': 'mcp-token-name', maxlength: String(MCP_TOKEN_NAME_MAX), placeholder: t('z. B. Claude Desktop'), spellcheck: 'false', ...NO_AUTOFILL });
  const createButton = el('button', 'tool-btn', { type: 'button', 'data-action': 'mcp-token-create' }, el('span', 'mdi mdi-key-plus', { 'aria-hidden': 'true' }), el('span', '', { text: t('Token erstellen') }));
  const limitHint = el('p', 'settings-hint', { 'data-state': 'full', hidden: '', text: t('Es sind höchstens {max} Tokens möglich. Bitte zuerst eines widerrufen.', { max: MCP_TOKEN_MAX }) });
  const errorBox = el('div', 'settings-mcp-errors');
  const form = el('div', 'project-setting settings-mcp-new', {},
    el('label', 'project-setting-label', { for: NAME_ID, text: t('Name') }),
    el('div', 'settings-mcp-row', {}, nameInput, createButton),
    limitHint, errorBox);
  const root = el('section', 'settings-section settings-mcp-token', { 'data-section': 'mcp-token' },
    sectionHead('key-variant', t('Token')),
    el('p', 'settings-hint', { text: t('Mehrere Tokens sind möglich, zum Beispiel je Programm eines. Jedes gilt für MCP und die REST-API aller Werkzeuge, im Rahmen der im Reiter „Funktionen“ erlaubten Funktionen.') }),
    body, form, reveal);

  const tokens = () => st.s?.tokens ?? [];
  const full = () => tokens().length >= MCP_TOKEN_MAX;
  const tokenById = (id) => tokens().find((x) => x.id === id) ?? null;

  function syncForm() {
    const off = st.busy || !st.s || full();
    nameInput.disabled = off;
    createButton.disabled = off || !nameInput.value.trim();
    limitHint.hidden = !full();
  }
  function showError() {
    errorBox.replaceChildren(...(st.error ? [el('p', 'settings-hint is-error', { role: 'alert', 'data-error': 'mcp-token', text: st.error })] : []));
  }

  function hideToken() {
    watch?.disconnect();
    watch = null;
    shown = null;
    for (const i of reveal.querySelectorAll('input')) i.value = '';
    reveal.replaceChildren();
    reveal.hidden = true;
  }
  const warnText = (name) => t('Das Token „{name}“ wird nicht wieder angezeigt. Jetzt kopieren.', { name });
  function showToken(token, entry) {
    hideToken();
    shown = { id: entry.id, name: entry.name };
    const input = el('input', 'project-input settings-mcp-value', { type: 'text', 'data-field': 'mcp-new-token', readonly: '', spellcheck: 'false', 'aria-label': t('Neues Token') });
    input.value = token;
    input.addEventListener('focus', () => input.select());
    reveal.append(
      el('p', 'settings-hint is-warning', { role: 'status', text: warnText(entry.name) }),
      el('div', 'settings-mcp-row', {}, input, copyButton(ctx, 'mcp-copy-token', t('Token kopieren'), () => input.value)));
    reveal.hidden = false;
    watch = new MutationObserver(() => { if (!root.isConnected || root.closest('[hidden]')) hideToken(); });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  }
  function syncShown(list) {
    if (!shown) return;
    const now = list.find((x) => x.id === shown.id);
    if (!now) { hideToken(); return; }
    if (now.name !== shown.name) { shown.name = now.name; reveal.querySelector('[role="status"]').textContent = warnText(now.name); }
  }

  function captureFocus() {
    const a = document.activeElement;
    if (!a || !body.contains(a)) return null;
    if (a.dataset.action && a.dataset.id) return `[data-action="${a.dataset.action}"][data-id="${a.dataset.id}"]`;
    return a.dataset.token ? `tr[data-token="${a.dataset.token}"]` : null;
  }

  function rowButton(action, icon, label, id, onClick) {
    const b = el('button', 'tool-btn icon-only row-action', { type: 'button', 'data-action': action, 'data-id': id, title: label, 'aria-label': label }, el('span', `mdi mdi-${icon}`, { 'aria-hidden': 'true' }));
    b.disabled = st.busy;
    b.addEventListener('click', () => onClick(id));
    return b;
  }

  function teardownTable() { sel?.destroy(); tbl?.destroy(); sel = null; tbl = null; }
  function tokenTable() {
    const rows = tokens();
    if (selected != null && !rows.some((r) => r.id === selected)) selected = null;
    const box = el('div', 'settings-master-table settings-mcp-table');
    const config = () => ({
      simple: sortStore, cls: 'data-table project-devices-table settings-master-cols', fit: true, lead: true,
      columns: [
        { key: 'name', title: t('Name'), sample: 'Claude Desktop', shrink: 'end', grow: 100, minWidth: 80 },
        { key: 'hint', title: t('Kennung'), sample: 'okx_mcp_…AbCd', shrink: 'end', grow: 1, minWidth: 60 },
        { key: 'created', title: t('Erstellt'), sample: '30.12.2026, 23:59', optional: 1 },
        { key: 'lastUsed', title: t('Letzte Nutzung'), sample: '30.12.2026, 23:59', optional: 2 },
        { key: 'actions', title: t('Aktionen'), fixedWidth: true, width: 80 },
      ],
      items: rows, emptyText: t('Noch kein Token.'), onChange: () => { tbl?.update(config()); sel?.sync(); }, defaultSort: { key: 'created', dir: 1 },
      value: (r, k) => ({ name: r.name, hint: r.hint, created: r.createdAt ?? '', lastUsed: r.lastUsedAt ?? '', actions: 0 })[k],
      row: (r) => ({
        tr: el('tr', r.id === selected ? 'selected' : '', { 'data-token': r.id, tabindex: '-1' }),
        lead: el('span', 'mdi mdi-key-variant', { 'aria-hidden': 'true' }),
        cells: {
          name: r.name, hint: r.hint ?? '', created: dateText(r.createdAt), lastUsed: dateText(r.lastUsedAt) || t('nie'),
          actions: el('span', 'settings-mcp-rowbtns', {},
            rowButton('mcp-token-rename', 'pencil-outline', t('Umbenennen'), r.id, rename),
            rowButton('mcp-token-revoke', 'delete-outline', t('Widerrufen'), r.id, revoke)),
        },
      }),
    });
    tbl = createColumnTable(box, config());
    const items = [
      { action: 'rename', icon: 'pencil-outline', label: t('Umbenennen'), shortcut: 'rename' },
      { action: 'revoke', icon: 'delete-outline', label: t('Widerrufen'), shortcut: 'delete' },
    ];
    sel = createTableSelection(box, {
      attr: 'data-token', multi: false,
      onChange: ({ active }) => { selected = active; },
      onContextMenu: (id, e) => { e.preventDefault(); ctxMenu.open(items, e.clientX, e.clientY, (a) => (a === 'rename' ? rename(id) : revoke(id)), { target: e.target }); },
      keyHandlers: { onRename: () => rename(selected), onDelete: () => revoke(selected) },
    });
    if (selected != null) sel.set({ ids: [selected], active: selected, anchor: selected });
    sel.sync();
    return box;
  }

  function draw(focus = captureFocus()) {
    teardownTable();
    const s = st.s;
    const parts = [];
    if (!s && !st.error) parts.push(el('p', 'settings-hint', { text: t('Token wird gelesen …') }));
    if (s?.damaged) parts.push(el('p', 'settings-hint is-error', { 'data-state': 'damaged', text: t('Die Datei des Tokens ist beschädigt; derzeit gilt kein Token.') }));
    if (s) parts.push(tokenTable());
    body.replaceChildren(...parts);
    showError();
    syncForm();
    if (focus) body.querySelector(focus)?.focus();
  }

  async function refresh({ keepError = false, focus = captureFocus(), quiet = false } = {}) {
    const mine = ++seq;
    let next = null;
    let failure = '';
    try { next = await api().list(); } catch (e) { failure = message(e); }
    if (mine !== seq) return;
    if (next) syncShown(next.tokens);
    if (quiet) {
      if (!next || JSON.stringify(next) === JSON.stringify(st.s)) return;
      st.s = next;
    } else if (next) { st.s = next; if (!keepError) st.error = ''; } else st.error = failure;
    draw(focus);
  }

  async function run(fn, focus) {
    let failed = false;
    st.busy = true;
    st.error = '';
    showError();
    ++seq;
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    syncForm();
    try { await fn(); } catch (e) { failed = true; st.error = message(e); ctx.setStatus?.(st.error, true); }
    st.busy = false;
    await refresh({ keepError: failed, focus });
    return !failed;
  }

  async function create() {
    const name = nameInput.value.trim();
    if (st.busy || !name || !st.s || full()) return;
    const ok = await run(async () => {
      const { token, tokens: list, ...entry } = await api().create(name);
      st.s = { tokens: list };
      nameInput.value = '';
      showToken(token, entry);
    }, null);
    if (ok) reveal.querySelector('[data-action="mcp-copy-token"]')?.focus();
    else nameInput.focus();
  }

  async function rename(id) {
    const entry = tokenById(id);
    if (!entry || st.busy) return;
    const focus = captureFocus() ?? `[data-action="mcp-token-rename"][data-id="${id}"]`;
    let tried = false;
    await askForm({
      title: t('Token umbenennen'), icon: 'pencil-outline', okLabel: t('Umbenennen'),
      fields: [{ key: 'name', label: t('Name'), value: entry.name, required: true, maxLength: MCP_TOKEN_NAME_MAX }],
      onSubmit: async (v) => { tried = true; await api().rename(id, v.name.trim()); return ''; },
    });
    if (!tried) return;
    st.error = '';
    await refresh({ focus });
  }

  async function revoke(id) {
    const entry = tokenById(id);
    if (!entry || st.busy) return;
    const yes = await ask(t('Token „{name}“ widerrufen? Programme mit diesem Token haben sofort keinen Zugriff mehr.', { name: entry.name }), {
      title: t('Token widerrufen'), kind: 'danger', icon: 'alert-outline',
      buttons: [{ label: t('Widerrufen'), value: true, danger: true }, { label: t('Abbrechen'), value: false, primary: true }],
    });
    if (!yes || st.busy) return;
    const ok = await run(async () => { await api().revoke(id); if (shown?.id === id) hideToken(); }, null);
    if (ok) nameInput.focus();
  }

  nameInput.addEventListener('input', syncForm);
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); create(); } });
  createButton.addEventListener('click', create);

  draw(null);
  refresh();
  const ctl = new AbortController();
  const reread = () => {
    if (!root.isConnected) { ctl.abort(); hideToken(); teardownTable(); return; }
    if (root.closest('[hidden]')) return;
    if (!st.busy) refresh({ quiet: true });
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reread(); }, { signal: ctl.signal });
  window.addEventListener('focus', reread, { signal: ctl.signal });
  return root;
}
