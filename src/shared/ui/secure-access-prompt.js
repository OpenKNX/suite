import { createSecureAccessDialog } from './secure-access-dialog.js';
import { createKeyringUnlockDialog, keyringNeedsUnlock } from './keyring-unlock-dialog.js';
import { t } from './i18n.js';
import { asksForTunnelAccess } from '../core/bus-status-text.js';
import { ROUTING_KEY_MISSING, handleBackboneKeyError } from './backbone-key-prompt.js';
import { isCloudTokenCode, askCloudToken } from './cloud-token-prompt.js';

const CODES = new Set(['secureNoAccess', 'secureLogin', 'secureBusy', ROUTING_KEY_MISSING]);
export const isSecureAccessCode = (code) => CODES.has(code) || isCloudTokenCode(code);
export const isSecureAccessError = (err) => isSecureAccessCode(err?.code) || asksForTunnelAccess(err);

const shared = { running: null };

async function offerUnlock({ api, host }) {
  const session = api?.diagnostics?.secureSession;
  const keyring = api?.keyring;
  if (!session || typeof keyring?.unlock !== 'function') return null;
  let pending = null;
  try { pending = await session.pending(); } catch { return null; }
  const ownWrong = pending?.wrong === true && (pending.source ?? 'entered') === 'entered';
  if (!pending?.key || ownWrong || !(pending.serial || pending.canRemember) || !keyringNeedsUnlock(pending.keyring)) return null;
  const text = pending.busy
    ? t('Die bekannten Zugänge zur gesicherten Schnittstelle {interface} sind belegt. Der Schlüsselbund ist gesperrt, vielleicht steht dort ein weiterer.', { interface: interfaceTextOf(pending) })
    : t('Für die gesicherte Schnittstelle {interface} ist kein passender Zugang bekannt. Der Schlüsselbund ist gesperrt, vielleicht steht er dort.', { interface: interfaceTextOf(pending) });
  return createKeyringUnlockDialog(host ?? document.body, { text, manualLabel: t('Zugang von Hand eingeben'), unlock: (pw) => keyring.unlock(pw) }).result;
}
const interfaceTextOf = (p) => (p.name ? `„${p.name}“ (${p.ip}:${p.port})` : `${p.ip}:${p.port}`);

async function ask({ api, host, forceWrong }) {
  const unlock = await offerUnlock({ api, host });
  if (unlock === 'unlocked' || unlock === 'cancelled') return unlock;
  let notice = {};
  for (;;) {
    const r = await askOnce({ api, host, forceWrong, ...notice });
    if (typeof r === 'string') return r;
    notice = r.notice;
  }
}

async function askOnce({ api, host, forceWrong, keyringWrong = false, keyringNotice = null }) {
  const session = api?.diagnostics?.secureSession;
  if (!session) return 'none';
  let pending = null;
  try { pending = await session.pending(); } catch { return 'none'; }
  if (!pending?.key) return 'none';
  const wrong = pending.source ? pending.wrong === true : forceWrong || pending.wrong === true;
  const dlg = createSecureAccessDialog(host ?? document.body, { interfaceText: interfaceTextOf(pending), purpose: pending.purpose, wrong, source: pending.source ?? null, busy: pending.busy ?? null, keyring: pending.canRemember === true ? (pending.keyring ?? null) : null, keyringWrong, keyringNotice });
  const got = await dlg.result;
  if (!got) return 'cancelled';
  try {
    await session.put({ key: pending.key, serial: pending.serial, purpose: pending.purpose, user: got.user, password: got.password, authCode: got.authCode, ...(got.remember && { remember: true, ...(got.keyringPassword !== undefined && { keyringPassword: got.keyringPassword }) }) });
  } catch (e) {
    const c = e?.data?.code;
    if (e?.status === 403 && c === 'password') return { notice: { keyringWrong: true } };
    if (e?.status === 403 && c === 'locked') return { notice: { keyringNotice: t('Der Schlüsselbund ist gesperrt – bitte zuerst entsperren.') } };
    if (e?.status === 400 && (c === 'invalid' || c === 'format')) return { notice: { keyringNotice: e.message } };
    throw e;
  }
  return 'saved';
}

export async function handleSecureError({ api, code, detail = '', params = null, retry, host = null, unlockProject = null, project = '', onUnlocked = null, serial = null } = {}) {
  if (!isSecureAccessError({ code, detail, params })) return false;
  if (isCloudTokenCode(code)) {
    const outcome = await askCloudToken({ api, project, code, host, serial });
    if (outcome === 'saved') await retry?.();
    return outcome === 'saved';
  }
  if (code === ROUTING_KEY_MISSING) return handleBackboneKeyError({ api, retry, host, unlockProject, onUnlocked });
  if (!shared.running) shared.running = ask({ api, host, forceWrong: code === 'secureLogin' }).finally(() => { shared.running = null; });
  let outcome = 'none';
  try { outcome = await shared.running; } catch { outcome = 'none'; }
  if (outcome === 'unlocked') onUnlocked?.();
  if (outcome === 'saved' || outcome === 'unlocked') await retry?.();
  return outcome !== 'none';
}
