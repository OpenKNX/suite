import { N_ } from '../core/i18n.js';
import { CLOUD_ERROR_TEXT } from '../core/cloud-connect.js';
import { isNoMoreConnections, NO_MORE_CONNECTIONS_TEXT, uniqueErrorText, autoNoneText } from '../core/bus-status-text.js';
import { COUPLER_MASKS } from '../core/coupler-ready.js';
import { LOAD_STATE_TEXT, loadStateKey } from '../core/device-info.js';
import { t, pt, locale } from './i18n.js';
import { handleSecureError, isSecureAccessCode } from './secure-access-prompt.js';
import { PROGRAM_JOBS, DOWNLOAD_PLUGIN_TEXT } from './program-menu.js';
import { APDU_STD } from '../core/apdu.js';
import { kindText } from './program-kind-text.js';

const connectionOf = (s) => (s?.kind ? { kind: s.kind, ia: s.ia ?? null, ...(s.name && { name: s.name }), ...(s.chosen && { chosen: s.chosen }) } : null);

const PROG_FULL_TEXT = N_('Programmieren (Vollständig)');
const JOB_TEXT = {
  'prog-ia-full': N_('PA & Applikation'), 'prog-partial': N_('Programmieren (Partiell)'), 'prog-ia': N_('Physikalische Adresse'), 'prog-overwrite': N_('PA überschreiben'),
  'prog-app': N_('Programmieren (Appl.)'), 'unload-app': N_('Applikation entladen'), 'unload-all': N_('PA & Applikation entladen'), factory: N_('Werksreset'), restart: N_('Neustart'),
};
const ACTION_TYPE = {
  'prog-ia-full': 'iaFull', 'prog-partial': 'partial', 'prog-ia': 'ia', 'prog-overwrite': 'ia', 'prog-app': 'full', 'unload-app': 'unload', 'unload-all': 'unload', factory: 'factory', restart: 'restart',
};
const KIND_TYPE = { ia: 'ia', full: 'full', partial: 'partial', unloadApp: 'unload', unloadIa: 'unload', unloadAll: 'unload', factoryReset: 'factory', restart: 'restart' };
const PHASE_TEXT = {
  probing: N_('Adresse prüfen'), waitProgMode: N_('Programmiertaste am Gerät drücken'), serialRead: N_('Seriennummer lesen'), writing: N_('Adresse schreiben'),
  verifying: N_('Adresse prüfen'), restarting: N_('Neustart'), checkProgMode: N_('Programmiermodus prüfen'), progModeOn: N_('Programmiermodus einschalten'), progModeOff: N_('Programmiermodus ausschalten'),
  waitCoupler: N_('Wartet, bis der Koppler wieder erreichbar ist'),
  pressButton: N_('Programmiertaste am Gerät drücken'),
  rfMultiType: N_('RF-Typ umschalten'),
  rfBidirTimeout: N_('Empfangsbereitschaft verlängern'),
  foreignProgMode: N_('Ein anderes Gerät ist im Programmiermodus – das gesuchte Gerät noch nicht. Bitte die Programmiertaste am richtigen Gerät drücken.'),
  multipleProgMode: N_('{n} Geräte sind im Programmiermodus – bitte bei allen außer einem die Taste erneut drücken.'),
};
const PHASE_FRACTION = { probing: 0, checkProgMode: 0, progModeOn: 0, waitProgMode: 0, pressButton: 0, multipleProgMode: 0, foreignProgMode: 0, serialRead: 0.2, progModeOff: 0.3, writing: 0.5, verifying: 0.75, rfMultiType: 0.8, rfBidirTimeout: 0.8, restarting: 0.9, done: 1 };
const stepWeight = (steps) => 1 / steps.length;
const RUNNING_TEXT = { full: N_('Herunterladen'), partial: N_('Herunterladen'), unloadApp: N_('Entladen'), unloadIa: N_('Entladen'), unloadAll: N_('Entladen'), factoryReset: N_('Zurücksetzen'), restart: N_('Gerät wird neu gestartet') };
const BYTES_TEXT = N_('{text} – {done} / {total} Byte');

