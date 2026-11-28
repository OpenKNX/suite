import { askLogin } from './login-screen.js';
import { t } from './i18n.js';

export function createLogin({ api, ask = askLogin, logo = '', productName, hint }) {
  const state = { dialog: null };

  async function verify(password) {
    try {
      const s = await api.auth.status({ password });
      if (s.ok || !s.required) { api.auth.set(password); return ''; }
      return t('Falsches Passwort.');
    } catch (e) {
      return e instanceof TypeError || [502, 503, 504].includes(e?.status) ? t('Server nicht erreichbar.') : (e?.message || t('Anmeldung fehlgeschlagen.'));
    }
  }

  async function prompt() {
    while (!(await ask({ verify, logo, ...(productName ? { productName } : {}), ...(hint ? { hint } : {}) }))) { }
  }

  function run() {
    state.dialog ??= prompt().finally(() => { state.dialog = null; });
    return state.dialog;
  }

  return {
    async ensure({ tolerate = () => false } = {}) {
      let s;
      try { s = await api.auth.status(); } catch (e) { if (tolerate(e)) return; throw e; }
      if (!s.required || s.ok) return;
      api.auth.clear();
      await run();
    },
    watch() { return api.auth.onLost(() => { run(); }); },
  };
}
