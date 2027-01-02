import { N_ } from './i18n.js';

export const MCP_LEVELS = Object.freeze([
  { id: 'read', label: N_('Lesen'), hint: N_('Daten ansehen und vom Bus oder Gerät abfragen, ohne etwas zu ändern. Gilt immer, sobald das Werkzeug erlaubt ist.') },
  { id: 'edit', label: N_('Projekt ändern'), hint: N_('Projektdaten anlegen und ändern, zum Beispiel Namen, Gruppenadressen und Parameter.') },
  { id: 'bus', label: N_('Am Bus arbeiten'), hint: N_('Auf dem KNX-Bus etwas auslösen, zum Beispiel Werte senden oder ein Gerät blinken lassen.') },
  { id: 'program', label: N_('Programmieren'), hint: N_('Geräte programmieren und entladen.') },
  { id: 'destructive', label: N_('Zerstörende Aktionen'), hint: N_('Löschen, zum Beispiel Geräte samt ihrer Parameter und Secure-Schlüssel oder Teile des Projekts.') },
].map(Object.freeze));
export const MCP_LEVEL_IDS = Object.freeze(MCP_LEVELS.map((l) => l.id));
export const MCP_GRANTABLE_LEVELS = Object.freeze(MCP_LEVEL_IDS.filter((id) => id !== 'read'));

export const MCP_READ_WRITE_LEVELS = Object.freeze([
  MCP_LEVELS[0],
  Object.freeze({ id: 'write', label: N_('Schreiben'), hint: N_('Daten auf Geräten und in Dateien ändern.') }),
]);

export const mcpLevelsWithHints = (hints, base = MCP_LEVELS) => Object.freeze(base.map((l) => Object.freeze({ ...l, hint: hints[l.id] ?? l.hint })));

export function normalizeLevels(stored) {
  const list = Array.isArray(stored) ? stored : [];
  return new Set(['read', ...MCP_GRANTABLE_LEVELS.filter((id) => list.includes(id))]);
}

export const mcpTitleLang = (lang) => (/^de(-|$)/i.test(String(lang ?? '')) ? 'de' : 'en');

export const mcpTitledTools = (tools, translate) => tools.map((t) => (t.label ? { ...t, title: translate(t.label) } : t));