const ERROR_TEXT = {
  noAddress: N_('Das Gerät hat keine physikalische Adresse.'),
  invalidDevices: N_('Die Geräteauswahl ist ungültig.'),
  serialMissing: N_('Das Gerät hat keine Seriennummer.'),
  serialUnusable: N_('Die Seriennummer ist nicht verwendbar (nur Nullen oder nur F).'),
  serialDuplicate: N_('Die Seriennummer kommt im Projekt mehrfach vor.'),
  serialNoReply: N_('Kein Gerät mit dieser Seriennummer antwortet.'),
  serialAmbiguous: N_('Mehrere Geräte antworten auf diese Seriennummer.'),
  oldIaInvalid: N_('Die alte physikalische Adresse ist ungültig.'),
  oldIaNoReply: N_('An der alten physikalischen Adresse antwortet kein Gerät.'),
  invalidIa: N_('Die physikalische Adresse ist ungültig.'),
  iaIsOwn: N_('Die physikalische Adresse ist die des Editors.'),
  iaOccupied: N_('Die physikalische Adresse {ia} wird bereits von einem anderen Gerät verwendet.'),
  multipleProgMode: N_('Mehr als ein Gerät ist im Programmiermodus.'),
  progModeUnsupported: N_('Dieses Gerät unterstützt das Schalten des Programmiermodus nicht.'),
  progModeNoReply: N_('Das Gerät antwortet nicht auf den Programmiermodus.'),
  progModeNotSet: N_('Das Gerät hat den Programmiermodus nicht übernommen.'),
  noProgMode: N_('Kein Gerät im Programmiermodus gefunden.'),
  foreignProgMode: N_('Es wurde nur ein anderes Gerät im Programmiermodus gefunden, nicht das gesuchte (Seriennummer {serial}).'),
  masterResetUnsupported: N_('Dieses Gerät unterstützt den Werkszustand (Master Reset) nicht.'),
  masterResetNoReply: N_('Das Gerät kann keinen Werkszustand – es wurde nur neu gestartet.'),
  unsupportedEraseCode: N_('Das Gerät unterstützt diesen Werkszustand (Erase Code) nicht – es wurde nichts verändert.'),
  accessDenied: N_('Das Gerät verweigert den Werkszustand (keine ausreichenden Rechte) – es wurde nichts verändert.'),
  maskUnknown: N_('Die Maske des Geräts ist unbekannt.'),
  rfNoDomain: N_('Das Gerät hat eine RF-Maske, liegt im Projekt aber nicht in einer RF-Linie oder einem RF-Segment.'),
  rfNoDomainAddress: N_('Für die RF-Linie bzw. das RF-Segment des Geräts fehlt die Domänenadresse – bitte in der Topologie eintragen oder neu erzeugen.'),
  rfMultiInArea: N_('Das Gerät ist ein RF-Multi-Gerät in der RF-Domäne eines Bereichs (Hauptlinie mit RF-Linien) – das ist nicht erlaubt. Bitte die RF-Domäne auf eine Linie oder ein Segment verkleinern.'),
  rfDoaTooSmall: N_('Domänenadresse zu klein (Mindestwert 0001:00000000) – bitte in der Topologie eine neue Domänenadresse erzeugen.'),
  rfNoCoupler: N_('Der Weg zum RF-Gerät führt über einen Medienkoppler, der im Projekt fehlt oder kein RF-Koppler ist – bitte den RF-Koppler anlegen oder das Werkzeug an die RF-Domäne anschließen.'),
  rfConnectionMismatch: N_('Der Weg zum RF-Gerät {address} wurde für die Verbindung {planned} geplant, der Auftrag läuft aber über {used} – es wurde nichts gesendet. Bitte das Gerät allein oder mit der passenden Verbindung programmieren.'),
  maskUnsupported: N_('Diese Maske wird noch nicht unterstützt.'),
  unsupportedMask: N_('Diese Maske wird noch nicht unterstützt.'),
  maskMismatch: N_('Die Maske des Geräts passt nicht zum Projekt.'),
  manufacturerMismatch: N_('Der Hersteller des Geräts passt nicht zum Projekt.'),
  incompatibleTargetDevice: N_('Die Kennung der Applikation im Gerät nennt einen Hersteller ({found}), der nicht zur Applikation ({expected}) passt – das Gerät wurde nicht verändert.'),
  targetInUse: N_('Mit diesem Gerät besteht über dieselbe Schnittstelle schon eine Verbindung eines anderen Auftrags.'),
  addressConflict: N_('Unter dieser physikalischen Adresse antworten mehrere Geräte – es wurde nichts geschrieben. Bitte die Topologie und die Adressen prüfen.'),
  differentProgramLoaded: N_('Im Gerät ist eine andere Applikation geladen als im Projekt – die Applikation passt nicht zum Gerät. Es wurde nichts geändert.'),
  ap2Unavailable: N_('Das zweite Applikationsprogramm (PEI-Programm) dieses Geräts fehlt im Projektkatalog oder lässt sich nicht lesen – bitte die Produktdaten mit dem PEI-Programm in den Projektkatalog aufnehmen. Es wurde nichts an das Gerät gesendet.'),
  ap2FullOnly: N_('Mit zweitem Applikationsprogramm (PEI) kann das Gerät nur vollständig programmiert werden.'),
  ap2Unsupported: N_('Das zweite Applikationsprogramm (PEI-Programm) dieses Geräts wird beim Programmieren noch nicht unterstützt – es wurde nichts an das Gerät gesendet.'),
  ap2Incompatible: N_('Das zweite Applikationsprogramm (PEI-Programm) dieses Geräts passt nicht zur Applikation (Ladeprozedur oder Maske) – es wurde nichts an das Gerät gesendet.'),
  ap2ProgramMismatch: N_('Im Gerät steht für das PEI-Programm (zweites Applikationsprogramm) eine andere Kennung als im Projekt – bitte das Gerät einmal vollständig programmieren. Es wurde nichts geändert.'),
  lsmUnknown: N_('Die Ladeprozedur der Applikation verlangt den Ladezustandsautomaten {lsm}, den die Maske {mask} nicht hat – es wurde nichts an das Gerät gesendet.'),
  moduleMerge: N_('Die Ladeprozedur der Applikation enthält Ladeschritte eines Moduls (MergeId {mergeId}), die sich nicht auflösen lassen – es wurde nichts an das Gerät gesendet.'),
  identityMismatch: N_('Die Kennung der Applikation im Plan stimmt nicht ({expected} erwartet, {actual} im Plan) – es wurde nichts an das Gerät gesendet.'),
  hardwareTypeMismatch: N_('Der Hardwaretyp des Geräts passt nicht zum Projekt.'),
  assocFormatUnknown: N_('Das Gerät meldet das Format seiner Assoziationstabelle nicht.'),
  assocFormatUnsupported: N_('Das Gerät meldet ein unbekanntes Format seiner Assoziationstabelle.'),
  assocFormatRange: N_('Die Assoziationstabelle passt nicht in das vom Gerät verlangte Format.'),
  secureUnsupported: N_('Das Gerät arbeitet im sicheren Modus (KNX Secure), im Projekt ist die sichere Inbetriebnahme aber nicht aktiviert – bitte im Eigenschaften-Panel des Geräts aktivieren (mit dem Gerätezertifikat) oder das Gerät zurücksetzen.'),
  secureNoSync: N_('Das Gerät antwortet nicht auf den gesicherten Zugriff – weder der Tool Key des Projekts noch der FDSK des Gerätezertifikats passen. Bitte das Gerätezertifikat prüfen oder das Gerät in den Werkszustand zurücksetzen.'),
  secureDeactivate: N_('Die Gerätesicherheit konnte nicht ausgeschaltet werden (Schritt „{step}“, Rückgabecode {returnCode}). Das Gerät bleibt gesichert; bitte erneut versuchen oder das Gerät zurücksetzen.'),
  secureInit: N_('Die sichere Inbetriebnahme des Geräts ist fehlgeschlagen (Schritt „{step}“, Rückgabecode {returnCode}).'),
  secureRestartLinkLost: N_('Das Gerät hat beim Neustart der sicheren Inbetriebnahme die Verbindung mitgenommen und ist nicht wieder erreichbar. Bitte den Vorgang wiederholen.'),
  proxyWhiteList: N_('Die zeitweise Freigabe des Geräts über den Security Proxy {address} ist fehlgeschlagen (Schritt „{step}“, Rückgabecode {returnCode}).'),
  secureTables: N_('Die Schlüssel der gesicherten Gruppenadressen sind unvollständig ({reason}) – es wurde nichts an das Gerät gesendet.'),
  secureNoCertificate: N_('Für die sichere Inbetriebnahme fehlt das Gerätezertifikat (FDSK) – bitte im Eigenschaften-Panel des Geräts hinzufügen.'),
  secureApduTooSmall: N_('Der Weg zum Gerät erlaubt nur {apdu} Oktette je Telegramm; für KNX Secure sind mindestens {minimum} nötig.'),
  noApplication: N_('Das Gerät hat kein Applikationsprogramm.'),
  downloadPlugin: DOWNLOAD_PLUGIN_TEXT,
  applicationNotLoadable: N_('Die Applikation dieses Produkts lässt sich laut Produktdaten nicht in das Gerät laden – es wurde nichts an das Gerät gesendet.'),
  noMaster: N_('Die Maskenbeschreibung (knx_master.xml) fehlt.'),
  inconsistentProduct: N_('Die Produktdaten sind unstimmig (Einsprung des Masterprogramms fehlt).'),
  notLoadable: N_('Dieses Gerät kann nicht über den Bus geladen werden. In der Produktdokumentation erfahren Sie, wie Sie das Gerät konfigurieren.'),
  noProcedure: N_('Die Applikation enthält keine passende Ladeprozedur.'),
  tables: N_('Die Tabellen des Geräts lassen sich nicht berechnen.'),
  segmentCouplerNoSegment: N_('Der Segmentkoppler liegt in keinem Segment – im Projekt einem Segment zuordnen.'),
  verify: N_('Das Gerät hat den geschriebenen Wert nicht bestätigt.'),
  rfCouplerNoReply: N_('Der Medienkoppler {ia} antwortet nicht – das RF-Gerät lässt sich nicht erreichen. Bitte Adresse und Verbindung des Kopplers prüfen. Hat der Medienkoppler noch keine physikalische Adresse, ihn zuerst programmieren.'),
  rfCouplerDoaMismatch: N_('Der Medienkoppler {ia} hat die Domänenadresse {have}, das Projekt {want} – Medienkoppler zuerst laden.'),
  rfCouplerNoRouter: N_('Der Medienkoppler {ia} hat kein Router-Objekt für die RF-Seite.'),
  rfCouplerRefused: N_('Der Medienkoppler {ia} lehnt das Öffnen bzw. Schließen für System-Broadcast ab (Rückgabecode {returnCode}).'),
  rfMultiSwitchFailed: N_('Das RF-Multi-Gerät {ia} ließ sich nicht auf RF Multi umschalten (Schritt {step}).'),
  rfSlowTimeoutFailed: N_('Das RF-Gerät {ia} bestätigte die verlängerte Empfangsbereitschaft nicht.'),
  doaVerifyFailed: N_('Das RF-Gerät hat die Domänenadresse nicht übernommen – beim Prüflesen kam eine andere Adresse zurück.'),
  verifyFailed: N_('Das Gerät hat den geschriebenen Wert nicht bestätigt.'),
  verifyMismatch: N_('Das Zurücklesen stimmt nicht mit dem Geschriebenen überein.'),
  lsmError: N_('Das Gerät meldet einen Ladefehler.'),
  lsmTimeout: N_('Das Gerät hat das Laden nicht rechtzeitig abgeschlossen.'),
  lsmUnexpected: N_('Das Gerät meldet einen unerwarteten Ladezustand.'),
  clearFilterTable: N_('Das Gerät hat die Filtertabelle nicht gelöscht.'),
  functionFailed: N_('Das Gerät hat die Funktion der Eigenschaft nicht ausgeführt.'),
  filterClear: N_('Das Gerät hat die Filtertabelle im Testmodus nicht gelöscht.'),
  rfDisconnectedExt: N_('Das Gerät hat das Umschalten des RF-Typs mit erweiterten Diensten (PropertyExt) nicht bestätigt.'),
  basePointerChanged: N_('Der Basiszeiger des Geräts hat sich verändert – der Vorgang wurde abgebrochen.'),
  crcMismatch: N_('Die Prüfsumme des Geräts passt nicht zu den geschriebenen Parametern – der Stand wurde nicht übernommen.'),
  noReply: N_('Das Gerät antwortet nicht.'),
  refused: N_('Das Gerät hat die Anfrage abgelehnt.'),
  closed: N_('Die Verbindung wurde getrennt.'),
  connectionClosed: N_('Die Verbindung zum Gerät wurde beendet, bevor die Programmierung abgeschlossen war.'),
  busError: N_('Beim Zugriff auf den Bus ist ein Fehler aufgetreten.'),
  compareMismatch: N_('Eine Prüfung im Ladeablauf ist fehlgeschlagen: Der Wert im Gerät weicht vom erwarteten ab.'),
  authorizeDenied: N_('Das Gerät gewährt keine ausreichende Zugriffsstufe zum Programmieren (Stufe {level}).'),
  resourceNotFound: N_('Das Gerät kennt ein Objekt oder eine Eigenschaft nicht, die der Ladeablauf braucht.'),
  blockTooLong: N_('Ein Datenblock ist länger als die ausgehandelte APDU-Länge erlaubt – dieser Block wurde nicht gesendet.'),
  apduUnknown: N_('Das Gerät hat seine maximale Telegrammlänge (APDU, PID 56) nicht gemeldet. Ohne diese Angabe gilt der Standardrahmen von {apdu} Oktetten; der Ablauf braucht {need} Oktette – dieser Block wurde nicht gesendet.'),
  masterReset: N_('Das Gerät hat den Master Reset mit einem Fehler beantwortet (Code {errorCode}).'),
  unsupported: N_('Das Gerät unterstützt einen dafür nötigen Dienst oder eine Eigenschaft nicht.'),
  baseAddressMissing: N_('Das Gerät meldet für das Objekt keine Basisadresse.'),
  addressRange: N_('Die Ladeprozedur greift auf den Speicherbereich ab {address} ({size} Byte) zu, der im Gerät nicht erlaubt oder nicht vorhanden ist – dieser Zugriff wurde nicht gesendet.'),
  missingImage: N_('Für einen Schritt der Ladeprozedur ({op}) fehlt der Speicherinhalt der Applikation – die Programmierung wurde abgelehnt.'),
  missingValue: N_('Für einen Schritt der Ladeprozedur ({op}) fehlt ein Wert ({name}) – die Programmierung wurde abgelehnt.'),
  unknownStep: N_('Die Ladeprozedur der Applikation enthält einen unbekannten Schritt ({op}) – es wurde nichts an das Gerät gesendet.'),
  unsupportedStep: N_('Die Ladeprozedur der Applikation enthält einen Schritt ({op}), der noch nicht unterstützt wird.'),
  badStep: N_('Die Ladeprozedur der Applikation enthält einen Schritt ({op}) mit unbrauchbaren Angaben – die Programmierung wurde abgelehnt.'),
  timeout: N_('Die Schnittstelle hat nicht rechtzeitig geantwortet.'),
  status: N_('Die Schnittstelle hat mit Fehler {detail} geantwortet.'),
  busy: N_('Es läuft bereits ein anderer Programmiervorgang.'),
  busmonitorActive: N_('Die Schnittstelle ist im Busmonitor-Modus.'),
  none: N_('Keine Verbindung gewählt oder gefunden – siehe die Verbindungsauswahl.'),
  connect: N_('Verbindung fehlgeschlagen: {detail}'),
  notFound: N_('Der Auftrag ist dem Server nicht mehr bekannt.'),
  secureNoAccess: N_('Die Schnittstelle ist gesichert (KNX IP Secure) – für sie sind keine Zugangsdaten hinterlegt.'),
  secureNeedsTcp: N_('Der Tunnel ist gesichert (KNX IP Secure) und geht nur über TCP – Protokoll auf TCP oder Automatisch stellen.'),
  secureLogin: N_('Anmeldung an der gesicherten Schnittstelle fehlgeschlagen – Benutzer oder Passwort stimmen nicht.'),
  secureServer: N_('Die Schnittstelle weist sich nicht mit dem hinterlegten Authentifizierungscode aus – der Code oder das Gerät stimmt nicht.'),
  secureSession: N_('Die gesicherte Sitzung mit der Schnittstelle konnte nicht aufgebaut werden ({detail}).'),
  routingKeyMissing: N_('Das Routing ist gesichert (KNX IP Secure), es fehlt der Backbone Key.'),
  ...CLOUD_ERROR_TEXT,
};
const LSM_EVENT_TEXT = { 1: N_('Laden starten'), 2: N_('Laden abschließen'), 3: N_('Zusätzliche Ladesteuerung'), 4: N_('Entladen') };
const LSM_CODES = new Set(['lsmUnexpected', 'lsmError', 'lsmTimeout']);
const GENERIC = N_('Die Programmierung ist nicht möglich ({code}).');
const IP_CONFIG_FAILED = N_('Die physikalische Adresse ist gesetzt, die IP-Konfiguration wurde nicht geschrieben (Gerät nicht neu gestartet).');
const NOTE_IP_CONFIG_SKIPPED = N_('Die IP-Konfiguration wurde nicht geschrieben – das Gerät kann die Schritte nicht ausführen.');

