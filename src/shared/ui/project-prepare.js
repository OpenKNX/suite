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

const syncHost = (host) => host?.classList.toggle('is-preparing', [...host.children].some((c) => c.classList.contains('project-prepare') && !c.hidden));

export function createProjectPrepare(host, { shown = true } = {}) {
  const box = loadingBox(t(START_TEXT));
  const text = box.querySelector('.devinfo-loading-text');
  const fill = el('div', 'import-bar-fill');
  const bar = el('div', 'import-bar project-prepare-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', hidden: '' }, fill);
  const count = el('div', 'project-prepare-count', { hidden: '' });
  const element = el('div', 'project-prepare', { 'aria-busy': 'true', ...(!shown && { hidden: '' }) }, el('div', 'project-prepare-stack', {}, box, bar, count));
  host?.append(element);
  syncHost(host);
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
    setShown(on) {
      if (!alive) return;
      if (host && element.parentNode !== host) host.append(element);
      element.hidden = !on;
      syncHost(host);
    },
    destroy() {
      if (!alive) return;
      alive = false;
      element.remove();
      syncHost(host);
    },
  };
}

export async function prepareProject({ api, prj, host, onError = () => {}, delay = LOAD_DELAY_MS, visible = () => true, onView = null, signal = null, keepView = false } = {}) {
  if (typeof api?.projects?.prepare !== 'function') return undefined;
  let view = null;
  let last = null;
  const timer = setTimeout(() => {
    if (signal?.aborted) return;
    view = createProjectPrepare(host, { shown: !!visible() });
    if (last) view.update(last);
    onView?.(view);
  }, delay);
  let offAbort = () => {};
  const aborted = new Promise((resolve) => {
    if (!signal) return;
    if (signal.aborted) { resolve(); return; }
    const f = () => resolve();
    signal.addEventListener('abort', f, { once: true });
    offAbort = () => signal.removeEventListener('abort', f);
  });
  try {
    const run = api.projects.prepare(prj, { onProgress: (x) => { last = x; view?.update(x); } });
    run.catch(() => {});
    return await Promise.race([run, aborted.then(() => undefined)]);
  } catch (e) {
    if (e?.status !== 423 && e?.status !== 404) onError(t('Das Projekt ließ sich nicht vorbereiten: {error}', { error: e?.message ?? String(e) }));
    return undefined;
  } finally {
    offAbort();
    clearTimeout(timer);
    if (!keepView || signal?.aborted) view?.destroy();
  }
}
