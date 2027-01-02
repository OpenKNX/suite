import { el } from '../../shared/ui/dom.js';
import { t, tn } from '../../shared/ui/i18n.js';
import { uiSelect, labelSelect } from '../../shared/ui/ui-select.js';
import { resetButton } from '../../shared/ui/settings-card.js';
import { ask } from '../../shared/ui/dialog.js';

const daysText = (days) => tn(days, '{n} Tag Aufbewahrung', '{n} Tage Aufbewahrung');

export function renderLogSettingsSection({ api, sectionHead: head, id, setStatus }) {
  const slot = el('div', '', { hidden: true });
  const title = () => t('Protokoll');
  api.get().then((state) => {
    let days = state.days;
    const sel = uiSelect('project-input project-select', { id }, state.options.map((n) => ({ value: String(n), label: daysText(n), selected: n === days })), { search: false });
    const change = async (next) => {
      sel.value = String(days);
      if (next === days) return;
      if (next < days) {
        const yes = await ask(tn(next, 'Einträge, die älter als {n} Tag sind, werden aus dem Protokoll entfernt.', 'Einträge, die älter als {n} Tage sind, werden aus dem Protokoll entfernt.'), {
          title: t('Kürzer aufbewahren'), kind: 'danger', icon: 'delete-clock-outline',
          buttons: [{ label: t('Entfernen'), value: true, danger: true }, { label: t('Abbrechen'), value: false }],
        });
        if (yes !== true) return;
      }
      try { days = (await api.set(next)).days; } catch (e) { setStatus(e.message, true); }
      sel.value = String(days);
      reset.update();
    };
    const reset = resetButton('log-days-default', () => days === state.default, () => { change(state.default); });
    sel.addEventListener('change', () => { change(Number(sel.value)); });
    const lab = el('label', 'project-setting-label', { for: id, text: t('Aufbewahren') });
    labelSelect(lab, sel);
    slot.replaceWith(el('section', 'settings-section', { 'data-section': 'log' },
      head('format-list-bulleted-square', title(), reset),
      el('div', 'project-setting', {}, lab,
        el('p', 'settings-hint', { text: t('Die Aufrufe des Agenten werden unverschlüsselt gespeichert. Passwörter und Schlüssel sind nicht enthalten.') }),
        el('div', 'project-select-box', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down')))));
  }).catch((e) => {
    slot.replaceWith(el('section', 'settings-section', { 'data-section': 'log' }, head('format-list-bulleted-square', title())));
    setStatus(e.message, true);
  });
  return slot;
}
