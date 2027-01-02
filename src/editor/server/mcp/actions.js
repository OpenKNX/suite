import { defineMcpActions } from '../../../shared/core/mcp-actions.js';
import { MCP_GRANTABLE_LEVELS, normalizeLevels } from '../../../shared/core/mcp-levels.js';
import { N_, NP_ } from '../../../shared/core/i18n.js';

export const LEGACY_LEVELS = MCP_GRANTABLE_LEVELS;

const PROJECT = ['project', N_('Projekt')];
const STRUCTURE = ['structure', N_('Projektstruktur')];
const DEVICES = ['device', N_('Geräte')];
const CATALOG = ['catalog', N_('Katalog')];

const TOPICS = [
  ['projects', N_('Projekte'), [
    ['project_list read', N_('Auflisten'), N_('Listet alle Projekte mit Namen auf')],
    ['project_get read', N_('Anzeigen'), N_('Zeigt Stammdaten und Kennzahlen eines Projekts')],
    ['project_search read', N_('Durchsuchen'), N_('Sucht Geräte, Gruppenadressen, Linien, Verknüpfungen')],
    ['project_check read', N_('Prüfen'), N_('Findet Auffälligkeiten wie fehlende Sender oder DPT')],
    ['project_open write', N_('Öffnen'), N_('Öffnet ein Projekt, ein Passwort steht dann im Chat')],
    ['project_create write on', N_('Anlegen'), N_('Legt ein neues, leeres Projekt an')],
    ['project_update write lease', N_('Ändern'), N_('Ändert Stammdaten oder archiviert ein Projekt')],
    ['project_copy write on', N_('Kopieren'), N_('Erstellt eine Kopie eines Projekts')],
  ], PROJECT],
  ['backups', N_('Sicherungen'), [
    ['backup_list read', N_('Auflisten'), N_('Listet Sicherungspunkte und Sicherungen auf')],
    ['backup_create write on', N_('Erstellen'), N_('Erstellt eine Sicherung des Projekts')],
  ], PROJECT],
  ['history', N_('Verlauf'), [
    ['history_list read', N_('Auflisten'), N_('Listet die letzten Änderungen am Projekt auf')],
    ['history_undo write on lease', N_('Rückgängig'), N_('Nimmt eigene Änderungen des Assistenten zurück')],
    ['history_redo write on lease', N_('Wiederholen'), N_('Stellt zurückgenommene Änderungen wieder her')],
  ], PROJECT],
  ['attachments', N_('Projektdateien'), [
    ['attachment_list read', N_('Auflisten'), N_('Listet die Dateien auf, die am Projekt hängen')],
    ['attachment_download read', NP_('MCP', 'Herunterladen'), N_('Legt eine Projektdatei in die Ablage')],
    ['attachment_create write lease', N_('Hinzufügen'), N_('Hängt eine Datei aus der Ablage an das Projekt')],
    ['attachment_delete destructive lease', N_('Löschen'), N_('Löscht eine Datei aus dem Projekt')],
  ], PROJECT],
  ['todos', N_('Aufgaben'), [
    ['todo_list read', N_('Auflisten'), N_('Listet offene und erledigte Aufgaben auf')],
    ['todo_create write on lease', N_('Anlegen'), N_('Legt eine neue Aufgabe an')],
    ['todo_update write on lease', N_('Ändern'), N_('Ändert eine Aufgabe oder hakt sie ab')],
    ['todo_delete destructive on lease', N_('Löschen'), N_('Löscht eine Aufgabe')],
  ], PROJECT],
  ['topology', N_('Topologie'), [
    ['topology_list read', N_('Auflisten'), N_('Listet Bereiche und Linien mit ihren Geräten auf')],
    ['topology_free_list read', N_('Freie Adressen'), N_('Listet freie physikalische Adressen einer Linie auf')],
    ['topology_create write on lease', N_('Anlegen'), N_('Legt Bereich, Linie oder Segment an')],
    ['topology_update write on lease', N_('Ändern'), N_('Ändert Bereich, Linie oder Segment')],
    ['topology_delete destructive on lease', N_('Löschen'), N_('Löscht leere Bereiche, Linien oder Segmente')],
  ], STRUCTURE],
  ['buildings', N_('Gebäude'), [
    ['building_list read', N_('Auflisten'), N_('Listet Gebäudeteile und Räume mit ihren Geräten auf')],
    ['building_get read', N_('Anzeigen'), N_('Zeigt Raum mit Geräten, Verknüpfungen und Funktionen')],
    ['building_create write on lease', N_('Anlegen'), N_('Legt Gebäude, Etage, Raum oder Verteiler an')],
    ['building_update write on lease', N_('Ändern'), N_('Ändert oder verschiebt Räume und Gebäudeteile')],
    ['building_copy write on lease', N_('Kopieren'), N_('Kopiert einen Raum oder Gebäudeteil samt Geräten')],
    ['building_delete destructive on lease', N_('Löschen'), N_('Löscht einen Raum oder Gebäudeteil')],
  ], STRUCTURE],
  ['functions', N_('Funktionen'), [
    ['function_list read', N_('Auflisten'), N_('Listet Funktionen mit Raum und Gruppenadressen auf')],
    ['function_type_list read', N_('Funktionstypen'), N_('Listet Funktionstypen mit ihren Rollen auf')],
    ['function_create write on lease', N_('Anlegen'), N_('Legt eine Funktion in einem Raum an')],
    ['function_update write on lease', N_('Ändern'), N_('Ändert eine Funktion oder ihren Raum')],
    ['function_assign write on lease', N_('Zuordnen'), N_('Ordnet Gruppenadressen und Kanäle zu oder löst sie')],
    ['function_delete destructive on lease', N_('Löschen'), N_('Löscht eine Funktion, Gruppenadressen bleiben')],
  ], STRUCTURE],
  ['trades', N_('Gewerke'), [
    ['trade_list read', N_('Auflisten'), N_('Listet Gewerke mit ihren Geräten auf')],
    ['trade_create write on lease', N_('Anlegen'), N_('Legt ein Gewerk an')],
    ['trade_update write on lease', N_('Ändern'), N_('Ändert ein Gewerk und ordnet Geräte zu')],
    ['trade_delete destructive on lease', N_('Löschen'), N_('Löscht ein Gewerk')],
  ], STRUCTURE],
  ['devices', N_('Geräte'), [
    ['device_list read', N_('Auflisten'), N_('Listet Geräte mit Adresse, Produkt und Linie auf')],
    ['device_get read', N_('Anzeigen'), N_('Zeigt ein Gerät mit seinen Kommunikationsobjekten')],
    ['device_create write on lease', N_('Hinzufügen'), N_('Fügt ein Gerät aus dem Katalog hinzu')],
    ['device_update write on lease', N_('Ändern'), N_('Ändert Name, Beschreibung, Adresse oder Linie')],
    ['device_copy write on lease', N_('Kopieren'), N_('Kopiert ein Gerät mit seinen Einstellungen')],
    ['device_delete destructive on lease', N_('Löschen'), N_('Löscht ein Gerät aus dem Projekt')],
  ], DEVICES],
  ['application', N_('Applikation wechseln'), [
    ['application_list read', N_('Versionen auflisten'), N_('Listet die möglichen Versionen für ein Gerät auf')],
    ['application_outdated_list read', N_('Neuere Versionen'), N_('Listet Geräte mit neuerer Applikation auf')],
    ['application_check read', N_('Vorabprüfung'), N_('Prüft vorab, was bleibt und was wegfällt')],
    ['application_update write on lease', N_('Übernehmen'), N_('Führt den geprüften Wechsel durch')],
  ], DEVICES],
  ['device_params', N_('Parameter und Kommunikationsobjekte'), [
    ['application_params_get read', N_('Parameter beschreiben'), N_('Beschreibt alle Parameter einer Applikation')],
    ['application_help_get read', N_('Hilfe lesen'), N_('Liefert die Hilfetexte zu den Parametern')],
    ['device_params_get read', N_('Parameter anzeigen'), N_('Zeigt die Werte wie in der Parameteransicht')],
    ['device_params_search read', N_('Parameter suchen'), N_('Liest einen Parameter über viele Geräte')],
    ['device_com_explain read', N_('Sichtbarkeit erklären'), N_('Erklärt, welcher Parameter ein Objekt einblendet')],
    ['device_params_update write on lease', N_('Parameter ändern'), N_('Ändert einzelne Parameter, alle anderen bleiben')],
    ['device_params_button write on lease', N_('Parameter-Schaltfläche auslösen'), N_('Führt die Aktion einer Schaltfläche aus')],
    ['device_com_update write on lease', N_('Kommunikationsobjekt ändern'), N_('Ändert Beschreibung, DPT, Priorität oder Flags')],
  ], DEVICES],
  ['group_addresses', N_('Gruppenadressen'), [
    ['ga_list read', N_('Auflisten'), N_('Listet Gruppenadressen mit Name und DPT auf')],
    ['ga_get read', N_('Anzeigen'), N_('Zeigt eine Gruppenadresse mit ihren Verknüpfungen')],
    ['ga_export read', N_('Exportieren'), N_('Exportiert Gruppenadressen in die Ablage')],
    ['ga_create write on lease', N_('Anlegen'), N_('Legt Gruppenadressen und fehlende Gruppen an')],
    ['ga_update write on lease', N_('Ändern'), N_('Ändert Name, DPT, Adresse oder Sicherheit')],
    ['ga_move write on lease', N_('Verschieben'), N_('Verschiebt Adressen, Verknüpfungen bleiben')],
    ['ga_copy write on lease', N_('Kopieren'), N_('Kopiert Gruppenadressen ohne Verknüpfungen')],
    ['ga_import write on lease', N_('Importieren'), N_('Importiert XML oder CSV aus der Ablage')],
    ['link_update write on lease', N_('Verknüpfungen bearbeiten'), N_('Verknüpft, trennt oder verschiebt Verknüpfungen')],
    ['ga_delete destructive on lease', N_('Löschen'), N_('Löscht Gruppenadressen oder Gruppen')],
  ]],
  ['catalog_project', N_('Projektkatalog'), [
    ['catalog_list read', N_('Auflisten'), N_('Listet die Produkte im Projektkatalog auf')],
    ['catalog_get read', N_('Anzeigen'), N_('Zeigt ein Produkt aus dem Projektkatalog')],
  ], CATALOG],
  ['catalog_online', N_('Online-Katalog'), [
    ['online_catalog_search read', N_('Durchsuchen'), N_('Sucht Produkte bei KNX und OpenKNX im Internet')],
    ['online_catalog_download write on', NP_('MCP', 'Herunterladen'), N_('Lädt ein Produkt in den globalen Katalog')],
  ], CATALOG],
  ['catalog_global', N_('Globaler Katalog'), [
    ['global_catalog_list read', N_('Auflisten'), N_('Listet die Produkte im globalen Katalog auf')],
    ['global_catalog_get read', N_('Anzeigen'), N_('Zeigt ein Produkt aus dem globalen Katalog')],
    ['global_catalog_import write on', N_('Importieren'), N_('Importiert eine eigene knxprod aus der Ablage')],
    ['global_catalog_adopt write on lease', NP_('MCP', 'Übernehmen'), N_('Übernimmt ein Produkt in den Projektkatalog')],
  ], CATALOG],
  ['bus_access', N_('Buszugriff'), [
    ['line_scan read job', N_('Linie prüfen'), N_('Sucht auf einer Linie nach Geräten')],
    ['device_check read', N_('Gerät prüfen'), N_('Prüft Erreichbarkeit und Applikation eines Geräts')],
    ['device_info_read read job', N_('Geräteinfo lesen'), N_('Liest die Geräteinfo und vergleicht Verknüpfungen')],
    ['prog_mode_scan read', N_('Programmiermodus abfragen'), N_('Findet Geräte im Programmiermodus')],
    ['device_blink write on job bus', N_('Gerät blinken lassen'), N_('Lässt die Programmier-LED eines Geräts blinken')],
    ['device_params_button_online write job bus', N_('Online-Schaltfläche auslösen'), N_('Führt eine Online-Schaltfläche am echten Gerät aus')],
    ['device_restart write bus', N_('Gerät neu starten'), N_('Startet ein echtes Gerät neu, Programmiertes bleibt')],
    ['device_program write job answer bus', N_('Gerät programmieren'), N_('Programmiert ein echtes Gerät am Bus')],
    ['device_unload write job answer bus', N_('Gerät entladen'), N_('Entlädt ein echtes Gerät am Bus')],
    ['telegram_log_get read off', N_('Telegrammprotokoll'), N_('Zeigt die Telegramme, etwa vom Programmieren')],
  ]],
  ['tests', N_('Testtool'), [
    ['test_list read off', N_('Auflisten'), N_('Listet Tests mit letztem Ergebnis auf')],
    ['test_get read off', N_('Ergebnis anzeigen'), N_('Zeigt die Schritte eines Tests mit Ergebnis')],
    ['test_create write lease', N_('Anlegen'), N_('Legt einen Test oder Ordner an')],
    ['test_update write lease', N_('Ändern'), N_('Ändert einen Test oder Ordner')],
    ['test_run write job bus', N_('Ausführen'), N_('Führt Tests am Bus aus, Aktoren können schalten')],
  ]],
];

