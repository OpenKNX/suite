import { el } from '../../shared/ui/dom.js';
import { t, pt } from '../../shared/ui/i18n.js';
import { createViewFrame } from '../../shared/ui/side-nav.js';
import { sectionHead, globalHead, renderStoredLanguageSection, renderThemeSection } from '../../shared/ui/settings-card.js';
import { renderAboutSection } from '../../shared/ui/about-section.js';
import { renderMcpTokenSection } from '../../shared/ui/mcp-token-section.js';
import { renderLogSettingsSection } from './log-settings-card.js';

const suiteHead = globalHead('suite');
export const SETTINGS_AREAS = ['general', 'access'];

export function createSettingsPage({ ctx, api, setStatus, area, onArea }) {
  let current = SETTINGS_AREAS.includes(area) ? area : 'general';
  let visible = false;
  const content = el('div', 'settings-sections');
  const areas = [
    { id: 'general', icon: 'cog-outline', title: t('Allgemein'), build: () => [renderStoredLanguageSection({ api: api.language, sectionHead: suiteHead, id: 'mcp-settings-lang', setStatus, errorText: (e) => e.message }), renderAboutSection(ctx, { sectionHead }), renderThemeSection({ sectionHead: suiteHead, id: 'mcp-settings-theme' }), renderLogSettingsSection({ api: api.log.settings, sectionHead: suiteHead, id: 'mcp-settings-log-days', setStatus })] },
    { id: 'access', icon: 'key-variant', title: pt('Einstellungen', 'Zugriff'), build: () => [renderMcpTokenSection(ctx, { sectionHead: suiteHead })] },
  ];
  const draw = () => {
    content.dataset.area = current;
    content.replaceChildren(...(visible ? areas.find((a) => a.id === current).build() : []));
  };
  const frame = createViewFrame({
    icon: 'cog-outline', title: t('Einstellungen'), cls: 'settings-frame', selected: current, tabbed: true,
    items: areas.map(({ id, icon, title }) => ({ id, icon, title })),
    onSelect: (id) => { current = id; draw(); onArea(id); },
  });
  frame.main.append(el('div', 'settings-page', {}, content));

  return {
    element: frame.element,
    setVisible(on) {
      frame.element.hidden = !on;
      if (on === visible) return;
      visible = on;
      draw();
    },
    setArea(id) {
      const next = SETTINGS_AREAS.includes(id) ? id : 'general';
      if (next === current) return;
      current = next;
      frame.select(next);
      draw();
    },
    area: () => current,
    destroy() { frame.destroy(); frame.element.remove(); },
  };
}
