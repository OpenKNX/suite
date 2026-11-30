import { setUiLang, uiLang, t, createLogin, uiLangForLang, installRegionMark, installOverlayScrollbars, createTooltips, linkSuiteHome, createAppContextMenu, createStatusNotify, ask } from './bridge/editor-ui.mjs';
import en from '../i18n/en/virtual.js';
import { createApi } from './api.js';
import { createPlantStore } from './plant-store.js';
import { createAppShell } from './app-shell.js';

const asked = new URLSearchParams(location.search).get('lang');
const override = asked === 'de' || asked === 'en' ? asked : null;

const pickLang = (chosen) => override ?? uiLangForLang(typeof chosen === 'string' ? chosen : '', navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean));

const api = createApi();
api.auth.restore();
installRegionMark();
installOverlayScrollbars();
createTooltips();
setUiLang(pickLang(null), { dicts: { en } });
document.title = t('OpenKNX Virtual');

const login = createLogin({ api, logo: 'src/shared/assets/logo-badge.svg', productName: 'Virtual', hint: t('Bitte Passwort eingeben, um OpenKNX Virtual zu öffnen.') });
await login.ensure({ tolerate: (e) => e?.code === 'network' }).catch(() => { });
login.watch();

const first = await api.settings().catch(() => null);
setUiLang(pickLang(first?.settings?.lang), { dicts: { en } });
api.about().then((about) => linkSuiteHome(about)).catch(() => {});
document.title = t('OpenKNX Virtual');

const notify = createStatusNotify({ statusEl: null, ask });
createAppContextMenu({ onStatus: (msg, err) => notify.setStatus(msg, err) });

const store = createPlantStore(api);
let shell = null;
let shown = uiLang();

function applyLang(chosen) {
  setUiLang(pickLang(chosen), { dicts: { en } });
  if (uiLang() === shown) return;
  shown = uiLang();
  document.title = t('OpenKNX Virtual');
  shell?.relabel();
}

shell = createAppShell({
  api, store,
  tabsHost: document.getElementById('shell-tabs'),
  viewsHost: document.getElementById('views'),
  langOverride: override,
  onSettings: (settings) => applyLang(settings.lang),
});
store.on((ev) => {
  if (ev.kind === 'settings') applyLang(ev.settings.lang);
  if (ev.kind === 'restarted') { api.auth.stash(); location.reload(); }
});
document.body.removeAttribute('aria-busy');
store.start().catch(() => { });
