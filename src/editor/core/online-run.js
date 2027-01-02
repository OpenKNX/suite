import { N_ } from '../../shared/core/i18n.js';
import { coded } from '../../shared/core/calc/script-write.js';

const MAX_PROGRESS_TEXT = 200;

const CODES = {
  ended: () => coded(N_('Die Online-Sitzung wurde beendet.')),
  reply: () => coded(N_('Ungültige Antwort der Online-Sitzung.')),
  args: (m) => coded(N_('Ungültige Argumente für {name}()'), { name: String(typeof m.name === 'string' ? m.name : '').slice(0, 80) }),
  cfgSet: () => coded(N_('Die Online-Konfiguration des Skript-Workers ist bereits gesetzt.')),
  cfgInvalid: () => coded(N_('Die Online-Konfiguration des Skript-Workers ist ungültig.')),
  cfgMissing: () => coded(N_('Die Online-Konfiguration des Skript-Workers fehlt.')),
};
export const codeError = (m) => (Object.hasOwn(CODES, m.code) ? CODES[m.code](m) : null);

export function acceptProgress(m) {
  const out = {};
  if (typeof m.text === 'string' && m.text.length <= MAX_PROGRESS_TEXT) out.text = m.text;
  if (typeof m.value === 'number' && Number.isFinite(m.value)) out.value = m.value;
  return 'text' in out || 'value' in out ? out : null;
}
