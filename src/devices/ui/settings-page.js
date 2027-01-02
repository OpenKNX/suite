import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { descriptionMode } from './description-mode.js';
import { renderDeviceNameSection } from '../../shared/ui/device-name-section.js';
import { sectionHead, globalHead, resetButton, renderStoredLanguageSection, renderThemeSection } from '../../shared/ui/settings-card.js';
import { errorText } from './labels.js';
import { createViewFrame } from '../../shared/ui/side-nav.js';
import { renderKeyringSection } from '../../shared/ui/keyring-section.js';
import { renderConnectionsSection } from '../../shared/ui/connections-section.js';
import { renderApduMaxSection } from '../../shared/ui/apdu-max-section.js';
import { renderAboutSection } from '../../shared/ui/about-section.js';
import { renderSettingsBackupSection } from '../../shared/ui/settings-backup-section.js';
import { createNetworkAccess } from '../../shared/ui/network-access-section.js';
import { renderFlashLogSection } from './flash-log-section.js';
import { signHintShown, setSignHintShown } from './sign-hint.js';

const suiteHead = globalHead('suite');
const sharedHead = globalHead('shared');

function deviceNameCard(api, { sectionHead, setStatus }) {
  const section = renderDeviceNameSection({ sectionHead, id: 'devices-settings-description', checked: descriptionMode.on(), onChange: async (box) => {
    try {
      const r = await api.language.setDescriptionInName(box.checked);
      descriptionMode.apply(r?.descriptionInName);
    } catch (e) {
      box.checked = descriptionMode.on();
      setStatus(errorText(e), true);
    }
    section.refreshReset();
  }, onReset: true });
  descriptionMode.refresh(api).then(() => { section.querySelector('input').checked = descriptionMode.on(); section.refreshReset(); });
  return section;
}

function exportCard({ setStatus }) {
  const box = el('input', 'form-check', { type: 'checkbox', id: 'devices-settings-sign-hint' });
  box.checked = signHintShown();
  const reset = resetButton('sign-hint-default', () => box.checked, () => { box.checked = true; box.dispatchEvent(new Event('change')); });
  box.addEventListener('change', () => {
    if (!setSignHintShown(box.checked)) { box.checked = signHintShown(); setStatus(t('Einstellung konnte nicht auf dem Server gespeichert werden.'), true); }
    reset.update();
  });
  return el('section', 'settings-section', { 'data-section': 'export' }, sectionHead('package-down', t('Export'), reset),
    el('div', 'project-setting', {},
      el('p', 'settings-hint', { text: t('Fragt vor dem Herunterladen einer unsignierten Produktdatei (knxprod) aus dem Katalog nach. Abgeschaltet lädt „Erstelle .knxprod“ ohne Rückfrage – signiert, wenn signiert werden kann, sonst unsigniert.') }),
      el('label', 'settings-check', { for: 'devices-settings-sign-hint' }, box, el('span', '', { text: t('Hinweis beim Export ohne Signatur anzeigen') }))));
}

export function createSettingsPage({ host, api, setStatus = () => {}, area: wanted = 'general', onArea = () => {}, liveTopics = null }) {
  const ctx = { config: { api: { keyring: api.keyring, apduMax: api.apduMax, diagnostics: api.diagnostics, about: api.about, update: api.update, settingsBackup: api.settingsBackup } }, setStatus, ...(liveTopics && { liveTopics }) };
  let current = wanted || 'general';
  const content = el('div', 'settings-sections');
  let backup = null;
  const endBackup = () => { backup?.destroy(); backup = null; };
  const access = createNetworkAccess({ fail: (text) => setStatus(text, true), sectionHead: suiteHead });

  const areas = () => [
    { id: 'general', icon: 'cog-outline', title: t('Allgemein'), build: () => [renderStoredLanguageSection({ api: api.language, sectionHead: suiteHead, id: 'devices-settings-lang', setStatus, errorText }), ...(api.about ? [renderAboutSection(ctx, { sectionHead })] : []), renderThemeSection({ sectionHead: suiteHead, id: 'devices-settings-theme' }), deviceNameCard(api, { sectionHead: sharedHead, setStatus }), exportCard({ setStatus })] },
    { id: 'connections', icon: 'ethernet-cable', title: t('Verbindungen'), build: () => [renderConnectionsSection(ctx, { sectionHead: sharedHead }), renderKeyringSection(ctx, { sectionHead: suiteHead }), renderApduMaxSection(ctx, { sectionHead: sharedHead })] },
    ...(access.available ? [{ ...access.item(), build: () => access.nodes() }] : []),
    ...(api.flashLog ? [{ id: 'diagnostics', icon: 'stethoscope', title: t('Diagnose'), build: () => [renderFlashLogSection({ api, setStatus }, { sectionHead })] }] : []),
    ...(api.settingsBackup ? [{ id: 'backup', icon: 'backup-restore', title: t('Sicherung'), build: () => [backup = renderSettingsBackupSection(ctx, { sectionHead: suiteHead })] }] : []),
  ];

  const shownArea = () => areas().find((a) => a.id === current) ?? areas()[0];
  function settle() {
    if (access.pending || areas().some((a) => a.id === current)) return;
    current = 'general';
    frame.select(current);
    onArea(current, { replace: true });
  }
  function draw() {
    const area = shownArea();
    endBackup();
    content.dataset.area = area.id;
    access.keepFocus(() => content.replaceChildren(...area.build()));
  }
  const clear = () => { endBackup(); content.replaceChildren(); };

  const page = el('div', 'settings-page', {}, content);
  const frame = createViewFrame({
    icon: 'cog-outline', title: t('Einstellungen'), items: areas(), selected: shownArea().id, cls: 'settings-frame devices-settings', tabbed: true,
    onSelect: (id) => { current = id; frame.select(id); draw(); onArea(id); },
  });
  frame.main.append(page);
  host.append(frame.element);
  access.listen(() => {
    frame.setItem(access.item(), 'connections');
    if (content.dataset.area === 'access') access.fill(content);
    else if (current === 'access' && !frame.element.hidden) { frame.select(current); draw(); }
    settle();
  });
  queueMicrotask(settle);
  const enter = () => { access.start(); draw(); };
  const leave = () => { access.stop(); clear(); };
  return {
    get element() { return frame.element; },
    area: () => current,
    setArea(id) { current = id || 'general'; settle(); frame.select(shownArea().id); },
    showConnection(key) { ctx.connectionFocus = key; current = 'connections'; frame.select(current); draw(); onArea(current); },
    show() { enter(); },
    hide() { leave(); },
    setVisible(on) { frame.element.hidden = !on; if (on) enter(); else leave(); },
    followBackup() { backup?.syncSettings().catch(() => {}); },
    destroy() { access.stop(); endBackup(); frame.destroy(); frame.element.remove(); },
  };
}
