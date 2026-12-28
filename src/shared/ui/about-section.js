import { el } from './dom.js';
import { t } from './i18n.js';
import { versionLabel } from '../core/version-label.js';
import { writeClipboard } from './app-context-menu.js';
import { createUpdateStatus, plainVersion } from './update-status.js';
import { createUpdateAction } from './update-action.js';
import { openUpdateDialog } from './update-dialog.js';
import { quietLink } from './quiet-link.js';
import { openLicensesDialog } from './licenses-dialog.js';

export function aboutLabel(about) {
  return about ? versionLabel(t, { ...about, version: about.version ? plainVersion(about.version) : about.version }) : t('nicht verfügbar');
}

const PRODUCT = 'OpenKNX Suite';
export const versionCopyText = (about) => `${PRODUCT} ${aboutLabel(about)}`;

export function renderAboutSection(ctx, { sectionHead, logo: logoSrc = 'src/shared/assets/openknx-logo-on-light.svg', loadLicenses, updates = null }) {
  const version = el('div', 'about-version', { 'data-key': 'version-big', text: t('wird ermittelt …') });
  const WEB = 'https://go.openknx.de/suite-home';
  const logo = el('a', 'about-logo', { href: WEB, target: '_blank', rel: 'noopener noreferrer' },
    el('img', '', { src: logoSrc, alt: 'OpenKNX', width: '84', height: '50' }));
  const copy = el('button', 'tool-btn icon-only about-copy', { type: 'button', 'data-action': 'copy-version', title: t('Version kopieren'), 'aria-label': t('Version kopieren'), disabled: true },
    el('span', 'mdi mdi-content-copy', { 'aria-hidden': 'true' }));
  let info = null;
  copy.addEventListener('click', () => { writeClipboard(versionCopyText(info)); });
  const tag = el('span', 'about-tag', { 'data-key': 'version-tag', title: t('Vorabversion (Test-Release)'), text: t('Vorabversion'), hidden: true });
  const link = (text, href, icon) => el('a', 'about-link', { href, target: '_blank', rel: 'noopener noreferrer' },
    el('span', `mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('span', '', { text }));
  const links = el('div', 'about-links', {},
    link('Web', WEB, 'web'),
    link('Wiki', 'https://go.openknx.de/suite-wiki', 'book-open-page-variant'),
    link(t('Spenden'), 'https://go.openknx.de/suite-donate', 'hand-heart'));
  let licenses = null;
  const licensesBtn = el('button', 'about-link about-licenses', { type: 'button', 'data-action': 'licenses' },
    el('span', 'mdi mdi-scale-balance', { 'aria-hidden': 'true' }), el('span', '', { text: t('Lizenzen') }));
  licensesBtn.addEventListener('click', () => { if (!licenses) licenses = openLicensesDialog({ load: loadLicenses, opener: licensesBtn, onClose: () => { licenses = null; } }); });
  links.append(licensesBtn);
  const foot = el('div', 'about-foot', {}, el('div', 'about-version-row', {}, version, copy, tag));
  let dialog = null;
  const client = updates ? null : ctx.config.api.update;
  const own = client ? createUpdateStatus(client) : null;
  const status = updates?.status ?? own;
  let action = null;
  let unsubscribe = null;
  if (status) {
    action = createUpdateAction(status, { onOpen: updates ? updates.open : () => { if (!dialog) dialog = openUpdateDialog(status, { onClose: () => { dialog = null; } }); } });
    foot.append(action.el);
    const syncTag = () => { tag.hidden = !(status.state?.channel === 'test' || tag.dataset.pre === '1'); };
    unsubscribe = status.subscribe(syncTag);
    syncTag();
  }
  own?.load().catch(() => {});
  ctx.config.api.about().then((about) => about, () => null)
    .then((about) => {
      info = about;
      version.textContent = aboutLabel(about);
      copy.disabled = !about;
      if (/^test\//.test(String(about?.version ?? ''))) { tag.dataset.pre = '1'; tag.hidden = false; }
    });
  const section = el('section', 'settings-section settings-about', { 'data-section': 'about' },
    sectionHead('information-outline', PRODUCT),
    el('div', 'about-top', {}, links, logo),
    foot);
  const quiet = [...section.querySelectorAll('a.about-link, a.about-logo')].map(quietLink);
  section.destroy = () => { for (const off of quiet) off(); licenses?.destroy(); dialog?.destroy(); action?.destroy(); unsubscribe?.(); own?.destroy(); };
  return section;
}
