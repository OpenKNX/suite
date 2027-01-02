import { el, NO_AUTOFILL, syncChildren } from './dom.js';
import { t, pt } from './i18n.js';
import { sectionHead } from './settings-card.js';
import { writeClipboard } from './app-context-menu.js';
import { clippedTip } from './clipped-tip.js';

const ids = { n: 0 };
const ALL_CARDS = '*';
const hint = (text, cls = '', attrs = {}) => el('p', `settings-hint ${cls}`.trim(), { ...attrs, text });
const selKey = (selected) => (selected === ALL_CARDS ? ALL_CARDS : JSON.stringify([...selected].sort()));
export const networkIcon = (state) => (state.problem ? 'alert-outline' : 'lan');

function problemText({ problem, selected, port, addresses }) {
  const partly = addresses.length > 0;
  switch (problem) {
    case 'no-card':
      if (selected === ALL_CARDS) return t('Keine Netzwerkkarte ist verbunden. Der Zugriff startet, sobald eine verbunden ist.');
      return selected.length === 1 ? t('Die Netzwerkkarte „{card}“ ist nicht verbunden. Der Zugriff startet, sobald sie wieder verbunden ist.', { card: selected[0] })
        : t('Keine der gewählten Netzwerkkarten ist verbunden. Der Zugriff startet, sobald eine davon verbunden ist.');
    case 'port-in-use': return partly ? t('Der Netzwerkzugriff ist nicht auf allen Adressen möglich: Port {port} wird dort von einem anderen Programm benutzt.', { port })
      : t('Port {port} wird von einem anderen Programm benutzt. Der Zugriff startet, sobald der Port frei ist.', { port });
    case 'failed': return partly ? t('Der Netzwerkzugriff ist nicht auf allen Adressen möglich. Es wird weiter versucht.')
      : t('Der Netzwerkzugriff konnte nicht gestartet werden. Es wird weiter versucht.');
    case 'settings-damaged': return t('Die gespeicherte Einstellung konnte nicht gelesen werden. Der Netzwerkzugriff ist deshalb aus. Bitte neu einstellen.');
    default: return '';
  }
}