function appIdText(id) {
  const h = String(id ?? '').toUpperCase();
  if (h.length === 10) return `${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8)}`;
  return h.length === 8 ? `${h.slice(0, 2)}-${h.slice(2, 6)}-${h.slice(6)}` : h;
}
function deviceText(found) {
  if (!found) return '';
  if (found.id) {
    const h = String(found.id).toUpperCase();
    return t('Applikation {id}', { id: h.length === 10 ? appIdText(h) : h });
  }
  const key = loadStateKey(found.state);
  if (key === 'unloaded') return pt('Rückfrage', 'Entladen');
  return key ? t(LOAD_STATE_TEXT[key]) : '';
}
const projectText = (p) => (p?.name ? `${p.name}${p.version ? `/${p.version}` : ''}` : '');

const addressText = (ia) => (Number.isInteger(ia) ? `${ia >> 12}.${(ia >> 8) & 15}.${ia & 255}` : String(ia ?? ''));

const lsmStateText = (n) => { const key = loadStateKey(n); return key ? t(LOAD_STATE_TEXT[key]) : String(n); };
function lsmDetail(code, raw) {
  if (!LSM_CODES.has(code) || !Number.isInteger(raw?.lsm) || !Number.isInteger(raw?.state)) return '';
  const e = LSM_EVENT_TEXT[raw.event];
  const params = { lsm: raw.lsm, event: e ? t(e) : String(raw.event ?? ''), state: lsmStateText(raw.state), wanted: (raw.wanted ?? []).map(lsmStateText).join(' / ') };
  return params.wanted ? t('LSM {lsm}, Ereignis „{event}“, gelesener Zustand „{state}“, erwartet „{wanted}“.', params) : t('LSM {lsm}, Ereignis „{event}“, gelesener Zustand „{state}“.', params);
}

