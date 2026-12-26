import { createContextMenu } from './context-menu.js';
import { versionCopyText } from './about-section.js';
import { writeClipboard } from './app-context-menu.js';
import { pt, t } from './i18n.js';

export function createLogoMenu(host = document.body, { onStatus, logout = null } = {}) {
  const ac = new AbortController();
  const menu = createContextMenu();
  let about = null;

  async function copyVersion() {
    if (!(await writeClipboard(versionCopyText(about)))) onStatus?.(t('Kopieren nicht möglich – der Browser verweigert den Zugriff auf die Zwischenablage.'), true);
  }

  host.addEventListener('contextmenu', (e) => {
    const logo = e.target?.closest?.('.shell-logo');
    const theme = window.__theme;
    if (!logo || !theme) return;
    e.preventDefault();
    const now = theme.get();
    const choice = (value, icon, label) => ({ action: value, icon, label, selected: now === value });
    menu.open([
      { header: true, icon: 'theme-light-dark', label: pt('Einstellungen', 'Darstellung') },
      { separator: true },
      choice('auto', 'brightness-auto', t('Automatisch')),
      choice('light', 'weather-sunny', t('Hell')),
      choice('dark', 'weather-night', t('Dunkel')),
      { separator: true },
      { action: 'copy-version', icon: 'content-copy', label: t('Version kopieren'), disabled: !about },
      ...(logout?.available() ? [{ separator: true }, { action: 'logout', icon: 'logout', label: t('Abmelden') }] : []),
    ], e.clientX, e.clientY, (action) => {
      if (action === 'copy-version') copyVersion();
      else if (action === 'logout') logout.run();
      else theme.set(action);
    }, { target: logo, extras: false });
  }, { signal: ac.signal });

  return {
    update(props) {
      about = props?.about ?? null;
      return Promise.resolve(logout?.update(props));
    },
    destroy() {
      ac.abort();
      menu.destroy();
    },
  };
}
