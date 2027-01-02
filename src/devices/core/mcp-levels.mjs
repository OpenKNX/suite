import { N_ } from '../../shared/core/i18n.js';
import { MCP_READ_WRITE_LEVELS, mcpLevelsWithHints } from '../../shared/core/mcp-levels.js';

export const DEVICES_MCP_LEVELS = mcpLevelsWithHints({
  read: N_('Geräte, ihren Zustand und verfügbare Updates ansehen, anpingen, Dateien auflisten und lesen und die Konsole mitlesen – über USB, KNX-Bus oder Netzwerk. Gilt immer, sobald das Werkzeug erlaubt ist.'),
  write: N_('Firmware aufspielen und starten, Dateien schreiben und löschen und gefundene Geräte übernehmen – über USB, KNX-Bus oder Netzwerk.'),
}, MCP_READ_WRITE_LEVELS);
export const DEVICES_MCP_LEVEL_IDS = Object.freeze(DEVICES_MCP_LEVELS.map((l) => l.id));
export const DEVICES_MCP_GRANTABLE_LEVELS = Object.freeze(DEVICES_MCP_LEVEL_IDS.filter((id) => id !== 'read'));

const FORMER = ['edit', 'bus', 'program', 'destructive'];
export function normalizeDevicesLevels(stored) {
  const list = Array.isArray(stored) ? stored : [];
  return new Set(list.includes('write') || FORMER.every((id) => list.includes(id)) ? ['read', 'write'] : ['read']);
}