export function createNetworkCard(id, initial, { bridge, onChange, fail, sectionHead: head = sectionHead }) {
  let state = initial;
  let seen = { enabled: state.enabled, selected: state.selected };
  let own = new Set(state.selected === ALL_CARDS ? [] : state.selected);
  let busy = false;
  let asked = false;

  const warning = hint('', 'is-warning', { role: 'status' });
  const toggle = el('input', 'form-check', { type: 'checkbox', id: `${id}-on` });
  toggle.checked = state.enabled;
  const check = (input, text) => el('label', 'settings-check', {}, input, el('span', '', { text }));
  const all = el('input', 'form-check', { type: 'checkbox' });
  all.checked = state.selected === ALL_CARDS;
  const allRow = el('div', 'suite-net-card is-all', {}, check(all, t('Alle Netzwerkkarten')));
  const list = el('div', 'suite-net-cards', { role: 'group', 'aria-labelledby': `${id}-cards` }, allRow);
  const needCard = hint(t('Bitte mindestens eine Netzwerkkarte wählen.'), 'is-error', { id: `${id}-need-card`, role: 'alert', hidden: true });
  const password = el('input', 'project-input', { type: 'password', id: `${id}-pw`, spellcheck: 'false', ...NO_AUTOFILL });
  const reason = hint(t('Bitte zuerst ein Passwort festlegen.'), 'is-error', { id: `${id}-reason`, role: 'alert', hidden: true });
  const apply = el('button', 'tool-btn', { type: 'button', 'data-action': 'network-apply' }, el('span', 'mdi mdi-check', { 'aria-hidden': 'true' }), el('span', '', { text: t('Übernehmen') }));
  const risk = el('div', 'suite-net-warning', { role: 'note' }, el('span', 'mdi mdi-alert-outline', { 'aria-hidden': 'true' }), el('div', '', {},
    el('strong', '', { text: t('Nur in geschützten Netzwerken einschalten') }),
    el('span', '', { text: t('Wer sich anmeldet, hat praktisch Vollzugriff auf diesen Rechner und kann zum Beispiel Dateien lesen, ändern und löschen. Die Verbindung ist nicht verschlüsselt: In einem ungeschützten Netzwerk können andere das Passwort und alle Daten mitlesen.') })));
  const main = el('section', 'settings-section', { 'data-section': 'network-access' }, head('lan', t('Netzwerkzugriff')), warning, risk,
    el('div', 'project-setting', {}, check(toggle, t('Zugriff aus dem Netzwerk erlauben'))),
    el('div', 'project-setting', {}, el('span', 'project-setting-label', { id: `${id}-cards`, text: t('Netzwerkkarten') }), list, needCard),
    el('div', 'project-setting', {}, el('label', 'project-setting-label', { for: `${id}-pw`, text: t('Passwort') }), password, reason),
    el('div', 'suite-settings-row', {}, apply));

  const rows = new Map();
  function addressLine(url) {
    const copy = el('button', 'tool-btn', { type: 'button', 'aria-label': t('{url} kopieren', { url }) }, el('span', 'mdi mdi-content-copy', { 'aria-hidden': 'true' }), el('span', '', { text: t('Kopieren') }));
    copy.addEventListener('click', async () => { if (!await writeClipboard(url)) fail(t('Kopieren nicht möglich – der Browser verweigert den Zugriff auf die Zwischenablage.')); });
    return { copy, line: el('div', 'suite-net-address', {}, el('span', 'suite-net-url', { text: url }), copy) };
  }
  function cardRow(name) {
    const box = el('input', 'form-check', { type: 'checkbox' });
    box.addEventListener('change', () => { if (box.checked) own.add(name); else own.delete(name); refresh(); });
    const label = check(box, name);
    clippedTip(label, label.lastChild);
    const missing = el('span', 'suite-net-missing', { id: `${id}-missing-${++ids.n}`, text: t('nicht verbunden') });
    const addresses = el('div', 'suite-net-addresses');
    return { box, missing, addresses, lines: new Map(), row: el('div', 'suite-net-card', {}, label, addresses) };
  }
  const selection = () => (all.checked ? ALL_CARDS : [...own]);
  const needsPassword = () => toggle.checked && !state.hasPassword && !password.value;
  function showReason() {
    reason.hidden = !asked;
    password.classList.toggle('is-invalid', asked);
    if (asked) { password.setAttribute('aria-invalid', 'true'); password.setAttribute('aria-describedby', reason.id); }
    else { password.removeAttribute('aria-invalid'); password.removeAttribute('aria-describedby'); }
  }

  function syncCards() {
    const found = new Map(state.cards.map((c) => [c.name, c.addresses]));
    const names = [...new Set([...found.keys(), ...(state.selected === ALL_CARDS ? [] : state.selected), ...own])];
    for (const name of [...rows.keys()]) if (!names.includes(name)) rows.delete(name);
    for (const name of names) {
      if (!rows.has(name)) rows.set(name, cardRow(name));
      const r = rows.get(name);
      const urls = (found.get(name) ?? []).map((ip) => `http://${ip}:${state.port}`);
      for (const url of [...r.lines.keys()]) if (!urls.includes(url)) r.lines.delete(url);
      for (const url of urls) if (!r.lines.has(url)) r.lines.set(url, addressLine(url));
      syncChildren(r.addresses, urls.length ? urls.map((url) => r.lines.get(url).line) : [r.missing]);
      if (urls.length) r.box.removeAttribute('aria-describedby'); else r.box.setAttribute('aria-describedby', r.missing.id);
    }
    syncChildren(list, [allRow, ...names.map((name) => rows.get(name).row)]);
  }
  function refresh() {
    all.disabled = !toggle.checked;
    for (const [name, r] of rows) {
      r.box.checked = all.checked || own.has(name);
      r.box.disabled = !toggle.checked || all.checked;
      const off = !toggle.checked || !r.box.checked;
      r.row.classList.toggle('is-off', off);
      for (const { copy } of r.lines.values()) copy.disabled = off;
    }
    const selected = selection();
    const noCard = toggle.checked && !selected.length;
    const changed = toggle.checked !== state.enabled || selKey(selected) !== selKey(state.selected) || !!password.value;
    apply.disabled = noCard || !(changed || state.problem === 'settings-damaged');
    if (!needsPassword()) asked = false;
    showReason();
    needCard.hidden = !noCard;
    if (noCard) list.setAttribute('aria-describedby', needCard.id); else list.removeAttribute('aria-describedby');
  }
  function show(next) {
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    state = next;
    if (toggle.checked === seen.enabled) toggle.checked = state.enabled;
    seen.enabled = state.enabled;
    if (selKey(selection()) === selKey(seen.selected)) {
      all.checked = state.selected === ALL_CARDS;
      if (!all.checked) own = new Set(state.selected);
    }
    seen.selected = state.selected;
    syncCards();
    const text = problemText(state);
    if (warning.textContent !== text) warning.textContent = text;
    warning.hidden = !text;
    if (state.hasPassword) password.placeholder = t('Passwort ist gesetzt'); else password.removeAttribute('placeholder');
    refresh();
    if (focused && (!focused.isConnected || focused.disabled)) toggle.focus();
  }

  async function send() {
    if (state.problem === 'settings-damaged') {
      const untouched = selKey(selection()) === selKey(state.selected);
      const fresh = await bridge.get();
      if (fresh && !fresh.error) {
        const other = selKey(fresh.selected) !== selKey(state.selected);
        show(fresh);
        onChange(fresh);
        if (untouched && other) return;
      }
      if (apply.disabled) return;
    }
    if (needsPassword()) {
      asked = true;
      showReason();
      password.focus();
      return;
    }
    const sent = { enabled: toggle.checked, selected: selection(), ...(password.value ? { password: password.value } : {}) };
    const result = await bridge.apply(sent);
    if (!result?.state) { fail(result?.error === 'password-required' ? t('Bitte zuerst ein Passwort festlegen.') : t('Der Netzwerkzugriff konnte nicht geändert werden.')); return; }
    if (password.value === sent.password) password.value = '';
    seen = { enabled: sent.enabled, selected: sent.selected };
    const focused = document.activeElement === apply;
    show(result.state);
    if (focused && apply.disabled) toggle.focus();
    onChange(result.state);
  }
  async function run() {
    if (busy || apply.disabled) return;
    busy = true;
    apply.setAttribute('aria-disabled', 'true');
    try { await send(); } catch { fail(t('Der Netzwerkzugriff konnte nicht geändert werden.')); }
    busy = false;
    apply.removeAttribute('aria-disabled');
  }
  apply.addEventListener('click', run);
  password.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  password.addEventListener('input', refresh);
  toggle.addEventListener('change', refresh);
  all.addEventListener('change', refresh);
  show(state);
  return { node: main, update(next) { if (!busy) show(next); } };
}