export function appMessageOf(err) {
  const m = typeof err?.params?.message === 'string' ? err.params.message.trim() : '';
  return !m || err.code === 'busError' ? '' : m;
}

export function errorText(err) {
  const code = String(err?.code ?? '');
  const raw = err?.params ?? {};
  const params = { ...raw, coupler: addressText(raw.coupler), have: raw.have ?? '', want: raw.want ?? '', ia: addressText(raw.ia), progModeIa: addressText(raw.progModeIa), n: Number.isFinite(raw.timeoutMs) ? Math.round(raw.timeoutMs / 60000) : '', oldIa: addressText(raw.oldIa), detail: err?.detail ?? raw.detail ?? '', code, op: raw.op ?? '', name: raw.name ?? '', size: raw.size ?? '', ...(code === 'addressRange' && Number.isInteger(raw.address) ? { address: `0x${raw.address.toString(16).toUpperCase().padStart(4, '0')}` } : {}),
     ...(Number.isInteger(raw.ga) ? { ga: `${raw.ga >> 11}/${(raw.ga >> 8) & 7}/${raw.ga & 255}` } : {}),
    ...(code === 'differentProgramLoaded' || code === 'ap2ProgramMismatch' ? { found: appIdText(raw.found), expected: appIdText(raw.expected) } : {}) };
  const msg = isNoMoreConnections(code, params.detail) ? NO_MORE_CONNECTIONS_TEXT
    : code === 'maskMismatch' && raw.written === true ? N_('Das Gerät im Programmiermodus ist nicht kompatibel mit dem projektierten Applikationsprogramm (gelesen: {found}, erwartet: {expected}). Das Gerät hat jetzt die {ia}.')
    : code === 'maskMismatch' && Number.isInteger(raw.progModeIa) ? N_('Das Gerät im Programmiermodus ist nicht kompatibel mit dem projektierten Applikationsprogramm (gelesen: {found}, erwartet: {expected}). Es wurde nichts geschrieben.')
    : code === 'noProgMode' && Number.isFinite(raw.timeoutMs) && raw.timeoutMs >= 60000 ? (Math.round(raw.timeoutMs / 60000) === 1 ? N_('Kein Gerät im Programmiermodus nach einer Minute.') : N_('Kein Gerät im Programmiermodus nach {n} Minuten.'))
    : code === 'secureUnsupported' && (raw.reason === 'project' || raw.reason === 'notYet')
    ? N_('Für das Gerät ist die sichere Inbetriebnahme aktiviert (KNX Secure), aber der gesicherte Zugriff ist hier nicht möglich.')
    : code === 'tables' && raw.reason === 'duplicateFastAckSlot' ? N_('Der Fast-Ack-Slot {slot} ist in der RF-Domäne für die Gruppenadresse {ga} doppelt vergeben – es wurde nichts an das Gerät gesendet.')
    : code === 'tables' && raw.reason === 'proxyTableOverflow' ? N_('Die Proxy-Tabelle des Kopplers fasst höchstens {max} Gruppenadressen, das Projekt braucht {count} – es wurde nichts an das Gerät gesendet.')
      : code === 'secureTables' && raw.reason === 'tableTooBig' && raw.table === 'groupKeys' ? N_('Die Gruppenschlüssel-Tabelle der Applikation fasst höchstens {max} Einträge, das Projekt braucht {count} – es wurde nichts an das Gerät gesendet.')
        : code === 'secureTables' && raw.reason === 'tableTooBig' ? N_('Die Tabelle der Security-Individualadressen der Applikation fasst höchstens {max} Einträge, das Projekt braucht {count} – es wurde nichts an das Gerät gesendet.')
        : code === 'secureTables' && raw.reason === 'keyMissing' && raw.ga !== undefined ? N_('Für die Gruppenadresse {ga} fehlt der Gruppenschlüssel – es wurde nichts an das Gerät gesendet.')
        : code === 'noProcedure' && raw.reason === 'noLoadProcedures' && raw.detail === 'mergeOnly' ? N_('Die Ladeprozedur der Applikation (ProductProcedure) enthält nur Einschübe mit MergeId, aber keinen eigenen Ablauf – es wurde nichts an das Gerät gesendet.')
        : code === 'moduleMerge' && raw.reason === 'cycle' ? N_('Die Ladeschritte der Module verweisen im Kreis aufeinander (MergeId {mergeId}) – es wurde nichts an das Gerät gesendet.')
        : code === 'moduleMerge' && raw.reason === 'argMissing' ? N_('Für die Ladeschritte des Moduls {module} fehlt der Zahlenwert des Arguments {arg} – es wurde nichts an das Gerät gesendet.')
        : code === 'busError' && raw.message ? N_('Beim Zugriff auf den Bus ist ein Fehler aufgetreten: {message}')
        : code === 'differentProgramLoaded' && raw.found && raw.expected ? N_('Im Gerät ist eine andere Applikation geladen als im Projekt (Gerät {found}, Projekt {expected}) – die Applikation passt nicht zum Gerät. Es wurde nichts geändert.')
        : code === 'ap2ProgramMismatch' && raw.found && raw.expected ? N_('Im Gerät steht für das PEI-Programm (zweites Applikationsprogramm) eine andere Kennung als im Projekt (Gerät {found}, Projekt {expected}) – bitte das Gerät einmal vollständig programmieren. Es wurde nichts geändert.')
      : code === 'rfCouplerRefused' && (raw.pid === 79 || raw.pid === 114) ? (raw.returnCode === null ? N_('Der Medienkoppler {ia} hat das Umschalten des RF-Multi-Modus (PID {pid}) nicht beantwortet.') : N_('Der Medienkoppler {ia} lehnt das Umschalten des RF-Multi-Modus ab (PID {pid}, Rückgabecode {returnCode}).'))
      : code === 'rfCouplerRefused' && raw.returnCode === null ? N_('Der Medienkoppler {ia} hat das Öffnen bzw. Schließen für System-Broadcast nicht beantwortet.')
        : code === 'verifyFailed' && raw.coupler !== undefined && raw.coupler !== null ? N_('Das Gerät hat den geschriebenen Wert nicht bestätigt. Bei einem RF-Gerät hinter dem Medienkoppler {coupler} bitte den Koppler prüfen (Domänenadresse, physikalische Adresse, Funkverbindung).')
          : code === 'timeout' && err?.detail === 'ack' ? N_('Die Schnittstelle hat ein Telegramm nicht bestätigt – die Verbindung wurde beendet.')
            : code === 'unsupportedStep' && raw.reason === 'family' ? ERROR_TEXT.unsupported : ERROR_TEXT[code];
  const unique = uniqueErrorText({ code, detail: params.detail, params: raw }, t);
  const autoNone = autoNoneText({ code, params: raw }, t);
  let text = unique ?? autoNone ?? (msg ? t(msg, params) : t(GENERIC, params));
  const lsm = lsmDetail(code, raw);
  if (lsm) text += ` ${lsm}`;
  const appMessage = typeof raw.message === 'string' ? raw.message.trim() : '';
  if (appMessage && !text.includes(appMessage)) text += ` ${t('Meldung der Applikation: {message}', { message: appMessage })}`;
  if (err?.unloaded) text += ` ${err.deviceUnloaded === false ? t('Applikation nicht geladen – Gerät erneut programmieren.') : t('Das Gerät wurde dabei entladen.')}`;
  if (err?.ipConfig) text += ` ${t(IP_CONFIG_FAILED)}`;
  return text;
}
const FULL_USED = new Set(['all', 'full']);
const titleOf = (r, item) => {
  const full = r.action === 'prog-partial' && FULL_USED.has(item?.fallback?.used);
  return full ? { kindText: t(PROG_FULL_TEXT), type: 'full' } : { kindText: r.title, type: r.type };
};

