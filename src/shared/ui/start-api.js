import { t } from './i18n.js';
import { UI_LANG_HEADER } from '../core/i18n.js';
import { fileNameFromHeader } from '../core/download.js';
import { createKeyringClient } from '../core/keyring-client.js';
import { createSettingsBackupClient } from '../core/settings-backup-client.js';
import { createConnectionsClient, createApduMaxClient } from '../core/connections-client.js';

export function createStartApi({ doc = document, fetchImpl }) {
  async function send(method, path, body, { background = false, base = 'editor/api/' } = {}) {
    const headers = { [UI_LANG_HEADER]: doc.documentElement.lang, ...(background ? { 'X-OpenKNX-Background': '1' } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) };
    let res;
    try {
      res = await fetchImpl(`${base}${path}`, { method, cache: 'no-store', credentials: 'same-origin', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    } catch { throw new Error(t('Server nicht erreichbar.')); }
    if (res.ok) return res;
    let data = null;
    try { data = await res.json(); } catch { }
    throw Object.assign(new Error(typeof data?.error === 'string' ? data.error : t('Server-Antwort {status}', { status: res.status })), { status: res.status, data });
  }
  const call = async (...args) => {
    const res = await send(...args);
    try { return await res.json(); } catch { return null; }
  };
  const download = async (path, body) => {
    const res = await send('POST', path, body);
    return { blob: await res.blob(), name: fileNameFromHeader(res.headers.get('Content-Disposition')) ?? 'keyring.knxkeys' };
  };
  return {
    diagnostics: { connections: createConnectionsClient(call), state: () => call('GET', 'diagnostics/state', undefined, { background: true }) },
    keyring: createKeyringClient({ call, download }),
    apduMax: createApduMaxClient(call),
    settingsBackup: createSettingsBackupClient((method, sub, body, opts) => call(method, `_settings-backup${sub}`, body, { ...opts, base: '' })),
  };
}
