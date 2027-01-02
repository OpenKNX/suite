import { t } from './i18n.js';
import { openSuiteSettings } from './suite-settings-dialog.js';
import { createNetworkPoll } from './network-access-section.js';
import { createStartApi } from './start-api.js';
import { UI_LANG_HEADER } from '../core/i18n.js';

const LICENSES = '_start/licenses.txt';

function languageClient(doc, fetchImpl) {
  const request = async (method, value) => {
    const headers = { [UI_LANG_HEADER]: doc.documentElement.lang, ...(value ? { 'Content-Type': 'application/json' } : {}) };
    let data = null;
    try {
      const res = await fetchImpl('_language', { method, cache: 'no-store', credentials: 'same-origin', headers, ...(value ? { body: JSON.stringify(value) } : {}) });
      data = await res.json();
      if (res.ok && typeof data?.lang === 'string') return data.lang;
    } catch { }
    throw new Error(typeof data?.error === 'string' ? data.error : method === 'PUT' ? t('Die Sprache konnte nicht gespeichert werden.') : t('Die Sprache konnte nicht gelesen werden.'));
  };
  return { get: () => request('GET'), set: (lang) => request('PUT', { lang }) };
}

export function wireStartSettings({ doc = document, fetchImpl = (...a) => globalThis.fetch(...a), bridge = globalThis.openknxNetwork, autostart = globalThis.openknxAutostart, update = null, pollMs = 5000 } = {}) {
  const button = doc.querySelector('.start-foot [data-action="settings"]');
  if (!button) return null;
  const icon = button.querySelector('.mdi');
  const language = languageClient(doc, fetchImpl);
  const startApi = createStartApi({ doc, fetchImpl });
  const api = { about: async () => ({ version: button.dataset.version || null, hash: button.dataset.hash || null }), ...(doc.querySelector('.start-tool[href="editor/"]') ? startApi : { settingsBackup: startApi.settingsBackup }) };
  const about = {
    logo: '_start/openknx-logo-on-light.svg',
    updates: update,
    loadLicenses: async () => {
      const res = await fetchImpl(LICENSES, { cache: 'no-cache', credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    },
  };
  let open = null;
  let opening = false;
  let alive = true;

  function take(state) {
    icon.className = `mdi mdi-${state.problem ? 'alert-outline' : 'cog-outline'}`;
    if (state.problem) button.title = t('Problem beim Netzwerkzugriff'); else button.removeAttribute('title');
    open?.update(state);
  }
  const network = createNetworkPoll({ bridge, doc, pollMs, onState: take });
  async function show() {
    if (open || opening) return;
    opening = true;
    if (bridge && !network.state) await network.refresh();
    opening = false;
    if (!alive) return;
    const own = openSuiteSettings({ language, api, about, bridge, state: network.state, autostart, host: doc.body, onClose: () => { own.destroy(); open = null; button.focus(); }, onState: network.set });
    open = own;
  }
  button.addEventListener('click', show);
  button.hidden = false;
  network.start();
  return {
    destroy() {
      alive = false;
      network.stop();
      button.removeEventListener('click', show);
      open?.destroy();
      open = null;
    },
  };
}