export function createNetworkPoll({ bridge, doc = document, pollMs = 5000, onState }) {
  let state = null;
  let active = false;
  let last = 0;
  let timer = null;
  const take = (next) => { state = next; onState(next); };
  async function refresh() {
    const n = ++last;
    let next = null;
    try { next = await bridge.get(); } catch { }
    if (n !== last || !next || next.error) return;
    take(next);
  }
  async function poll() {
    clearTimeout(timer);
    if (!active || doc.visibilityState === 'hidden') return;
    await refresh();
    clearTimeout(timer);
    if (active && doc.visibilityState !== 'hidden') timer = setTimeout(poll, pollMs);
  }
  return {
    get state() { return state; },
    refresh,
    start() {
      if (active || !bridge) return;
      active = true;
      doc.addEventListener('visibilitychange', poll);
      poll();
    },
    stop() {
      active = false;
      last += 1;
      clearTimeout(timer);
      doc.removeEventListener('visibilitychange', poll);
    },
    set(next) { last += 1; take(next); },
  };
}

export function createNetworkAccess({ bridge = globalThis.openknxNetwork, doc = document, pollMs = 5000, fail, sectionHead: head } = {}) {
  let card = null;
  let listener = null;
  const poll = createNetworkPoll({ bridge, doc, pollMs, onState: (state) => { card?.update(state); listener?.(state); } });
  const id = `network-access-${++ids.n}`;
  const nodes = () => {
    const list = [];
    if (poll.state) {
      card ??= createNetworkCard(id, poll.state, { bridge, fail, sectionHead: head, onChange: (next) => poll.set(next) });
      list.push(card.node);
    }
    return list;
  };
  return {
    get state() { return poll.state; },
    get pending() { return !!bridge && !poll.state; },
    get available() { return !!poll.state; },
    item: () => ({ id: 'access', icon: poll.state ? networkIcon(poll.state) : 'lan', title: pt('Einstellungen', 'Zugriff') }),
    nodes,
    fill(container) { this.keepFocus(() => syncChildren(container, nodes())); },
    keepFocus(build) {
      const active = doc.activeElement;
      const focused = card?.node.contains(active) ? active : null;
      build();
      if (focused?.isConnected) focused.focus();
    },
    listen(fn) { listener = fn; },
    start: poll.start,
    stop() { poll.stop(); card = null; },
  };
}
