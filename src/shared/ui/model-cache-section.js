import { el } from './dom.js';
import { t, tn } from './i18n.js';
import { fmtSize } from './import-dialog.js';

export function renderModelCacheSection(ctx, { sectionHead }) {
  const api = () => ctx.config.api.modelCache;
  const state = el('p', 'settings-hint', { 'data-role': 'model-cache-state', text: t('wird ermittelt …') });
  const limit = el('p', 'settings-hint', { 'data-role': 'model-cache-limit', hidden: true });
  const button = el('button', 'tool-btn', { type: 'button', 'data-action': 'model-cache-clear', disabled: true }, el('span', 'mdi mdi-delete-sweep-outline'), el('span', '', { text: t('Zwischenspeicher leeren') }));
  let seq = 0;

  const show = (u) => {
    if (!u?.enabled) {
      state.textContent = u?.reason === 'noParserSum'
        ? t('Der Zwischenspeicher ist aus, weil die Fassung des Programms nicht ermittelt werden konnte.')
        : t('Der Zwischenspeicher ist ausgeschaltet.');
      limit.hidden = true;
      button.disabled = true;
      return;
    }
    state.textContent = u.files ? tn(u.files, '1 Datei, {size} belegt', '{n} Dateien, {size} belegt', { size: fmtSize(u.bytes) }) : t('Der Zwischenspeicher ist leer.');
    limit.textContent = t('Obergrenze: {size}; ist sie erreicht, wird das am längsten nicht benutzte Modell zuerst entfernt.', { size: fmtSize(u.maxBytes) });
    limit.hidden = false;
    button.disabled = !u.files;
  };
  const refresh = () => {
    const mine = ++seq;
    api().usage().then((u) => { if (mine === seq) show(u); }, () => {
      if (mine !== seq) return;
      state.textContent = t('Die Belegung des Zwischenspeichers konnte nicht ermittelt werden.');
      button.disabled = true;
    });
  };
  button.addEventListener('click', () => {
    button.disabled = true;
    ++seq;
    api().clear().then((r) => {
      ctx.setStatus?.(r?.files ? tn(r.files, '1 Datei entfernt ({size}).', '{n} Dateien entfernt ({size}).', { size: fmtSize(r.bytes) }) : t('Der Zwischenspeicher war bereits leer.'), false);
      refresh();
    }, (e) => { ctx.setStatus?.(e?.message ?? String(e), true); refresh(); });
  });
  refresh();

  return el('section', 'settings-section settings-model-cache', { 'data-section': 'model-cache' },
    sectionHead('database-clock-outline', t('Zwischenspeicher')),
    el('div', 'project-setting', {},
      state,
      limit,
      el('div', 'settings-token-row', {}, button),
      el('p', 'settings-hint', { text: t('Damit das erste Öffnen eines Geräts nach dem Start schneller geht, legt der Editor die aus den Produktdateien abgeleiteten Applikationsmodelle auf der Platte ab. Es sind nur abgeleitete Daten, keine Projektdaten. Produkte aus Projekten mit Passwort werden weder gelesen noch abgelegt. Leeren kostet nichts außer einer einmal langsameren nächsten Öffnung.') })));
}
