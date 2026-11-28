import { el, t, locale, createViewFrame, uiSelect, labelSelect, languageOptions, ask, createStatusNotify, createMasterSection } from './bridge/editor-ui.mjs';
import { errorText } from './labels.js';
import { couplingStatus } from './coupling-status.js';

const cardText = (c) => `${c.name} – ${c.address}/${c.prefix}`;

export function createSettingsView({ host, api, store, langOverride = null, onSettings = () => {}, area: startArea = 'general', notify: notifyIn = null }) {
  const ownNotify = notifyIn ? null : createStatusNotify({ statusEl: null, ask });
  const notify = notifyIn ?? ownNotify;
  let destroyed = false;
  let current = startArea;
  let settings = null;
  let net = null;
  let about = null;
  let coupling = null;
  let loadError = null;
  let master = null;
  const ac = new AbortController();
  const content = el('div', 'settings-sections', {});

  const hint = (text, cls = '') => el('p', `settings-hint ${cls}`.trim(), { text });
  function field(id, label, control, hints = []) {
    const lab = el('label', 'project-setting-label', { for: id, text: label });
    labelSelect(lab, control.querySelector?.('.ui-sel'));
    return el('div', 'project-setting', {}, lab, control, ...hints);
  }
  function select(id, options, value, onChange) {
    const sel = uiSelect('project-input project-select', { id }, options.map((o) => ({ value: o.value, label: o.label, ...(o.title ? { title: o.title } : {}), selected: value === o.value })), { search: false });
    sel.addEventListener('change', () => onChange(sel.value, sel), { signal: ac.signal });
    return el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));
  }
  const head = (icon, title) => el('header', 'settings-section-head', {}, el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('h3', 'settings-section-title', { text: title }));

  async function save(patch, { restore }) {
    try {
      const r = await api.updateSettings(patch);
      if (destroyed) return null;
      settings = r.settings;
      onSettings(r.settings);
      return r;
    } catch (e) {
      if (destroyed) return null;
      restore();
      notify.setStatus(errorText(e), true);
      return null;
    }
  }

  function langCard() {
    const sel = select('virtual-settings-lang', languageOptions(settings.lang).map((l) => ({ value: l.value, label: l.own ? l.label : t(l.label) })), settings.lang, async (v, s) => {
      await save({ lang: v }, { restore: () => { s.value = settings.lang; } });
    });
    return el('section', 'settings-section', { 'data-section': 'lang' },
      head('translate', t('Sprache')),
      field('virtual-settings-lang', t('Sprache der Oberfläche'), sel, [
        hint(t('Gilt sofort für die ganze Oberfläche, bleibt gespeichert und gilt gemeinsam für OpenKNX Editor und OpenKNX Gerätemanager. „Automatisch“ folgt der Sprache des Browsers, sonst Deutsch. Die Oberfläche gibt es auf Deutsch und Englisch, bei anderen Sprachen auf Englisch.')),
        ...(langOverride ? [hint(t('Die Adresse enthält ?lang={lang}; diese Angabe gilt vorrangig, solange die Seite so geöffnet ist.', { lang: langOverride }))] : []),
      ]));
  }

  function aboutCard() {
    const row = (label, value) => el('div', 'settings-about-row', {}, el('span', 'settings-about-label', { text: label }), el('span', 'settings-about-value', { text: value }));
    const rows = [row(t('Version'), about?.version ?? t('Entwicklungsstand'))];
    if (about?.buildTime) rows.push(row(t('Build'), new Date(about.buildTime).toLocaleString(locale())));
    return el('section', 'settings-section', { 'data-section': 'about' }, head('information-outline', t('Über OpenKNX Virtual')), ...rows);
  }

  function masterCard() {
    master = createMasterSection({ api: api.master, sectionHead: head, errorText, showError: (text) => notify.setStatus(text, true), purpose: 'virtual' });
    return master.element;
  }

  function networkCard() {
    const sel = net.selected;
    const options = [{ value: '', label: net.auto ? t('Automatisch ({card})', { card: cardText(net.auto) }) : t('Automatisch (keine LAN-Karte gefunden: nur dieser Rechner)') }];
    for (const c of net.interfaces.filter((x) => x.usable)) options.push({ value: `${c.name}|${c.address}`, label: cardText(c), title: c.mac ?? '' });
    const missing = net.missing && sel ? `${sel.name}|${sel.address}` : null;
    if (missing) options.push({ value: missing, label: t('{name} – {address} (nicht verfügbar)', { name: sel.name || '–', address: sel.address }) });
    const value = !sel ? '' : missing ?? `${net.card.name}|${net.card.address}`;
    const stored = () => (!net.selected ? '' : net.missing ? `${net.selected.name}|${net.selected.address}` : `${net.card.name}|${net.card.address}`);
    const control = select('virtual-settings-network', options, value, async (v, s) => {
      const [name, ...rest] = v.split('|');
      const patch = { network: v ? { name, address: rest.join('|') } : null };
      const r = await save(patch, { restore: () => { s.value = stored(); } });
      if (!r) return;
      net = await api.network().catch(() => net);
      if (destroyed) return;
      show(current);
    });
    const cur = net.current;
    const state = [];
    if (cur.host) state.push(hint(t('Die Schnittstellen liegen auf {address}.', { address: cur.advertise ?? cur.host })));
    if (cur.search?.joined) state.push(hint(t('Suchanfragen von Editor und ETS6 werden beantwortet.')));
    else if (cur.search?.reason === 'tests') state.push(hint(t('Suchanfragen werden nicht beantwortet (unter Tests tritt Virtual keiner Multicast-Gruppe bei).')));
    else if (cur.search?.reason === 'error') state.push(hint(t('Suchanfragen können nicht beantwortet werden: {reason}', { reason: cur.search.error?.code ?? cur.search.error?.message ?? '' }), 'is-error'));
    else state.push(hint(t('Suchanfragen werden nicht beantwortet (nur mit einer Netzwerkkarte des LAN).')));
    const link = couplingStatus(coupling);
    if (link) state.push(hint(`${link.label}: ${link.tip}`));
    return el('section', 'settings-section', { 'data-section': 'network' },
      head('ethernet', t('Netzwerkkarte')),
      field('virtual-settings-network', t('Netzwerkkarte für die Schnittstellen'), control, [
        hint(t('Auf dieser Karte bietet Virtual seine Schnittstellen an, beantwortet Suchanfragen von Editor und ETS6 und koppelt sein IP-Backbone an den echten Bus. „Automatisch“ nimmt die erste geeignete LAN-Karte (nicht Loopback, nicht virtuell). Die Wahl bleibt gespeichert; ein Wechsel gilt sofort, offene Tunnel werden dabei getrennt.')),
        ...(net.overridden ? [hint(t('Virtual läuft rein virtuell (--isolated) auf 127.0.0.1; die Wahl hier wird gespeichert, gilt aber erst beim nächsten Start ohne --isolated.'), 'is-error')] : []),
        ...(net.missing ? [hint(t('Die gewählte Karte {name} ({address}) gibt es auf diesem Rechner nicht; Virtual wählt die Karte automatisch, die Wahl bleibt gespeichert.', { name: sel.name || '–', address: sel.address }), 'is-error')] : []),
        ...(net.canRebind ? [] : [hint(t('Die Anlage läuft ohne KNXnet/IP-Schnittstellen; die Wahl wird gespeichert und gilt beim nächsten Start.'))]),
        ...state,
      ]));
  }

  const areas = () => [
    { id: 'general', icon: 'cog-outline', title: t('Allgemein'), build: () => [langCard(), aboutCard(), ...(api.master ? [masterCard()] : [])] },
    { id: 'network', icon: 'ethernet', title: t('Netzwerk'), build: () => [networkCard()] },
  ];

  const frame = createViewFrame({
    icon: 'cog-outline', title: t('Einstellungen'), items: areas(), selected: current, cls: 'settings-frame virtual-settings',
    onSelect: (id) => { show(id); },
  });
  frame.main.append(el('div', 'settings-page', {}, content));
  const status = el('p', 'settings-hint', { text: t('Einstellungen werden geladen …') });
  content.append(status);
  host.append(frame.element);

  function show(id) {
    master?.destroy();
    master = null;
    current = id;
    frame.select(id);
    if (loadError) { content.replaceChildren(); notify.setStatus(errorText(loadError), true); return; }
    if (!settings || !net || !coupling) { content.replaceChildren(status); return; }
    content.dataset.area = id;
    content.replaceChildren(...areas().find((a) => a.id === id).build());
  }

  async function load() {
    try {
      const [s, n, c, a] = await Promise.all([api.settings(), api.network(), api.coupling(), Promise.resolve().then(() => api.about?.()).catch(() => null)]);
      if (destroyed) return;
      about = a ?? null;
      settings = s.settings;
      net = n;
      coupling = c;
      loadError = null;
    } catch (e) { if (!destroyed) loadError = e; }
    if (!destroyed) show(current);
  }
  const off = store.on((ev) => {
    if (ev.kind === 'settings' && !destroyed) { settings = ev.settings; show(current); }
    if (ev.kind === 'coupling' && !destroyed) api.coupling().then((c) => { if (!destroyed) { coupling = c; show(current); } }, () => {});
  });
  load();

  return {
    element: frame.element,
    area: () => current,
    show() { load(); },
    hide() {},
    destroy() {
      destroyed = true;
      master?.destroy();
      ownNotify?.destroy();
      off();
      ac.abort();
      frame.destroy();
      frame.element.remove();
    },
  };
}