const ipReadHint = (state) => (state === 'failed' ? t('Die zugewiesene IP-Adresse konnte nicht aus dem Gerät gelesen werden.') : '');

const NOTE_NO_ASSOCIATION = N_('Die Applikation legt keine Assoziationstabelle an – {n} Verknüpfungen wurden nicht ins Gerät geschrieben (wie in der ETS6).');
const NOTE_NO_ASSOCIATION_ONE = N_('Die Applikation legt keine Assoziationstabelle an – 1 Verknüpfung wurde nicht ins Gerät geschrieben (wie in der ETS6).');
export const notesHint = (result) => (result?.notes ?? []).filter((x) => (x?.code === 'associationNotPlaced' && x.links > 0) || (x?.code === 'ipConfigSkipped' && x.reason === 'unsupported'))
  .map((x) => (x.code === 'ipConfigSkipped' ? t(NOTE_IP_CONFIG_SKIPPED) : t(x.links === 1 ? NOTE_NO_ASSOCIATION_ONE : NOTE_NO_ASSOCIATION, { n: x.links }))).join(' ');

const rfCloseHint = (result) => {
  const f = result?.rf?.couplerCloseFailed;
  return f ? t('Das Gerät ist programmiert, aber der Medienkoppler ließ sich danach nicht schließen ({reason}). Er schließt sich von selbst nach spätestens 10 Minuten.', { reason: errorText(f).replace(/[.\s]+$/, '') }) : '';
};

const APDU_IGNORED_ONE = N_('Koppler {couplers} antwortet nicht – nicht berücksichtigt.');
const APDU_IGNORED_MANY = N_('Koppler {couplers} antworten nicht – nicht berücksichtigt.');
const apduIgnoredHint = (apdu) => {
  const list = (apdu?.ignored ?? []).map((c) => c.address).filter(Boolean);
  return list.length ? t(list.length === 1 ? APDU_IGNORED_ONE : APDU_IGNORED_MANY, { couplers: list.join(', ') }) : '';
};

const NEGOTIATING = new Set(['full', 'partial', 'unloadApp', 'unloadAll']);
export function apduText(kind, a) {
  if (!NEGOTIATING.has(kind)) return t('{n} (Standardrahmen)', { n: APDU_STD });
  if (!Number.isInteger(a?.used)) return '';
  if (a.adapted && Number.isInteger(a.from)) return t('{n} (zurückgefallen von {from})', { n: a.used, from: a.from });
  const parts = [];
  if (Number.isInteger(a.device)) parts.push(t('Gerät {n}', { n: a.device }));
  if (Number.isInteger(a.way)) parts.push(t('Weg {n}', { n: a.way }));
  return parts.length ? `${a.used} (${parts.join(' · ')})` : String(a.used);
}
export { kindText };

const labelOf = (d) => d.label || [d.address, d.name].filter(Boolean).join(' ');
const stepsOf = (action) => PROGRAM_JOBS[action].map((s) => ({ ...s }));
const baseKey = (key) => String(key).split(':')[0];
const RANK = { error: 0, ask: 1, running: 2, queued: 3 };

export const isCouplerDevice = (d) => d?.coupler === true || d?.segmentCoupler === true || COUPLER_MASKS.has(d?.mask) || /^\d+\.\d+\.0$/.test(String(d?.address ?? ''));

