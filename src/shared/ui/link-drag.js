import { el } from './dom.js';
import { t } from './i18n.js';

const EMPTY_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
export const ADORNER_OFFSET = { x: 20, y: 12 };

export const linkText = (target) => t('Verbinden mit {target}', { target });

const selectedLinkText = () => t('Mit ausgewählten Objekten verbinden');

export function createLinkDrag(doc = document) {
  const img = doc.defaultView?.Image ? new doc.defaultView.Image() : null;
  if (img) img.src = EMPTY_GIF;
  let flag = null;
  let ctl = null;
  let accepted = null;

  function end() {
    ctl?.abort();
    ctl = null;
    flag?.remove();
    flag = null;
    accepted = null;
  }

  function start(e, { type, data, icon, iconCls = '' }) {
    end();
    const dt = e.dataTransfer;
    dt.setData(type, data);
    dt.effectAllowed = 'link';
    if (img && typeof dt.setDragImage === 'function') dt.setDragImage(img, 0, 0);
    flag = el('div', 'link-adorner', { 'aria-hidden': 'true', hidden: '' },
      el('span', `link-adorner-icon mdi mdi-${icon} ${iconCls}`.trim()), el('span', 'link-adorner-text'));
    doc.body.append(flag);
    ctl = new AbortController();
    const { signal } = ctl;
    doc.addEventListener('dragover', (ev) => {
      if (!flag) return;
      flag.hidden = false;
      flag.style.left = `${ev.clientX + ADORNER_OFFSET.x}px`;
      flag.style.top = `${ev.clientY + ADORNER_OFFSET.y}px`;
      if (accepted !== ev) flag.classList.remove('is-target');
      accepted = null;
    }, { signal });
    doc.addEventListener('dragleave', (ev) => { if (flag && !ev.relatedTarget) flag.hidden = true; }, { signal });
    doc.addEventListener('drop', end, { signal });
    doc.addEventListener('dragend', end, { signal });
  }

  function accept(e, text, { selected = false } = {}) {
    if (e.ctrlKey || e.shiftKey || e.metaKey || (e.altKey && !selected)) return false;
    if (e.altKey) text = selectedLinkText();
    e.preventDefault();
    e.dataTransfer.dropEffect = 'link';
    accepted = e;
    if (flag) {
      flag.querySelector('.link-adorner-text').textContent = text;
      flag.classList.add('is-target');
    }
    return true;
  }

  return { start, accept, active: () => !!flag, destroy: end };
}
