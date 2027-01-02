import { el, NO_AUTOFILL } from './dom.js';
import { t } from './i18n.js';
import { numberSpinner, parseNumber, fieldEdits } from './number-spinner.js';
import { APDU_MAX_LIMITS, DEFAULT_APDU_MAX, isApduMax } from '../core/apdu-max-setting.js';

export function renderApduMaxSection(ctx, { sectionHead }) {
  const api = () => ctx.config.api.apduMax;
  const [min, max] = APDU_MAX_LIMITS;
  let stored = DEFAULT_APDU_MAX;
  let loaded = false;
  let seq = 0;
  let ended = false;
  let inflight = null;
  const fail = (e) => { ctx.setStatus?.(e?.message ?? String(e), true); state.show(stored); spin.sync(); };

  const resetTitle = t('Auf Vorgabe ({n}) zurücksetzen', { n: DEFAULT_APDU_MAX });
  const resetBtn = el('button', 'project-clear', { type: 'button', tabindex: '-1', title: resetTitle, 'aria-label': resetTitle, 'data-clear': 'apdu-max', disabled: '' }, el('span', 'mdi mdi-close', { 'aria-hidden': 'true' }));
  resetBtn.addEventListener('mousedown', (e) => e.preventDefault());
  const spin = numberSpinner({ id: 'settings-apdu-max', min: 0, max, skip: [1, min - 1], disabled: true, extra: resetBtn, boxClass: 'settings-apdu-field', attrs: NO_AUTOFILL });
  const input = spin.input;
  const state = fieldEdits(input);
  const syncReset = () => { resetBtn.disabled = !loaded || stored === DEFAULT_APDU_MAX; spin.sync(); };

  state.show('');
  api().get().then((r) => {
    if (!isApduMax(r?.apduMax)) throw new Error(t('Die maximale APDU-Länge konnte nicht gelesen werden.'));
    stored = r.apduMax;
    state.show(stored);
    input.disabled = false;
    loaded = true;
    syncReset();
  }).catch((e) => { if (!ended) ctx.setStatus?.(e?.message ?? String(e), true); });

  const commit = () => {
    if (!loaded) return;
    if (state.untouched()) { state.show(inflight ?? stored); syncReset(); return; }
    const n = parseNumber(input.value, true);
    if (n === null || !isApduMax(n)) {
      ctx.setStatus?.(t('Ungültiger Wert: 0 (unbegrenzt) oder eine ganze Zahl von {min} bis {max} erwartet.', { min, max }), true);
      state.show(inflight ?? stored);
      spin.sync();
      return;
    }
    state.take();
    save(n);
  };
  const save = (n) => {
    if (n === (inflight ?? stored)) return;
    inflight = n;
    const mine = ++seq;
    api().set(n).then((r) => {
      if (mine !== seq) return;
      inflight = null;
      stored = isApduMax(r?.apduMax) ? r.apduMax : n;
      if (!state.edited()) state.show(stored);
      syncReset();
    }, (e) => { if (mine !== seq) return; inflight = null; fail(e); });
  };
  resetBtn.addEventListener('click', () => { if (loaded) save(DEFAULT_APDU_MAX); });
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
  input.addEventListener('blur', () => { if (state.edited()) commit(); });
  const section = el('section', 'settings-section settings-apdu-max', { 'data-section': 'apdu-max' },
    sectionHead('arrow-expand-horizontal', t('Telegrammlänge (APDU)')),
    el('div', 'project-setting', {},
      el('p', 'settings-hint', { text: t('Gilt für alle Verbindungen über Schnittstelle und Koppler ab dem nächsten Vorgang. 0 = unbegrenzt (es begrenzen nur Gerät, Schnittstelle und Koppler, höchstens 254), sonst 15 bis 254; die ETS6 nutzt 239 (Vorgabe). Unter 34 ist KNX Secure nicht möglich.') }),
      el('div', 'settings-apdu-row', {},
        el('label', 'project-setting-label', { for: 'settings-apdu-max', text: t('Maximale APDU-Länge') }),
        spin.element)));
  section.syncSettings = async () => {
    if (!loaded || ended || inflight !== null) return;
    const mine = seq;
    let r;
    try { r = await api().get({ background: true }); } catch { return; }
    if (ended || mine !== seq || inflight !== null || !isApduMax(r?.apduMax) || r.apduMax === stored) return;
    stored = r.apduMax;
    syncReset();
    const show = () => { if (!ended && inflight === null && !state.edited()) { state.show(stored); syncReset(); } };
    if (document.activeElement === input || input.spinner?.pending?.()) input.addEventListener('blur', () => { setTimeout(show, 0); }, { once: true });
    else show();
  };
  section.destroy = () => { ended = true; };
  return section;
}
