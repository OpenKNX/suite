import { el } from './dom.js';
import { t } from './i18n.js';
import { createCrumbPath } from './crumb-path.js';

export function createCrumbBar(toolbar, { onNavigate = () => {} } = {}) {
  const crumbs = el('span', 'project-crumbs', { role: 'navigation', 'aria-label': t('Pfad') });
  const element = el('span', 'project-bar', { hidden: '' }, crumbs);
  const tools = toolbar.querySelector('#nav-tools');
  if (tools) tools.after(element); else toolbar.prepend(element);
  const path = createCrumbPath(crumbs, { onNavigate });
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => path.fit()) : null;
  watch?.observe(toolbar);
  return {
    element,
    update(list) { path.update(list); },
    setHidden(flag) { element.hidden = flag; if (!flag) path.fit(); },
    fit: () => path.fit(),
    destroy() { watch?.disconnect(); path.destroy(); element.remove(); },
  };
}
