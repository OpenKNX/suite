import { defineMcpActions, N_, normalizeLevels } from '../../bridge/editor-core.mjs';

const DIAG = ['diag', N_('Diagnose')];

const TOPICS = [
  ['plant', N_('Anlage'), [
    ['plant_get read off', N_('Überblick'), N_('Zeigt die virtuelle Anlage im Überblick')],
    ['product_list read off', N_('Produkte auflisten'), N_('Listet Produkte für neue Geräte und Koppler auf')],
    ['interface_list read off', N_('Schnittstellen auflisten'), N_('Listet KNXnet/IP-Schnittstellen und Tunnel auf')],
  ]],
  ['lines', N_('Linien und Koppler'), [
    ['line_list read off', N_('Auflisten'), N_('Listet Linien und Segmente mit Geräten auf')],
    ['coupler_create write off', N_('Koppler oder Router anlegen'), N_('Legt einen Koppler oder IP-Router an')],
    ['extern_port_update write off', N_('Externen Zugang einrichten'), N_('Richtet einen Port für fremde Programme ein')],
    ['line_delete destructive off', N_('Linie löschen'), N_('Löscht eine Linie der virtuellen Anlage')],
  ]],
  ['devices', N_('Geräte'), [
    ['device_list read off', N_('Auflisten'), N_('Listet die simulierten Geräte auf')],
    ['device_get read off', N_('Anzeigen'), N_('Zeigt alle Angaben zu einem Gerät')],
    ['device_tables_get read off', N_('Tabellen anzeigen'), N_('Zeigt die programmierten Tabellen eines Geräts')],
    ['device_params_get read off', N_('Parameter anzeigen'), N_('Zeigt Parameter, die vom Standard abweichen')],
    ['device_write_log_get read off', N_('Schreibzugriffe anzeigen'), N_('Zeigt, was in ein Gerät geschrieben wurde')],
    ['device_create write off', N_('Anlegen'), N_('Legt ein simuliertes Gerät an')],
    ['device_update write off', N_('Ändern'), N_('Ändert Adresse oder APDU-Länge eines Geräts')],
    ['device_move write off', N_('Verschieben'), N_('Verschiebt ein Gerät auf eine andere Linie')],
    ['device_delete destructive off', N_('Löschen'), N_('Löscht ein simuliertes Gerät samt Zustand')],
  ]],
  ['operate', N_('Geräte bedienen'), [
    ['prog_mode_update write off', N_('Programmiermodus schalten'), N_('Schaltet den Programmiermodus ein oder aus')],
    ['device_power_update write off', N_('Spannung schalten'), N_('Schaltet die Spannung eines Geräts ein oder aus')],
    ['device_restart write off', N_('Neu starten'), N_('Startet ein Gerät neu, Programmiertes bleibt')],
    ['faults_update write off', N_('Fehler simulieren'), N_('Simuliert Übertragungsfehler eines Geräts')],
    ['device_reset destructive off', N_('Auf Werkszustand setzen'), N_('Setzt ein Gerät auf den Werkszustand zurück')],
  ]],
  ['diag_telegrams', N_('Telegramme'), [
    ['telegram_list read off', N_('Auflisten'), N_('Listet die letzten Telegramme auf')],
    ['telegram_wait read off', N_('Auf Telegramm warten'), N_('Wartet auf das nächste passende Telegramm')],
    ['group_write write off', N_('Wert senden'), N_('Sendet einen Wert auf den virtuellen Bus')],
  ], DIAG],
  ['diag_logs', N_('Protokolle'), [
    ['knxip_log_get read off', N_('KNXnet/IP'), N_('Zeigt die mitgeschnittenen KNXnet/IP-Dienste')],
    ['log_get read off', N_('Anlage'), N_('Zeigt die Meldungen der virtuellen Anlage')],
  ], DIAG],
];
const EDIT = ['coupler_create', 'extern_port_update', 'device_create', 'device_update', 'device_move', 'faults_update'];
const DESTRUCTIVE = ['line_delete', 'device_delete'];
const BUS = ['prog_mode_update', 'device_power_update', 'device_restart', 'group_write'];
const required = Object.fromEntries([...EDIT.map((n) => [n, 'edit']), ...DESTRUCTIVE.map((n) => [n, 'edit destructive']), ...BUS.map((n) => [n, 'bus']), ['device_reset', 'bus destructive']]);

export const VIRTUAL_ACTIONS = defineMcpActions({
  prefix: 'virtual_',
  topics: TOPICS,
  legacy: { levelsOf: normalizeLevels, required },
  renamed: [{ prog_mode: 'prog_mode_update', device_power: 'device_power_update' }],
});
