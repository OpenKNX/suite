import { el } from './dom.js';
import { t, pt, uiLang } from './i18n.js';
import { createDialogFrame } from './dialog-frame.js';
import { ask } from './dialog.js';
import { createStatusNotify } from './status-notify.js';
import { createViewFrame } from './side-nav.js';
import { sectionHead, renderLanguageSection, renderThemeSection } from './settings-card.js';
import { renderSeasonSection } from './season-card.js';
import { createAutostartCard } from './autostart-card.js';
import { isSeasonKey } from './keys.js';
import { renderAboutSection } from './about-section.js';
import { renderConnectionsSection } from './connections-section.js';
import { renderKeyringSection } from './keyring-section.js';
import { renderApduMaxSection } from './apdu-max-section.js';
import { renderSettingsBackupSection } from './settings-backup-section.js';
import { createNetworkCard, networkIcon } from './network-access-section.js';
import { uiLangForLang } from '../core/i18n.js';

const BACKUP_POLL_MS = 3000;
const ids = { n: 0 };
const notify = createStatusNotify({ ask: (text, { buttons }) => ask(text, { kind: 'error', title: t('Einstellungen'), buttons }) });
const fail = (text) => notify.setStatus(text, true);
function languageCard(slot, id, language) {
  let stored = '';
  let last = 0;
  let queue = Promise.resolve();
  const reloadNeeded = () => uiLangForLang(stored, navigator.languages ?? []) !== uiLang();
  const save = (value, sel) => {
    const n = ++last;
    queue = queue.then(() => language.set(value)).then((lang) => { stored = lang; }, (e) => { fail(e.message); }).then(() => {
      if (n !== last) return;
      sel.value = stored;
      card.setReloadPending(reloadNeeded());
      card.reset.update();
    });
  };
  const build = () => renderLanguageSection({ id, value: () => stored, onChange: save, onReload: () => location.reload() });
  let card = build();
  card.select.disabled = true;
  card.select.selectedIndex = -1;
  slot.append(card);
  language.get().then((lang) => {
    stored = lang;
    const ready = build();
    ready.setReloadPending(stored !== '' && reloadNeeded());
    card.replaceWith(ready);
    card = ready;
  }, (e) => {
    card.replaceWith(el('section', 'settings-section', { 'data-section': 'lang' }, sectionHead('translate', t('Bevorzugte Sprache'))));
    fail(e.message);
  });
}

export function openSuiteSettings({ language, api = {}, about = {}, bridge = null, state = null, autostart = null, host = document.body, onClose, onState } = {}) {
  const id = `suite-settings-${++ids.n}`;
  const ac = new AbortController();
  const frame = createDialogFrame({ kind: 'info', size: 'xl', title: t('Einstellungen'), icon: 'cog-outline', className: 'suite-settings', onCancel: () => onClose?.() });
  const sections = (area) => el('div', 'settings-sections', { 'data-area': area, hidden: area !== 'general' });

  const general = sections('general');
  languageCard(general, `${id}-lang`, language);
  const ctx = { config: { api }, setStatus: (text, isError) => { if (isError) fail(text); } };
  const aboutCard = api.about ? renderAboutSection(ctx, { sectionHead, ...about }) : null;
  if (aboutCard) general.append(aboutCard);
  general.append(renderThemeSection({ id: `${id}-theme`, signal: ac.signal }));
  const season = renderSeasonSection({ id: `${id}-season`, signal: ac.signal });
  general.append(season);
  const autostartCard = autostart ? createAutostartCard(general, { bridge: autostart, fail, id: `${id}-autostart` }) : null;
  const areas = [general];
  const items = [{ id: 'general', icon: 'cog-outline', title: t('Allgemein') }];
  const connections = api.keyring ? sections('connections') : null;
  if (connections) {
    areas.push(connections);
    items.push({ id: 'connections', icon: 'ethernet-cable', title: t('Verbindungen') });
  }
  let cards = [];
  function showConnections(on) {
    for (const c of cards) c.destroy?.();
    cards = on ? [renderConnectionsSection, renderKeyringSection, renderApduMaxSection].map((render) => render(ctx, { sectionHead })) : [];
    connections?.replaceChildren(...cards);
  }
  let network = null;
  if (bridge && state) {
    const area = sections('network');
    network = createNetworkCard(`${id}-net`, state, { bridge, fail, onChange: (next) => { mark(next); onState?.(next); } });
    area.append(network.node);
    areas.push(area);
    items.push({ id: 'network', icon: networkIcon(state), title: pt('Einstellungen', 'Zugriff') });
  }
  const backup = api.settingsBackup ? sections('backup') : null;
  if (backup) {
    areas.push(backup);
    items.push({ id: 'backup', icon: 'backup-restore', title: t('Sicherung') });
  }
  let backupCard = null;
  function showBackup(on) {
    backupCard?.destroy();
    backupCard = on ? renderSettingsBackupSection(ctx, { sectionHead, pollMs: BACKUP_POLL_MS }) : null;
    backup?.replaceChildren(...(on ? [backupCard] : []));
  }
  let current = 'general';
  function show(which) {
    if (which === current) return;
    current = which;
    showConnections(which === 'connections');
    showBackup(which === 'backup');
    for (const a of areas) a.hidden = a.dataset.area !== which;
    view.main.scrollTop = 0;
  }
  const view = createViewFrame({ icon: 'cog-outline', title: t('Einstellungen'), items, cls: 'settings-frame', navSplit: null,
    onSelect: show });
  view.main.append(el('div', 'settings-page', {}, ...areas));
  const mark = (next) => { view.element.querySelector('[data-area="network"] .cat-tree-icon').className = `cat-tree-icon mdi mdi-${networkIcon(next)}`; };
  frame.body.append(view.element);
  document.addEventListener('keydown', (e) => {
    if (current !== 'general' || !isSeasonKey(e)) return;
    e.preventDefault();
    e.stopPropagation();
    season.togglePicker();
  }, { capture: true, signal: ac.signal });
  const close = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Schließen') });
  close.addEventListener('click', () => onClose?.());
  frame.setButtons([close]);
  frame.open(host);
  view.element.querySelector('.view-nav-list').focus();

  let ended = false;
  return {
    update(next) { if (ended || !network) return; mark(next); network.update(next); },
    destroy() { if (ended) return; ended = true; ac.abort(); showConnections(false); showBackup(false); aboutCard?.destroy(); autostartCard?.destroy(); frame.close(); view.destroy(); },
  };
}
