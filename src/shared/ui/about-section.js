import { el } from './dom.js';
import { t, locale } from './i18n.js';

export function aboutRows(about, loc, { versionOnly = false } = {}) {
  const version = about?.version ?? null;
  const time = about?.buildTime ? new Date(about.buildTime) : null;
  return [
    [t('Version'), version ?? (about ? t('Entwicklungsstand') : t('nicht verfügbar')), 'version'],
    ...(!versionOnly && time && !Number.isNaN(time.getTime())
      ? [[t('Build-Zeit'), `${time.toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} (UTC)`, 'build-time']] : []),
  ];
}

export function renderAboutSection(ctx, { sectionHead, versionOnly = !ctx.config.features?.projects } = {}) {
  const row = ([label, value, key]) => el('div', 'project-setting-row', { 'data-key': key },
    el('span', 'project-setting-label', { text: label }), el('span', 'project-setting-value', { text: value }));
  const grid = el('div', 'settings-values settings-stats', {}, row([t('Version'), t('wird ermittelt …'), 'version']));
  ctx.config.api.about().then((about) => about, () => null)
    .then((about) => grid.replaceChildren(...aboutRows(about, locale(), { versionOnly }).map(row)));
  return el('section', 'settings-section settings-about', { 'data-section': 'about' },
    sectionHead('information-outline', t('Über')), grid);
}
