import { el, NO_AUTOFILL } from './dom.js';
import { t } from './i18n.js';
import { isProductSearchToken, PRODUCT_SEARCH_URL } from '../core/product-search-token.js';

export function renderThirdPartySection(ctx, { sectionHead, saveSettings, loadSettings }) {
  const isSet = () => loadSettings().productSearchTokenSet === true;
  const input = el('input', 'project-input settings-token-input', { id: 'settings-product-search-token', type: 'password', spellcheck: 'false', 'aria-label': t('Token'), ...NO_AUTOFILL });
  const saveBtn = el('button', 'btn', { type: 'button', 'data-action': 'product-search-token-save', disabled: true }, el('span', '', { text: t('Speichern') }));
  const removeBtn = el('button', 'btn', { type: 'button', 'data-action': 'product-search-token-remove' }, el('span', '', { text: t('Entfernen') }));
  const state = el('p', 'settings-hint settings-token-state', { 'data-role': 'product-search-token-state' });

  const sync = () => {
    const set = isSet();
    input.placeholder = set ? t('Token hinterlegt – zum Ändern neuen Token eingeben') : 'rk_…';
    removeBtn.disabled = !set;
    saveBtn.disabled = !input.value.trim();
    saveBtn.textContent = set ? t('Ändern') : t('Speichern');
    state.textContent = set ? t('Ein Token ist hinterlegt.') : t('Kein Token hinterlegt.');
  };
  const done = (msg) => (ok, failText) => {
    ctx.setStatus?.(ok ? msg : failText, !ok);
    if (ok) input.value = '';
    sync();
  };
  const save = () => {
    const value = input.value.trim();
    if (!value) return;
    if (!isProductSearchToken(value)) { ctx.setStatus?.(t('Ungültiger Token: er beginnt mit „rk_“ und enthält keine Leerzeichen.'), true); return; }
    saveSettings({ productSearchToken: value }, done(t('Token gespeichert.')));
  };
  saveBtn.addEventListener('click', save);
  input.addEventListener('input', sync);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  removeBtn.addEventListener('click', () => { if (isSet()) saveSettings({ productSearchToken: null }, done(t('Token entfernt.'))); });
  sync();

  return el('section', 'settings-section settings-third-party', { 'data-section': 'third-party-product-search' },
    sectionHead('puzzle-outline', t('KNX Product Search Database')),
    el('div', 'project-setting', {},
      el('label', 'project-setting-label', { for: 'settings-product-search-token', text: t('Token') }),
      el('div', 'settings-token-row', {}, input, saveBtn, removeBtn),
      state,
      el('p', 'settings-hint', { text: t('Persönlicher Schlüssel (nur lesend, beginnt mit „rk_“) für KNX Product Search Database, {url}. Er wird nur in den Einstellungen dieses Editors auf dem Server gespeichert und nie angezeigt. Mit Token bietet der Dialog „Online-Katalog“ die Quelle „KNX Product Search Database“ an. Es gelten die Nutzungsbedingungen des Betreibers: eigener Schlüssel, Kontingent des Kontos, kein Massen-Download.', { url: PRODUCT_SEARCH_URL }) })));
}
