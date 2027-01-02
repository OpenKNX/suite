import { defineMcpActions } from '../../../shared/core/mcp-actions.js';
import { normalizeLevels } from '../../../shared/core/mcp-levels.js';
import { N_ } from '../../../shared/core/i18n.js';

const DIAGNOSE = ['diagnose', N_('Diagnose')];

export const BASICS_ACTIONS = defineMcpActions({
  prefix: 'diagnose_',
  topics: [
    ['groupmonitor', N_('Gruppenmonitor'), [
      ['groupmonitor_list read', N_('Auflisten'), N_('Listet die laufenden Gruppenmonitore auf')],
      ['groupmonitor_start write on', N_('Starten'), N_('Startet einen Gruppenmonitor, auf Wunsch mit Projekt')],
      ['groupmonitor_telegram_list read', N_('Telegramme lesen'), N_('Liest die mitgehörten Telegramme')],
      ['groupmonitor_read read', N_('Wert abfragen'), N_('Fragt den Wert einer Gruppenadresse auf dem Bus ab')],
      ['groupmonitor_stop write on', N_('Beenden'), N_('Beendet einen selbst gestarteten Gruppenmonitor')],
      ['groupmonitor_write write bus', N_('Wert senden'), N_('Sendet einen Wert mit DPT an eine Gruppenadresse')],
    ], DIAGNOSE],
    ['busmonitor', N_('Busmonitor'), [
      ['busmonitor_list read', N_('Auflisten'), N_('Listet die laufenden Busmonitore auf')],
      ['busmonitor_start write on', N_('Starten'), N_('Startet einen Busmonitor auf einer freien Verbindung')],
      ['busmonitor_telegram_list read', N_('Telegramme lesen'), N_('Liest alles Mitgehörte als Rohdaten')],
      ['busmonitor_stop write on', N_('Beenden'), N_('Beendet einen selbst gestarteten Busmonitor')],
    ], DIAGNOSE],
  ],
  legacy: { levelsOf: normalizeLevels, required: {} },
  renamed: [{ groupmonitor_telegrams: 'groupmonitor_telegram_list', busmonitor_telegrams: 'busmonitor_telegram_list' }],
});

export function deriveBasics(data, used, editorLegacy) {
  const all = (fn) => Object.fromEntries(BASICS_ACTIONS.names.map((n) => [n, fn(n)]));
  const stored = data?.areas?.editor;
  let telegrams;
  let read;
  if (stored) {
    const old = (n) => (data.actions[n] ?? !stored.off) === true;
    telegrams = old('editor_monitor_telegrams');
    read = old('editor_group_read');
  } else if (editorLegacy().allowed === true) {
    telegrams = true;
    read = true;
  } else {
    return all(used ? () => false : BASICS_ACTIONS.defaultOf);
  }
  const short = (n) => n.slice('diagnose_groupmonitor_'.length);
  const grant = { list: telegrams, telegram_list: telegrams, read, start: telegrams && read, stop: telegrams && read, write: false };
  return all((n) => (n.startsWith('diagnose_groupmonitor_') ? grant[short(n)] === true : false));
}