export function createProgramOps(ctx, { onFinished, pollMs = 600 } = {}) {
  let alive = true;
  const queue = [];
  let run = null;
  const scripted = [];
  const failed = [];
  const history = [];
  const subs = new Set();
  let timer = null;
  let seq = 0;
  const api = () => ctx.config?.api?.diagnostics?.device?.program ?? null;
  const sweepFailed = () => {
    for (let i = failed.length - 1; i >= 0; i--) {
      const f = failed[i];
      const open = (run && run.project === f.project) || queue.some((q) => q.project === f.project) || scripted.some((x) => x.project === f.project);
      if (!open) { history.unshift(f.entry); failed.splice(i, 1); }
    }
  };
  const emit = () => { sweepFailed(); for (const fn of [...subs]) { try { fn(); } catch { } } };
  const stamp = () => Date.now();
  function setView(r, view) {
    r.view = view;
    const ask = (view?.items ?? []).find((x) => x.state === 'running' && x.ask?.kind === 'fullDownload')?.ask;
    if (!ask) r.askUntil = null;
    else if (r.askUntil === null || r.askUntil === undefined) r.askUntil = Number.isFinite(ask.remainingMs) ? stamp() + ask.remainingMs : null;
  }
  const startOf = (r) => ms(r.view?.startedAt) ?? r.startMs ?? null;
  const ms = (iso) => { const v = iso ? Date.parse(iso) : NaN; return Number.isFinite(v) ? v : null; };
  const num = (n) => Number(n).toLocaleString(locale());

  function entryOf(r, item, over = {}, fraction = 0, at = '') {
    const dev = r.devices.find((d) => d.id === item.id);
    const label = labelOf({ label: dev?.label, address: item.address ?? dev?.address, name: item.name ?? dev?.name });
    const kind = r.steps[r.steps.length - 1].kind;
    let state = item.state;
    let text;
    let hint = '';
    if (state === 'done') {
      text = item.upToDate ? t('Bereits aktuell') : t('Abgeschlossen');
      hint = [ipReadHint(item.ipRead), rfCloseHint(item.result), notesHint(item.result), apduIgnoredHint(item.apdu)].filter(Boolean).join(' ');
    } else if (state === 'error') {
      const appMsg = appMessageOf(item.error);
      if (appMsg) {
        text = appMsg;
        if (item.error.unloaded) hint = item.error.deviceUnloaded === false ? t('Applikation nicht geladen – Gerät erneut programmieren.') : t('Das Gerät wurde dabei entladen.');
        if (item.error.ipConfig) hint = [hint, t(IP_CONFIG_FAILED)].filter(Boolean).join(' ');
      } else text = errorText(item.error);
    } else if (state === 'cancelled') {
      const res = item.result;
      const c = res?.cleanup;
      if (res?.unloaded !== true) text = t('Abgebrochen');
      else if (!c || (c.unloaded?.length > 0 && !(c.failed?.length > 0))) text = t('Abgebrochen. Das Gerät wurde dabei entladen.');
      else text = t('Abgebrochen. Das Entladen des Geräts ließ sich nicht bestätigen – es kann halb geladen sein.');
    } else { state = 'skipped'; text = t('Übersprungen'); }
    if (item.projectError) {
      const note = t('Der Stand des Geräts konnte im Projekt nicht gespeichert werden ({detail}) – die Ladeflags stimmen womöglich nicht mit dem Gerät überein.', { detail: item.projectError.detail || item.projectError.code || '' });
      if (state === 'error') text += ` ${note}`; else hint = hint ? `${hint} ${note}` : note;
    }
    if (state !== 'done') hint = [hint, apduIgnoredHint(item.apdu)].filter(Boolean).join(' ');
    const detail = { start: startOf(r), end: ms(r.view?.finishedAt) ?? stamp(), connection: connectionOf(r.view?.source) };
    return { key: `h${++seq}`, project: r.project, label, kind, ...titleOf(r, item), apduText: apduText(kind, item.apdu), state, text, hint, time: stamp(), fraction: state === 'done' ? 1 : fraction ?? 0, at: state === 'error' || state === 'cancelled' ? at : '', ...detail, ...over };
  }

  function outcome(r, item, fraction = 0, at = '') {
    const entry = entryOf(r, item, {}, fraction, at);
    if (entry.state === 'error') {
      const f = { entry, project: r.project, deviceId: item.id, kind: entry.kind, kindText: entry.kindText, fraction };
      failed.push(f);
      if (isSecureAccessCode(item.error?.code) && r.action && !r.secureAsked) askSecure(r, f, item.error.code);
    } else {
      history.unshift(entry);
      if (history.length > 500) history.length = 500;
    }
  }

  function askSecure(r, f, code) {
    r.secureAsked = true;
    handleSecureError({
      api: ctx.config?.api, unlockProject: ctx.unlockProjectFor, project: r.project, code,
      retry: () => {
        if (!alive) return;
        const i = failed.indexOf(f);
        if (i >= 0) { history.unshift(f.entry); failed.splice(i, 1); }
        ops.start({ project: r.project, projectName: r.projectName, devices: r.devices, action: r.action, oldIas: r.oldIas });
      },
    });
  }

  function failStart(r, e) {
    const err = e?.data && typeof e.data === 'object' ? { code: e.data.code, params: e.data.params, detail: e.data.detail } : { code: 'connect', detail: e?.message ?? String(e) };
    for (const d of r.devices) outcome(r, { id: d.id, state: 'error', error: err });
    finish(r);
  }

  function finish(r) {
    if (run !== r) return;
    run = alive ? queue.shift() ?? null : null;
    clearTimeout(timer);
    timer = null;
    emit();
    if (alive) Promise.resolve(onFinished?.(r.project)).catch(() => {});
    if (alive && run) startStep(run);
  }

  async function startStep(r) {
    const step = r.steps[r.i];
    const dev = r.device;
    let mode = step.mode;
    if (step.kind === 'ia' && !mode && (r.serialNow || (r.batch?.serialAll && dev?.offer?.usable))) mode = 'serial';
    r.mode = mode;
    r.startMs ??= stamp();
    r.job = null;
    r.view = null;
    r.again = false;
    r.progress = null;
    try {
      const oldIas = mode === 'overwrite' ? { [dev.id]: r.oldIas?.[dev.id] } : undefined;
      const view = await api().start(r.project, step.kind, [dev.id], { mode, oldIas, keepIa: step.keepIa, batch: r.batch?.id, startedAt: new Date(r.startMs).toISOString() });
      if (run !== r) { api()?.cancel(view.id).catch(() => {}); return; }
      r.job = view.id;
      setView(r, view);
      if (r.cancelled) api()?.cancel(view.id).catch(() => {});
      emit();
      schedule();
    } catch (e) { if (run === r) failStart(r, e); }
  }

  function schedule() {
    clearTimeout(timer);
    if (!alive || !run?.job) return;
    timer = setTimeout(poll, pollMs);
  }

  function conclude(r, view) {
    const items = view.items ?? [];
    for (const x of items) {
      const open = ['pending', 'running'].includes(x.state);
      outcome(r, open ? { ...x, state: view.state === 'cancelled' ? 'cancelled' : 'skipped' } : x, fractionOf(r, x), textOf(r, x));
    }
    if (view.state === 'error' && view.error && !items.some((x) => x.state === 'error')) outcome(r, { id: r.device?.id ?? items[0]?.id, state: 'error', error: view.error });
  }

  async function poll() {
    const r = run;
    if (!r?.job || !alive) return;
    let view;
    try { view = await api().get(r.job); } catch (e) {
      if (run !== r) return;
      if (e?.status === 404) { failStart(r, { data: { code: 'notFound' } }); return; }
      schedule();
      return;
    }
    if (run !== r) return;
    setView(r, view);
    if (view.state === 'running') { emit(); schedule(); return; }
    if (r.again && view.state === 'cancelled') { r.serialNow = true; await startStep(r); return; }
    if (!r.cancelled && view.state === 'done' && r.i + 1 < r.steps.length && (view.items ?? []).some((x) => x.state === 'done')) {
      r.i += 1;
      await startStep(r);
      return;
    }
    conclude(r, view);
    finish(r);
  }

  const fractionOf = (r, x) => {
    const own = stepFractionOf(r, x);
    if (x?.part?.count > 1 && !(r.progress && r.progress.fraction !== null && r.progress.fraction !== undefined)) {
      const total = (x.part.index + (own ?? 0)) / x.part.count;
      return x.state === 'running' ? Math.min(0.99, Math.max(0.01, total)) : Math.min(1, total);
    }
    if (r.steps.length < 2) return own;
    if (r.progress && r.progress.fraction !== null && r.progress.fraction !== undefined) return own;
    const weights = r.steps.map(() => stepWeight(r.steps));
    const i = Math.min(r.i, r.steps.length - 1);
    const done = weights.slice(0, i).reduce((a, b) => a + b, 0);
    const total = done + weights[i] * (own ?? 0);
    return x?.state === 'running' ? Math.min(0.99, Math.max(0.01, total)) : Math.min(1, total);
  };

  const stepFractionOf = (r, x) => {
    const step = r.steps[r.i] ?? r.steps[0];
    if (x?.state === 'pending') return 0;
    if (r.progress && r.progress.fraction !== null && r.progress.fraction !== undefined) return r.progress.fraction;
    if (x?.work?.total > 0) return Math.min(x.state === 'running' ? 0.99 : 1, Math.max(0.01, x.work.done / x.work.total));
    if (x?.bytes?.known && x.bytes.total > 0) return Math.min(1, x.bytes.done / x.bytes.total);
    if (step.kind === 'ia') return PHASE_FRACTION[x?.phase] ?? 0;
    return x?.step?.count > 0 ? Math.min(1, x.step.index / x.step.count) : null;
  };

  function textOf(r, x) {
    const step = r.steps[r.i] ?? r.steps[0];
    if (r.progress?.text) return r.progress.text;
    if (x?.state === 'pending') return t('Wartet');
    if (step.kind === 'ia' && x?.phase === 'foreignProgMode') return t(PHASE_TEXT.foreignProgMode);
    if (step.kind === 'ia' && x?.phase === 'multipleProgMode') return t(PHASE_TEXT.multipleProgMode, { n: x.progModeCount ?? 2 });
    if (step.kind === 'ia') return t(PHASE_TEXT[x?.phase] ?? N_('Läuft …'));
    if (x?.phase === 'waitCoupler' && !x.bytes && !x.step) return t(PHASE_TEXT.waitCoupler);
    if (x?.phase === 'pressButton') return t(PHASE_TEXT.pressButton);
    const base = t(RUNNING_TEXT[step.kind] ?? RUNNING_TEXT.full);
    return x?.bytes?.known && x.bytes.total > 0 ? t(BYTES_TEXT, { text: base, done: num(x.bytes.done), total: num(x.bytes.total) }) : base;
  }

  function rowOf(r, x, key) {
    const step = r.steps[r.i] ?? r.steps[0];
    const dev = r.devices.find((d) => d.id === x?.id) ?? r.device;
    const waiting = x?.state === 'running' && step.kind === 'ia' && r.mode !== 'overwrite' && (x.phase === 'waitProgMode' || x.phase === 'multipleProgMode' || x.phase === 'foreignProgMode');
    const serialOffer = waiting && r.mode !== 'serial' && !!dev?.offer?.usable;
    const question = x?.state === 'running' && x.ask?.kind === 'fullDownload' ? { kind: 'fullDownload', device: deviceText(x.ask.found), project: projectText(x.ask.project), until: r.askUntil ?? null } : null;
    const others = !!r.batch && queue.some((q) => q.batch === r.batch);
    return {
      key, deviceId: x?.id ?? dev?.id, kind: step.kind, label: labelOf({ label: dev?.label, address: x?.address ?? dev?.address, name: x?.name ?? dev?.name }), ...titleOf(r, x),
      apduText: apduText(step.kind, x?.apdu), connection: connectionOf(r.view?.source), start: startOf(r), end: null, text: question ? t('Wartet auf Antwort') : textOf(r, x), fraction: fractionOf(r, x), status: waiting || question ? 'ask' : 'running', waiting, question, serialOffer, serialAll: serialOffer && others, scripted: !!r.progress?.text,
    };
  }
  const rowsOf = (r) => {
    if (!r) return [];
    const open = (r.view?.items ?? []).filter((x) => x.state === 'pending' || x.state === 'running');
    if (r.attached) return open.map((x) => rowOf(r, x, `${r.qid}:${x.id}`));
    return [rowOf(r, open[0] ?? (r.view?.items?.[0] ? { ...r.view.items[0], state: 'running' } : { id: r.device.id, state: 'running' }), r.qid)];
  };
  const queuedRows = () => queue.map((q) => ({
    key: q.qid, type: q.type, deviceId: q.device.id, kind: q.steps[0].kind, label: labelOf(q.device), kindText: q.title, apduText: '',
    start: null, end: null, text: run && run.project !== q.project ? t('Wartet (Auftrag in Projekt {name} läuft)', { name: run.projectName || run.project }) : t('Wartet'),
    fraction: 0, status: 'queued', waiting: false, serialOffer: false, serialAll: false, queued: true, project: q.project,
  }));
  const failedRows = () => failed.map((f) => ({
    project: f.project, key: f.entry.key, type: f.entry.type, connection: f.entry.connection, at: f.entry.at, deviceId: f.deviceId, kind: f.kind, label: f.entry.label, kindText: f.kindText, start: f.entry.start ?? null, end: f.entry.end ?? f.entry.time, text: f.entry.text, fraction: f.fraction,
    status: 'error', waiting: false, serialOffer: false, serialAll: false, error: true, apduText: f.entry.apduText ?? '', canOpen: !!f.entry.open,
  }));
  const sorted = (rows) => rows.map((r, i) => [r, i]).sort((a, b) => RANK[a[0].status] - RANK[b[0].status] || a[1] - b[1]).map(([r]) => r);

  function cancelRunning() {
    const r = run;
    if (!r) return;
    r.cancelled = true;
    if (r.job) api()?.cancel(r.job).catch(() => {});
  }
  function cancelScripted(j) {
    if (j.canceling) return;
    j.canceling = true;
    emit();
    try { j.onCancel?.(); } catch (e) { console.warn('Abbrechen des Laufs:', e); }
  }
  const scriptedRows = () => scripted.map((j) => ({
    key: j.qid, deviceId: j.device.id, kind: 'online', label: labelOf(j.device), kindText: j.title, type: j.type, connection: j.connection, start: j.startMs, end: null,
    text: j.canceling ? t('Wird abgebrochen …') : j.text || t('Läuft …'), fraction: j.fraction, status: 'running', waiting: false, question: null, serialOffer: false, serialAll: false, scripted: true, apduText: j.apdu ? String(j.apdu) : '', project: j.project,
  }));
  function cancelQueued(key) {
    const q = queue.find((x) => x.qid === baseKey(key));
    if (!q) return;
    queue.splice(queue.indexOf(q), 1);
    emit();
  }

  const ops = {
    start({ project, projectName, devices, action, oldIas }) {
      if (!alive || !api()) return { error: 'unavailable' };
      if (!devices?.length || !PROGRAM_JOBS[action]) return { error: 'unavailable' };
      const order = [...devices.filter(isCouplerDevice), ...devices.filter((d) => !isCouplerDevice(d))];
      const batch = { id: `b${stamp().toString(36)}${++seq}`, serialAll: false };
      let queued = false;
      order.forEach((device, n) => {
        const act = action === 'prog-partial' && device.adr === false ? 'prog-ia-full' : action;
        const job = { qid: `q${++seq}`, project, projectName, devices: [device], device, title: t(JOB_TEXT[act]), type: ACTION_TYPE[act], steps: stepsOf(act), i: 0, batch, job: null, view: null, mode: undefined, progress: null, cancelled: false, again: false, serialNow: false, oldIas, action: act };
        if (run) { queue.push(job); queued ||= n === 0; emit(); return; }
        run = job;
        emit();
        startStep(run);
      });
      return queued ? { ok: true, queued: true } : { ok: true };
    },
    cancelAll({ project } = {}) {
      for (const j of [...scripted]) if (project === undefined || j.project === project) cancelScripted(j);
      if (project === undefined) queue.length = 0;
      else for (let i = queue.length - 1; i >= 0; i--) if (queue[i].project === project) queue.splice(i, 1);
      if (project === undefined || run?.project === project) cancelRunning();
      emit();
    },
    cancelJob(key) {
      const j = scripted.find((x) => x.qid === baseKey(key));
      if (j) cancelScripted(j);
      else if (run && run.qid === baseKey(key)) cancelRunning(); else cancelQueued(key);
    },
    track({ project, projectName, device, title, type = 'online', onCancel }) {
      if (!alive) return null;
      const j = { qid: `q${++seq}`, project, projectName, device, title, type, onCancel, startMs: stamp(), text: '', fraction: null, apdu: null, connection: null, canceling: false };
      scripted.push(j);
      emit();
      return {
        key: j.qid,
        progress({ text, fraction, apdu, connection } = {}) {
          if (!scripted.includes(j)) return;
          if (typeof text === 'string') j.text = text;
          if (connection !== undefined) j.connection = connectionOf(connection);
          if (Number.isInteger(apdu) && apdu > 0) j.apdu = apdu;
          if (fraction !== undefined) j.fraction = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : null;
          emit();
        },
        finish({ state = 'done', text = '', hint = '', open = null } = {}) {
          const i = scripted.indexOf(j);
          if (i < 0) return undefined;
          scripted.splice(i, 1);
          const ok = state === 'done';
          const entry = {
            key: `h${++seq}`, project, label: labelOf(device), kind: 'online', type, kindText: title, apduText: j.apdu ? String(j.apdu) : '', connection: j.connection, state, text: text || (ok ? t('Abgeschlossen') : state === 'cancelled' ? t('Abgebrochen') : t('Fehler')), hint, time: stamp(),
            fraction: ok ? 1 : j.fraction ?? 0, at: '', start: j.startMs, end: stamp(), open: typeof open === 'function' ? open : null, canOpen: typeof open === 'function',
          };
          if (state === 'error') failed.push({ entry, project, deviceId: device.id, kind: 'online', kindText: title, fraction: j.fraction ?? 0 });
          else { history.unshift(entry); if (history.length > 500) history.length = 500; }
          emit();
          return entry.key;
        },
      };
    },
    open(key) {
      const k = baseKey(key);
      const e = history.find((x) => x.key === k) ?? failed.find((f) => f.entry.key === k)?.entry;
      if (!e?.open) return false;
      e.open();
      return true;
    },
    setOpener(key, fn) {
      const e = history.find((x) => x.key === key) ?? failed.find((f) => f.entry.key === key)?.entry;
      if (!e) return;
      e.open = typeof fn === 'function' ? fn : null;
      e.canOpen = !!e.open;
      emit();
    },
    cancelQueued,
    cancel: cancelRunning,
    useSerial(key, { all = false } = {}) {
      const r = run;
      if (!r?.job || r.qid !== baseKey(key) || r.steps[r.i]?.kind !== 'ia' || !r.device?.offer?.usable) return;
      if (all && r.batch) r.batch.serialAll = true;
      r.again = true;
      api()?.cancel(r.job).catch(() => {});
    },
    answer(key, yes) {
      const r = run;
      if (!r?.job || r.qid !== baseKey(key) || !api()?.answer) return;
      const job = r.job;
      api().answer(job, yes === true).then((view) => { if (run === r && r.job === job && view) { setView(r, view); emit(); } }).catch(() => { });
    },
    setProgress(key, text, fraction = null) {
      const j = [run, ...queue].find((x) => x && x.qid === baseKey(key));
      if (!j) return;
      j.progress = text === null || text === undefined ? null : { text: String(text), fraction };
      emit();
    },
    dismiss(key) {
      const i = failed.findIndex((f) => f.entry.key === key);
      if (i < 0) return;
      history.unshift(failed[i].entry);
      failed.splice(i, 1);
      emit();
    },
    clearHistory({ project } = {}) {
      if (project === undefined) history.length = 0;
      else for (let i = history.length - 1; i >= 0; i--) if (history[i].project === project) history.splice(i, 1);
      emit();
    },
    removeHistory(key) {
      const i = history.findIndex((h) => h.key === key);
      if (i < 0) return;
      history.splice(i, 1);
      emit();
    },
    clearDone({ project } = {}) {
      let n = 0;
      for (let i = history.length - 1; i >= 0; i--) if (history[i].state === 'done' && (project === undefined || history[i].project === project)) { history.splice(i, 1); n++; }
      if (n) emit();
    },
    async attach() {
      if (!alive || run || !api()) return;
      try {
        const view = await api().latest();
        if (!alive || run || view?.state !== 'running') return;
        const devices = (view.items ?? []).map((x) => ({ id: x.id, address: x.address, name: x.name }));
        run = { qid: `q${++seq}`, project: view.project, projectName: null, devices, device: devices[0], title: kindText(view.kind), type: KIND_TYPE[view.kind] ?? 'full', steps: [{ kind: view.kind, mode: view.mode }], i: 0, batch: null, job: view.id, view, mode: view.mode, progress: null, cancelled: false, again: false, serialNow: false, attached: true };
        emit();
        schedule();
        ctx.showOps?.();
      } catch { }
    },
    state({ project } = {}) {
      const mine = (x) => project === undefined || x.project === project;
      const rows = sorted([...failedRows(), ...rowsOf(run).map((r) => ({ ...r, project: run.project })), ...scriptedRows(), ...queuedRows()].filter(mine));
      return {
        running: project === undefined ? !!run || scripted.length > 0 : scripted.some((x) => x.project === project) || !!run && (run.project === project || queue.some((q) => q.project === project)) && rows.some((r) => r.status !== 'error'),
        queued: queue.filter(mine).length, rows, history: history.filter(mine),
      };
    },
    busy(project, deviceId) {
      const on = (r) => r.project === project && (r.devices ?? []).some((d) => d.id === deviceId);
      if (run && on(run)) return 'running';
      return queue.some(on) ? 'queued' : null;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    destroy() { for (const j of [...scripted]) cancelScripted(j); alive = false; clearTimeout(timer); timer = null; subs.clear(); run = null; queue.length = 0; scripted.length = 0; failed.length = 0; },
  };
  return ops;
}
