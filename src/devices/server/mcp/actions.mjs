import { defineMcpActions } from '../../../shared/core/mcp-actions.js';
import { N_, NP_ } from '../../../shared/core/i18n.js';
import { normalizeDevicesLevels } from '../../core/mcp-levels.mjs';

const DIAG = ['diag', N_('Diagnose')];
const CATALOG = ['catalog', N_('Katalog')];

const TOPICS = [
  ['devices', N_('Geräte'), [
    ['device_list read', N_('Auflisten'), N_('Listet Geräte mit Zustand und Updates auf')],
    ['device_get read', N_('Anzeigen'), N_('Zeigt alle Angaben zu einem Gerät')],
    ['device_ping read', N_('Anpingen'), N_('Prüft per Adresse oder IP, ob ein Gerät antwortet')],
  ]],
  ['manual', N_('Manuelle Geräte'), [
    ['manual_list read', N_('Auflisten'), N_('Listet die von Hand angelegten Geräte auf')],
    ['manual_create write on', N_('Anlegen'), N_('Legt ein Gerät von Hand an')],
    ['manual_adopt write on', NP_('MCP', 'Übernehmen'), N_('Übernimmt ein gefundenes Gerät in die Liste')],
    ['manual_update write on', N_('Ändern'), N_('Ändert Name, Notiz, Adresse oder Seriennummer')],
    ['manual_delete destructive on', N_('Löschen'), N_('Löscht nur den Eintrag, nicht das Gerät')],
  ]],
  ['catalog_devices', N_('OpenKNX-Geräte'), [
    ['catalog_devices_list read', N_('Auflisten'), N_('Listet die Hardware im OpenKNX-Katalog auf')],
    ['catalog_devices_get read', N_('Anzeigen'), N_('Zeigt eine Hardware mit ihren Applikationen')],
  ], CATALOG],
  ['catalog_applications', N_('OpenKNX-Applikationen'), [
    ['catalog_applications_list read', N_('Auflisten'), N_('Listet die OpenKNX-Applikationen auf')],
    ['catalog_applications_get read', N_('Anzeigen'), N_('Zeigt eine Applikation mit ihren Versionen')],
    ['catalog_applications_adopt write on', NP_('MCP', 'Übernehmen'), N_('Übernimmt die Applikation eines Releases in den Editor')],
  ], CATALOG],
  ['catalog_imports', N_('Importe'), [
    ['catalog_imports_list read', N_('Auflisten'), N_('Listet die selbst importierten Zips auf')],
    ['catalog_imports_get read', N_('Anzeigen'), N_('Zeigt einen Import mit seinen Firmware-Dateien')],
    ['catalog_imports_create write on', N_('Anlegen'), N_('Importiert ein Zip aus der Ablage')],
    ['catalog_imports_adopt write on', NP_('MCP', 'Übernehmen'), N_('Übernimmt die Applikation eines Imports in den Editor')],
    ['catalog_imports_delete destructive on', N_('Löschen'), N_('Löscht einen Import aus dem Katalog')],
  ], CATALOG],
  ['firmware', N_('Firmware'), [
    ['firmware_candidate_list read', N_('Passende Firmware'), N_('Sucht die passende Firmware für ein Gerät')],
    ['firmware_query read', N_('Firmware abfragen'), N_('Fragt die laufende Firmware eines Geräts ab')],
    ['flash_log_get read', N_('Aufspielprotokoll'), N_('Zeigt, was wann aufgespielt wurde')],
    ['firmware_flash write', N_('Aufspielen'), N_('Spielt Firmware über USB, KNX oder Netzwerk auf')],
    ['device_loader_start write', N_('Loader starten'), N_('Startet ein Gerät in den Loader')],
    ['device_loader_stop write', N_('Loader beenden'), N_('Beendet den Loader, die Firmware startet wieder')],
  ]],
  ['files', N_('Dateitransfer'), [
    ['file_list read', N_('Auflisten'), N_('Listet Ordner und Dateien auf einem Gerät auf')],
    ['file_get read', N_('Datei-Info'), N_('Zeigt Größe und Prüfsumme einer Datei')],
    ['file_download read', NP_('MCP', 'Herunterladen'), N_('Lädt eine Datei vom Gerät in die Ablage')],
    ['file_upload write', N_('Hochladen'), N_('Lädt eine neue Datei aus der Ablage auf das Gerät')],
    ['file_delete destructive', N_('Löschen'), N_('Löscht eine Datei auf einem Gerät')],
  ]],
  ['diag_console', N_('Konsole'), [
    ['console_read read', N_('Lesen'), N_('Liest die Konsolenausgabe eines Geräts')],
    ['console_write write', NP_('MCP', 'Schreiben'), N_('Schickt einen Konsolenbefehl an ein Gerät')],
  ], DIAG],
];
const required = Object.fromEntries([
  ...['manual_adopt', 'firmware_flash', 'device_loader_start', 'device_loader_stop', 'file_upload', 'file_delete'].map((n) => [n, 'write']),
  ...['manual_create', 'manual_update', 'manual_delete', 'catalog_imports_create', 'catalog_imports_delete', 'catalog_applications_adopt', 'catalog_imports_adopt', 'console_write'].map((n) => [n, 'never']),
]);

export const DEVICES_ACTIONS = defineMcpActions({
  prefix: 'devices_',
  topics: TOPICS,
  legacy: { levelsOf: normalizeDevicesLevels, required },
  renamed: [{ loader_start: 'device_loader_start', firmware_boot: 'device_loader_stop', file_read: 'file_download', file_write: 'file_upload', managed_adopt: 'manual_adopt' }, { firmware_candidates: 'firmware_candidate_list', file_info: 'file_get' }],
});
