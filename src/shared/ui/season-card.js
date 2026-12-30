import { el } from './dom.js';
import { t } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { uiSelect } from './ui-select.js';
import { sectionHead } from './settings-card.js';
import { SEASONS, seasonFor } from '../core/season-date.js';
import { getSeasonChoice, setSeasonChoice, getSeasonPicker, setSeasonPicker, getHiddenSeasons, setSeasonHidden, watchSeasonChoice, watchSeasonDay } from '../platform/season-choice.js';

const NAMES = {
  snow: N_('Schnee'), valentine: N_('Valentinstag'), carnival: N_('Karneval'), easter: N_('Ostern'),
  autumn: N_('Herbst'), halloween: N_('Halloween'), nicholas: N_('Nikolaus'), christmas: N_('Weihnachten'), newyear: N_('Silvester'),
};

export function renderSeasonSection({ sectionHead: head = sectionHead, id = 'settings-season', signal, now = () => new Date() } = {}) {
  const title = t('Oberfläche schmücken');
  const box = el('input', 'form-check', { type: 'checkbox', id: `${id}-on` });
  const text = el('span');
  const check = el('label', 'settings-check', {}, box, text);
  const body = el('div', 'project-setting');
  const section = el('section', 'settings-section', { 'data-section': 'season' }, head('party-popper', title), body);
  let today = null, sel = null;
  box.addEventListener('change', () => { if (today) setSeasonHidden(today, !box.checked); });

  function createSelect() {
    const options = [['auto', t('Automatisch')], ['off', t('Aus')], ...SEASONS.map((s) => [s, t(NAMES[s])])];
    const select = uiSelect('project-input project-select', { id: `${id}-pick`, 'aria-label': title }, options.map(([value, label]) => ({ value, label })), { search: false });
    select.addEventListener('change', () => setSeasonChoice(select.value));
    return select;
  }
  function sync() {
    const choice = getSeasonChoice(), pick = getSeasonPicker();
    today = seasonFor(now());
    section.hidden = !pick && !today;
    if (section.hidden) {
      sel?.uiSelect.destroy();
      sel = null;
      body.replaceChildren();
    } else if (pick && !sel) {
      sel = createSelect();
      body.replaceChildren(el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down')));
    } else if (!pick && (sel || !body.firstChild)) {
      sel?.uiSelect.destroy();
      sel = null;
      body.replaceChildren(check);
    }
    if (sel) {
      sel.value = choice;
      if (sel.isOpen()) sel.setOptions(sel.options.map((o) => ({ ...o, selected: o.value === choice })));
    } else if (today) {
      box.checked = !getHiddenSeasons().has(today);
      text.textContent = t(NAMES[today]);
    }
  }
  sync();
  watchSeasonChoice(sync, { signal });
  watchSeasonDay(() => { if (seasonFor(now()) !== today) sync(); }, { signal });
  section.togglePicker = () => {
    setSeasonPicker(!getSeasonPicker());
    if (!section.hidden) (sel ?? box).focus();
  };
  return section;
}
