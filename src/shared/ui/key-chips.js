
import { formatShortcut, formatGesture, gestureIcon } from './keys.js';
import { t } from './i18n.js';

const mk = (doc, cls, text) => {
  const n = doc.createElement('span');
  n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export function appendOperation(doc, parent, { keys, gesture, sep = ' + ' }) {
  if (keys) parent.append(mk(doc, 'tip-keychip', formatShortcut(keys)));
  if (keys && gesture) parent.append(doc.createTextNode(sep));
  if (gesture) {
    const chip = mk(doc, 'tip-keychip tip-gesture');
    const icon = gestureIcon(gesture);
    if (icon) chip.append(mk(doc, `mdi ${icon}`));
    chip.append(doc.createTextNode(formatGesture(gesture)));
    parent.append(chip);
  }
  return parent;
}

export const multiSelectTip = (title) => ({
  title,
  actions: [
    { text: t('Auswählen'), gesture: 'click' },
    { text: t('Hinzufügen oder entfernen'), keys: 'mod', gesture: 'click' },
    { text: t('Bereich'), keys: 'shift', gesture: 'click' },
  ],
});
