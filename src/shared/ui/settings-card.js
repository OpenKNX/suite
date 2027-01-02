import { el } from './dom.js';
import { t, pt, N_ } from './i18n.js';
import { uiSelect, labelSelect } from './ui-select.js';
import { languageOptions } from '../core/ui-language.js';
import { uiLangForLang } from '../core/i18n.js';

const SCOPE_TIPS = {
  suite: N_('Globale Einstellung: gilt für alle Werkzeuge der OpenKNX Suite'),
  shared: N_('Globale Einstellung: gilt für OpenKNX Editor und OpenKNX Gerätemanager'),
};

export function sectionHead(icon, title, action = null, { scope = null } = {}) {
  const tip = scope ? t(SCOPE_TIPS[scope]) : null;
  return el('header', tip ? 'settings-section-head has-scope' : 'settings-section-head', {},
    el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }),
    el('h3', 'settings-section-title', { text: title }),
    tip ? el('span', 'settings-scope mdi mdi-earth', { title: tip, role: 'img', 'aria-label': tip }) : null,
    action);
}

export const globalHead = (scope) => (icon, title, action = null) => sectionHead(icon, title, action, { scope });

export function resetButton(action, isDefault, run, { plural = false } = {}) {
  const title = plural ? t('Auf Standardwerte zurücksetzen') : t('Auf Standardwert zurücksetzen');
  const btn = el('button', 'tool-btn', { type: 'button', 'data-action': action, title }, el('span', 'mdi mdi-restore'), el('span', '', { text: plural ? t('Standardwerte') : t('Standardwert') }));
  btn.update = () => { btn.disabled = !!isDefault(); };
  btn.addEventListener('click', () => { run(); btn.update(); });
  btn.update();
  return btn;
}

export function renderLanguageSection({ sectionHead: head = sectionHead, id = 'settings-lang', value, onChange, extraHints = [], onReload = null, signal } = {}) {
  const stored = () => value() ?? '';
  const sel = uiSelect('project-input project-select', { id },
    languageOptions(stored()).map((o) => ({ value: o.value, label: o.own ? o.label : t(o.label), selected: stored() === o.value })), { search: false });
  sel.addEventListener('change', () => onChange(sel.value, sel), signal ? { signal } : undefined);
  const box = el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));
  const reset = resetButton('lang-default', () => stored() === '', () => { sel.value = ''; onChange('', sel); });
  const lab = el('label', 'project-setting-label', { for: id, text: t('Bevorzugte Sprache') });
  labelSelect(lab, sel);
  const reloadBox = el('div', 'settings-reload', { hidden: true });
  if (onReload) {
    const reload = el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-reload'), el('span', '', { text: t('Jetzt neu laden') }));
    reload.addEventListener('click', () => { onReload(); });
    reloadBox.append(reload);
  }
  const section = el('section', 'settings-section', { 'data-section': 'lang' },
    head('translate', t('Bevorzugte Sprache'), reset),
    el('div', 'project-setting', {}, lab,
      el('p', 'settings-hint', { text: t('Gilt für die Oberfläche (Deutsch, Englisch) und Produktdateien. Fehlt die Sprache dort, gilt deren Grundsprache.') }),
      el('div', 'settings-field-inline', {}, box, ...(onReload ? [reloadBox] : [])),
      ...extraHints.map((x) => el('p', 'settings-hint', { text: x }))));
  section.select = sel;
  section.reset = reset;
  section.setReloadPending = (on) => { reloadBox.hidden = !on; };
  return section;
}

export function renderStoredLanguageSection({ api, sectionHead: head = sectionHead, id, setStatus, errorText }) {
  const slot = el('div', '', { hidden: true });
  const browser = () => (navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean));
  api.get().then(({ lang }) => {
    let stored = lang ?? '';
    const card = renderLanguageSection({ sectionHead: head, id, value: () => stored, onReload: () => location.reload(),
      onChange: async (v, sel) => {
        const before = stored;
        try {
          const r = await api.set(v);
          stored = r.lang ?? '';
          const pending = uiLangForLang(stored, browser()) !== document.documentElement.lang;
          if (pending) setStatus(t('Gespeichert. Die Sprache gilt nach dem Neuladen der Seite.'));
          card.setReloadPending(pending);
        } catch (e) {
          stored = before;
          sel.value = stored;
          setStatus(errorText(e), true);
        }
        card.reset.update();
      } });
    slot.replaceWith(card);
  }).catch((e) => {
    slot.replaceWith(el('section', 'settings-section', { 'data-section': 'lang' }, head('translate', t('Bevorzugte Sprache'))));
    setStatus(errorText(e), true);
  });
  return slot;
}

const NO_THEME = { get: () => 'auto', set: () => {} };

export function renderThemeSection({ sectionHead: head = sectionHead, id = 'settings-theme', signal } = {}) {
  const theme = window.__theme ?? NO_THEME;
  const title = pt('Einstellungen', 'Darstellung');
  const sel = uiSelect('project-input project-select', { id },
    [['auto', t('Automatisch')], ['light', t('Hell')], ['dark', t('Dunkel')]].map(([value, label]) => ({ value, label, selected: theme.get() === value })), { search: false });
  const reset = resetButton('theme-default', () => theme.get() === 'auto', () => theme.set('auto'));
  sel.addEventListener('change', () => { theme.set(sel.value); reset.update(); });
  const lab = el('label', 'project-setting-label', { for: id, text: title });
  labelSelect(lab, sel);
  const section = el('section', 'settings-section', { 'data-section': 'theme' },
    head('theme-light-dark', title, reset),
    el('div', 'project-setting', {}, lab,
      el('p', 'settings-hint', { text: t('Wird in diesem Browser gemerkt und gilt für alle Werkzeuge. „Automatisch“ folgt der Einstellung des Betriebssystems.') }),
      el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'))));
  let shown = false;
  const sync = () => {
    if (!section.isConnected) { if (shown) window.removeEventListener('openknx:theme', sync); return; }
    shown = true;
    const value = theme.get();
    sel.value = value;
    if (sel.isOpen()) sel.setOptions(sel.options.map((o) => ({ ...o, selected: o.value === value })));
    reset.update();
  };
  window.addEventListener('openknx:theme', sync, signal ? { signal } : undefined);
  section.select = sel;
  section.reset = reset;
  return section;
}
