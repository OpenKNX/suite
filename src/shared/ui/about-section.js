import { el } from './dom.js';
import { t, locale } from './i18n.js';
import { versionLabel } from '../core/version-label.js';
import { writeClipboard } from './app-context-menu.js';

export function aboutRows(about, loc, { versionOnly = false } = {}) {
  const time = about?.buildTime ? new Date(about.buildTime) : null;
  return [
    [t('Version'), about ? versionLabel(t, about) : t('nicht verfügbar'), 'version'],
    ...(!versionOnly && time && !Number.isNaN(time.getTime())
      ? [[t('Build-Zeit'), `${time.toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} (UTC)`, 'build-time']] : []),
  ];
}

export function renderAboutSection(ctx, { sectionHead, versionOnly = !ctx.config.features?.projects } = {}) {
  const name = 'OpenKNX Suite';
  const row = ([label, value, key]) => el('div', 'project-setting-row', { 'data-key': key },
    el('span', 'project-setting-label', { text: label }), el('span', 'project-setting-value', { text: value }));
  const grid = el('div', 'settings-values settings-stats', {}, row([t('Version'), t('wird ermittelt …'), 'version']));
  const version = el('div', 'about-version', { 'data-key': 'version-big', text: t('wird ermittelt …') });
  const WEB = 'https://go.openknx.de/suite-home';
  const logo = el('a', 'about-logo', { href: WEB, target: '_blank', rel: 'noopener noreferrer' },
    el('img', '', { src: 'src/shared/assets/openknx-logo-on-light.svg', alt: 'OpenKNX', width: '117', height: '70' }));
  const copy = el('button', 'tool-btn icon-only about-copy', { type: 'button', 'data-action': 'copy-version', title: t('Version kopieren'), 'aria-label': t('Version kopieren'), disabled: true },
    el('span', 'mdi mdi-content-copy', { 'aria-hidden': 'true' }));
  copy.addEventListener('click', () => { writeClipboard(`${name} ${version.textContent}`); });
  const link = (text, href) => el('a', 'about-link', { href, target: '_blank', rel: 'noopener noreferrer' },
    el('span', '', { text }), el('span', 'mdi mdi-open-in-new', { 'aria-hidden': 'true' }));
  const links = el('div', 'about-links', {},
    link('Web', WEB),
    link('Wiki', 'https://go.openknx.de/suite-wiki'));
  const brand = el('div', 'about-text', {}, el('div', 'about-version-row', {}, version, copy), links);
  ctx.config.api.about().then((about) => about, () => null)
    .then((about) => {
      const rows = aboutRows(about, locale(), { versionOnly });
      version.textContent = rows[0][1];
      copy.disabled = !about;
      grid.replaceChildren(...rows.slice(1).map(row));
      grid.hidden = rows.length < 2;
    });
  return el('section', 'settings-section settings-about', { 'data-section': 'about' },
    sectionHead('information-outline', name),
    el('div', 'about-body', {}, el('div', 'about-main', {}, brand, grid), logo));
}
