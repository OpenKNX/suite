import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { uiLangForLang, languageOptions } from '../../shared/ui/ui-language.js';
import { uiSelect, labelSelect } from '../../shared/ui/ui-select.js';
import { errorText } from './labels.js';
import { createViewFrame } from '../../shared/ui/side-nav.js';
import { renderKeyringSection } from '../../shared/ui/keyring-section.js';
import { renderConnectionsSection } from '../../shared/ui/connections-section.js';
import { renderApduMaxSection } from '../../shared/ui/apdu-max-section.js';
import { renderAboutSection } from '../../shared/ui/about-section.js';
import { signHintShown, setSignHintShown } from './sign-hint.js';

function sectionHead(icon, title, action = null) {
  return el('header', 'settings-section-head', {},
    el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }),
    el('h3', 'settings-section-title', { text: title }),
    action);
}

function languageCard(api, { sectionHead, setStatus }) {
  const section = el('section', 'settings-section', { 'data-section': 'lang' }, sectionHead('translate', t('Sprache')));
  const reloadBox = el('div', 'settings-reload', { hidden: true });
  const reload = el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-reload'), el('span', '', { text: t('Jetzt neu laden') }));
  reload.addEventListener('click', () => location.reload());
  reloadBox.append(reload);
  const browser = () => (navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean));
  api.language.get().then(({ lang }) => {
    let stored = lang ?? '';
    const sel = uiSelect('project-input project-select', { id: 'devices-settings-lang' },
      languageOptions(stored).map((o) => ({ value: o.value, label: o.own ? o.label : t(o.label), selected: stored === o.value })), { search: false });
    sel.addEventListener('change', async () => {
      try {
        const r = await api.language.set(sel.value);
        stored = r.lang ?? '';
        const pending = uiLangForLang(stored, browser()) !== document.documentElement.lang;
        if (pending) setStatus(t('Gespeichert. Die Sprache gilt nach dem Neuladen der Seite.'));
        reloadBox.hidden = !pending;
      } catch (e) {
        sel.value = stored;
        setStatus(errorText(e), true);
      }
    });
    const lab = el('label', 'project-setting-label', { for: 'devices-settings-lang', text: t('Bevorzugte Sprache') });
    labelSelect(lab, sel);
    section.append(el('div', 'project-setting', {}, lab,
      el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down')),
      el('p', 'settings-hint', { text: t('Gilt gemeinsam für OpenKNX Editor, OpenKNX Virtual und OpenKNX Gerätemanager. Die Oberfläche gibt es auf Deutsch und Englisch, bei anderen Sprachen auf Englisch.') }),
      reloadBox));
  }).catch((e) => { setStatus(errorText(e), true); });
  return section;
}

function exportCard({ sectionHead, setStatus }) {
  const box = el('input', 'form-check', { type: 'checkbox', id: 'devices-settings-sign-hint' });
  box.checked = signHintShown();
  box.addEventListener('change', () => {
    if (!setSignHintShown(box.checked)) { box.checked = signHintShown(); setStatus(t('Einstellung konnte nicht auf dem Server gespeichert werden.'), true); }
  });
  return el('section', 'settings-section', { 'data-section': 'export' }, sectionHead('package-down', t('Export')),
    el('div', 'project-setting', {},
      el('label', 'settings-check', { for: 'devices-settings-sign-hint' }, box, el('span', '', { text: t('Hinweis beim Export ohne Signatur anzeigen') })),
      el('p', 'settings-hint', { text: t('Fragt vor dem Herunterladen einer unsignierten Produktdatei (knxprod) aus dem Katalog nach. Abgeschaltet lädt „Erstelle .knxprod“ ohne Rückfrage – signiert, wenn signiert werden kann, sonst unsigniert.') })));
}

export function createSettingsPage({ host, api, setStatus = () => {} }) {
  const ctx = { config: { api: { keyring: api.keyring, apduMax: api.apduMax, diagnostics: api.diagnostics, about: api.about } }, setStatus };
  let current = 'general';
  const content = el('div', 'settings-sections');

  const areas = () => [
    { id: 'general', icon: 'cog-outline', title: t('Allgemein'), build: () => [languageCard(api, { sectionHead, setStatus }), exportCard({ sectionHead, setStatus }),
      ...(api.about ? [renderAboutSection(ctx, { sectionHead, versionOnly: false })] : [])] },
    { id: 'connections', icon: 'ethernet-cable', title: t('Verbindungen'), build: () => [renderConnectionsSection(ctx, { sectionHead }), renderKeyringSection(ctx, { sectionHead }), renderApduMaxSection(ctx, { sectionHead })] },
  ];

  function draw() {
    const area = areas().find((a) => a.id === current) ?? areas()[0];
    content.dataset.area = area.id;
    content.replaceChildren(...area.build());
  }

  const frame = createViewFrame({
    icon: 'cog-outline', title: t('Einstellungen'), items: areas(), selected: current, cls: 'settings-frame devices-settings',
    onSelect: (id) => { current = id; frame.select(id); draw(); },
  });
  frame.main.append(el('div', 'settings-page', {}, content));
  host.append(frame.element);

  return {
    element: frame.element,
    show() { draw(); },
    hide() { content.replaceChildren(); },
    setVisible(on) { frame.element.hidden = !on; if (on) draw(); else content.replaceChildren(); },
    destroy() { frame.destroy(); frame.element.remove(); },
  };
}
