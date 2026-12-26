import { t } from './i18n.js';

export const LOGOUT_URL = '../_logout';

export function createLogout({ api, settle = async () => true, busy = () => false, hold = null, onStatus, doc = globalThis.document,
  fetchImpl = (...a) => globalThis.fetch(...a), reload = () => globalThis.location.reload(), navigate = (url) => globalThis.location.assign(url) }) {
  let about = null;
  let session = false;
  let running = false;
  const fail = (text) => onStatus?.(text, true);

  async function update(props) {
    about = props?.about ?? null;
    session = false;
    if (about?.suite !== true) return;
    try { session = (await api?.auth?.status?.())?.session === true; } catch { }
  }
  const available = () => !!about && (!!api?.auth?.active || (about.suite === true && session));

  async function run() {
    if (running) return;
    running = true;
    try {
      doc?.activeElement?.blur?.();
      if (busy()) { fail(t('Nicht abgemeldet: Es laufen noch Vorgänge.')); return; }
      let saved = false;
      try { saved = (await settle()) !== false; } catch { saved = false; }
      if (!saved) { fail(t('Nicht abgemeldet: Nicht alle Änderungen konnten gespeichert werden.')); return; }
      if (busy()) { fail(t('Nicht abgemeldet: Es laufen noch Vorgänge.')); return; }
      if (about?.suite !== true) { reload(); return; }
      const restore = await hold?.();
      let ok = false;
      try { ok = (await fetchImpl(LOGOUT_URL, { method: 'POST', cache: 'no-store', credentials: 'same-origin' })).ok; } catch { ok = false; }
      if (!ok) {
        await restore?.();
        fail(t('Abmelden nicht möglich: Der Server hat die Sitzung nicht beendet.'));
        return;
      }
      navigate('../');
    } finally { running = false; }
  }

  return { update, available, run };
}
