import { createBackboneKeyDialog } from './backbone-key-dialog.js';
import { createKeyringUnlockDialog, keyringNeedsUnlock } from './keyring-unlock-dialog.js';
import { t } from './i18n.js';

export const ROUTING_KEY_MISSING = 'routingKeyMissing';
export const backboneProblemText = () => t('Der Router hat den Backbone Key nicht angenommen.');

const shared = { running: null, dialog: null };

async function unlockForBackbone({ api, card, manual, host }) {
  const text = t('Für das gesicherte Routing an der Netzwerkkarte {card} ist kein Backbone Key bekannt. Der Schlüsselbund ist gesperrt, vielleicht steht er dort.', { card });
  const dlg = createKeyringUnlockDialog(host ?? document.body, { text, manualLabel: manual ? t('Backbone Key von Hand eingeben') : null, unlock: (pw) => api.keyring.unlock(pw) });
  shared.dialog = dlg;
  const outcome = await dlg.result;
  shared.dialog = null;
  return outcome;
}

async function run({ api, missing, unconfirmed, unlockProject, host }) {
  const session = api?.diagnostics?.routingSecureSession;
  if (!session) return 'none';
  if (missing?.reason === 'projectLocked' && missing.project?.id && typeof unlockProject === 'function') {
    let ok = false;
    try { ok = !!(await unlockProject(missing.project.id, {})); } catch { ok = false; }
    if (ok) return 'unlocked';
  }
  const card = missing?.card ?? unconfirmed?.card ?? '';
  if (!unconfirmed && typeof api.keyring?.unlock === 'function' && keyringNeedsUnlock(missing?.keyring)) {
    const outcome = await unlockForBackbone({ api, card, manual: true, host });
    if (outcome !== 'manual') return outcome;
  }
  const dlg = createBackboneKeyDialog(host ?? document.body, {
    cardText: card, keyring: missing?.keyring ?? null, problem: unconfirmed ? backboneProblemText() : null,
    onSubmit: async (values) => {
      try {
        await session.put({ ...(values.knxkeys !== undefined ? { knxkeys: values.knxkeys, password: values.password } : { key: values.key }),
          ...(values.remember && { remember: true, ...(values.keyringPassword !== undefined && { keyringPassword: values.keyringPassword }) }) });
        return null;
      } catch (e) {
        if (e?.status === 400 || e?.status === 403) return e.message;
        throw e;
      }
    },
  });
  shared.dialog = dlg;
  const ok = await dlg.result;
  shared.dialog = null;
  return ok ? 'saved' : 'cancelled';
}

export function askBackboneKey(o = {}) {
  if (!shared.running) shared.running = run(o).catch(() => 'none').finally(() => { shared.running = null; });
  return shared.running;
}

export function closeBackboneKeyPrompt() { shared.dialog?.destroy(); shared.dialog = null; }

async function unlockWithoutKeyDialog({ api, host }) {
  let k = null;
  let st = null;
  try { k = await api?.keyring?.state?.(); st = await api?.diagnostics?.state?.(); } catch { }
  if (!keyringNeedsUnlock(k)) return 'none';
  const key = [st?.active, ...(st?.routingKeyMissing ?? [])].find((x) => typeof x === 'string' && x.startsWith('routing:'));
  if (!key) return 'none';
  return unlockForBackbone({ api, card: key.slice('routing:'.length), manual: false, host });
}

export async function handleBackboneKeyError({ api, retry, unlockProject = null, host = null, onUnlocked = null } = {}) {
  if (!api?.diagnostics?.routingSecureSession) {
    if (!shared.running) shared.running = unlockWithoutKeyDialog({ api, host }).catch(() => 'none').finally(() => { shared.running = null; });
    if ((await shared.running) !== 'unlocked') return false;
    onUnlocked?.();
    await retry?.();
    return true;
  }
  let st = null;
  try { st = await api?.diagnostics?.state?.(); } catch { st = null; }
  const missing = st?.routingKeyMissing ?? null;
  const unconfirmed = st?.routingKeyUnconfirmed ?? null;
  if (!missing && !unconfirmed && !shared.running) return false;
  const outcome = await askBackboneKey({ api, missing, unconfirmed, unlockProject, host });
  if (outcome === 'saved' || outcome === 'unlocked') await retry?.();
  return outcome !== 'none';
}
