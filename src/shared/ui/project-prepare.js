import { el } from './dom.js';
import { t, tn } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { loadingBox, LOAD_DELAY_MS } from './loading-box.js';

const STEP_TEXT = {
  catalog: N_('Kurzfassungen des Projektkatalogs werden neu aufgebaut …'),
  devices: N_('Zwischenspeicher der Geräte wird neu aufgebaut …'),
};
const START_TEXT = N_('Projekt wird vorbereitet …');

export function prepareCountText(step, done, total) {
  if (!Number.isFinite(total) || total <= 0) return '';
  const d = Math.max(0, Math.min(Number(done) || 0, total));
  if (step === 'catalog') return tn(total, '{done} von 1 Produkt', '{done} von {n} Produkten', { done: d });
  if (step === 'devices') return tn(total, '{done} von 1 Gerät', '{done} von {n} Geräten', { done: d });
  return '';
}

export function createProjectPrepare(host) {
  const box = loadingBox(t(START_TEXT));
  const text = box.querySelector('.devinfo-loading-text');
  const fill = el('div', 'import-bar-fill');
  const bar = el('div', 'import-bar project-prepare-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', hidden: '' }, fill);
  const count = el('div', 'project-prepare-count', { hidden: '' });
  const element = el('div', 'project-prepare', { 'aria-busy': 'true' }, el('div', 'project-prepare-stack', {}, box, bar, count));
  host?.classList.add('is-preparing');
  host?.append(element);
  let alive = true;
  return {
    element,
    update({ step = null, steps = {} } = {}) {
      if (!alive) return;
      const label = t(STEP_TEXT[step] ?? START_TEXT);
      if (text.textContent !== label) text.textContent = label;
      const s = steps?.[step] ?? {};
      const total = Number(s.total);
      const done = Math.max(0, Math.min(Number(s.done) || 0, Number.isFinite(total) ? total : 0));
      const has = Number.isFinite(total) && total > 0;
      bar.hidden = !has;
      count.hidden = !has;
      if (!has) return;
      const pct = Math.round((done / total) * 100);
      fill.style.width = `${pct}%`;
      bar.setAttribute('aria-valuenow', String(pct));
      count.textContent = prepareCountText(step, done, total);
    },
    destroy() {
      if (!alive) return;
      alive = false;
      element.remove();
      host?.classList.remove('is-preparing');
    },
  };
}

export async function prepareProject({ api, prj, host, onError = () => {}, delay = LOAD_DELAY_MS } = {}) {
  if (typeof api?.projects?.prepare !== 'function') return;
  let view = null;
  let last = null;
  const timer = setTimeout(() => { view = createProjectPrepare(host); if (last) view.update(last); }, delay);
  try {
    await api.projects.prepare(prj, { onProgress: (x) => { last = x; view?.update(x); } });
  } catch (e) {
    if (e?.status !== 423 && e?.status !== 404) onError(t('Das Projekt ließ sich nicht vorbereiten: {error}', { error: e?.message ?? String(e) }));
  } finally {
    clearTimeout(timer);
    view?.destroy();
  }
}
