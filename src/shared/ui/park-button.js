import { el } from './dom.js';
import { t } from './i18n.js';

export function createParkButton() {
  const element = el('button', 'project-park-btn', { type: 'button' }, el('span', 'mdi'));
  return {
    element,
    update({ empty, name, noLine = false, disabled = false }) {
      element.disabled = disabled;
      element.classList.toggle('is-auto', empty);
      element.firstChild.className = `mdi ${empty ? 'mdi-auto-fix' : 'mdi-close-circle-outline'}`;
      const label = empty ? t('Automatisch vergeben') : t('Parken');
      element.title = noLine ? t('Zum automatischen Vergeben zuerst eine Linie wählen.') : label;
      element.setAttribute('aria-label', `${name}: ${label}`);
    },
  };
}