const EDIT = ['project_create', 'project_update', 'project_copy', 'backup_create', 'device_create', 'device_update', 'device_copy', 'device_com_update', 'device_params_update', 'device_params_button', 'application_check', 'application_update', 'ga_create', 'ga_update', 'ga_move', 'ga_copy', 'ga_import', 'link_update', 'topology_create', 'topology_update', 'building_create', 'building_update', 'building_copy', 'function_create', 'function_update', 'function_assign', 'trade_create', 'trade_update', 'todo_create', 'todo_update', 'online_catalog_search', 'online_catalog_download', 'global_catalog_import', 'global_catalog_adopt', 'test_create', 'test_update'];
const DESTRUCTIVE = ['device_delete', 'ga_delete', 'topology_delete', 'building_delete', 'function_delete', 'trade_delete', 'todo_delete'];
const BUS = ['device_blink', 'test_run'];
const PROGRAM = ['device_program', 'device_unload'];
const NEW = ['device_restart', 'device_params_button_online', 'history_undo', 'history_redo', 'attachment_create', 'attachment_delete'];
const required = Object.fromEntries([...EDIT.map((n) => [n, 'edit']), ...DESTRUCTIVE.map((n) => [n, 'edit destructive']), ...BUS.map((n) => [n, 'bus']), ...PROGRAM.map((n) => [n, 'program']), ...NEW.map((n) => [n, 'new'])]);

export const EDITOR_ACTIONS = defineMcpActions({
  prefix: 'editor_',
  topics: TOPICS,
  helpers: { edit_begin: ['lease', 'write'], edit_end: ['lease', 'write'], job_get: ['job', 'read'], job_cancel: ['job', 'read'], job_answer: ['answer', 'write'] },
  legacy: { levelsOf: normalizeLevels, required },
  renamed: [{ building_get: ['building_list', 'building_get'] }, { topology_get: 'topology_list', topology_free: 'topology_free_list', application_outdated: 'application_outdated_list' }, { device_params_get: ['device_params_get', 'application_params_get', 'application_help_get'] }, { device_params_update: ['device_params_update', 'device_params_button'] }],
});
