import { t } from '../../shared/ui/i18n.js';
import { reportedName } from '../core/identity.mjs';
import { deviceLabel, foundFields, isBootPort, isBootDrive } from '../core/found-merge.mjs';
export { mergeAddress, serialKey, deviceKey, deviceLabel, enrichPorts, pairedPorts, enrichDiscovered, firmwareInfo, busHits, HOLD_MS, mergeFound, foundFields, reportedFields, scanOnly, isPresent, firmwareOfProject, appVersionOfProject, updateFor, successorFor } from '../core/found-merge.mjs';

export const UPDATE_ICON = 'arrow-up-circle-outline';
export const updateRow = (u) => (u ? [t('Neuere Firmware verfügbar'), { text: `${u.version} (${u.label})`, href: u.url }] : null);
export const successorRow = (s) => (s ? [t('Abgelöst durch'), s.known ? { text: s.name ?? s.key, open: s.key } : s.name ?? s.key] : null);
export const updateTitle = (u) => (u ? t('Neuere Firmware verfügbar: {version} ({label})', { version: u.version, label: u.label }) : null);
export const successorTitle = (s) => (s ? t('Abgelöst durch {key}', { key: s.name ?? s.key }) : null);

export const USB_ICON = 'usb-port';
export const NET_ICON = 'lan-connect';
export const MANUAL_ICON = 'bookmark-outline';
export const MANUAL_REMOVE_ICON = 'bookmark-remove';
export const MANUAL_ADD_ICON = 'bookmark-plus';
export const BUS_ICON = 'access-point-network';
const PROJECT_ICON = 'home-city-outline';
export { PROJECT_ICON };

export function foundSeen(found) {
  const f = foundFields(found);
  return { name: foundLabel(found), firmware: f.firmware, version: f.version, address: f.address };
}

export const noNameText = () => t('Ohne Name');
export const nodeTitle = (node) => node?.label || node?.standardName || noNameText();

export function foundOwnName(found) {
  const { mdns, port, usb } = found;
  if (mdns) return deviceLabel(mdns);
  return reportedName(port?.deviceName ?? usb?.deviceName ?? null) ?? '';
}

export function foundLabel(found) {
  const { mdns, port, usb, drive, project } = found;
  if (project) return project.name || foundOwnName(found);
  if (mdns) return deviceLabel(mdns);
  if (isBootPort(port)) return t('{chip} (Bootloader)', { chip: chipName(port) });
  if (port) return `${port.deviceName || (port.serialDerived ? null : port.serial) || chipName(port)} (${port.path})`;
  if (usb) return usb.deviceName || usb.serial || chipName(usb);
  if (isBootDrive(drive)) return t('{chip} (Bootloader)', { chip: drive.chip ?? 'RP2040' });
  if (!drive) return '';
  return drive.firmwareName || drive.board || drive.chip || t('OpenKNX-Gerät');
}

const SOURCE_TEXT = { mdns: () => t('Netzwerk (mDNS)'), port: () => t('USB (Liste des Systems)'), usb: () => t('USB (Web Serial)'), drive: () => t('USB'), bus: () => t('KNX-Bus'), project: () => t('Projekt') };

export const chipName = (d) => (d.chip === 'esp32' ? 'ESP32' : d.chip === 'rp2040' ? (d.model ?? 'RP2040') : d.label ?? '?');
export const sourcesText = (found) => found.sources.filter((s) => s !== 'drive' || !(found.port || found.usb)).map((s) => (s === 'port' && isBootPort(found.port) ? t('USB (Bootloader)') : s === 'drive' && isBootDrive(found.drive) ? t('USB (Bootloader)') : SOURCE_TEXT[s]())).join(', ');

export function usbStateText(state, extra = null) {
  const more = extra && typeof extra === 'object' ? extra : {};
  const noPermission = t('Kein Zugriff auf die Schnittstelle – unter Linux den Benutzer in die Gruppe „dialout“ (bei manchen Systemen „uucp“) aufnehmen und neu anmelden');
  switch (state) {
    case 'bootloader': return t('Im Bootloader – keine Firmware, nichts abzufragen');
    case 'found':
      if (more.access === 'denied') return noPermission;
      if (more.manualAsk) return t('Erkannt, wird nicht von selbst gefragt (das Öffnen kann den ESP32 neu starten) – „Firmware abfragen“ fragt auf Wunsch');
      return t('Erkannt, noch nicht gefragt – „Firmware abfragen“ in der Werkzeugleiste fragt das Gerät');
    case 'asking': return t('Wird gefragt …');
    case 'ok': return t('OpenKNX-Firmware antwortet');
    case 'no-answer': return t('Keine Antwort der Firmware');
    case 'not-openknx': return t('Keine OpenKNX-Firmware');
    case 'busy-or-denied':
      if (more.hint === 'no-permission') return noPermission;
      if (more.pairedPaths?.length) return busyText({ paths: more.pairedPaths });
      if (more.pairedWeb) return busyText({ web: true });
      if (more.hint === 'in-use') return t('Schnittstelle belegt – ein anderes Programm benutzt sie');
      return t('Schnittstelle belegt oder kein Zugriff');
    case 'open-failed': return t('Schnittstelle lässt sich nicht öffnen');
    case 'lost': return t('Verbindung verloren');
    default: return String(state ?? '');
  }
}

export function busyText({ paths = [], web = false } = {}) {
  if (paths.length) return t('Der Anschluss ist gerade belegt (Konsole über {path} offen?)', { path: paths.join(', ') });
  if (web) return t('Der Anschluss ist gerade belegt (Konsole über Web Serial offen?)');
  return t('Der Anschluss ist belegt (von einem anderen Programm?)');
}

export function usbChipText(usb) {
  const chip = usb.chip === 'esp32' ? 'ESP32' : usb.chip === 'rp2040' ? 'RP2040/RP2350' : null;
  if (!chip) return usb.label ?? null;
  return usb.certain ? `${usb.label} (${chip})` : `${usb.label} (${t('{chip} wahrscheinlich', { chip })})`;
}

const hex4 = (n) => (Number.isInteger(n) ? n.toString(16).toUpperCase().padStart(4, '0') : null);

export function kindText(kind) {
  if (kind === 'native') return t('nativ (der Chip spricht selbst USB)');
  if (kind === 'usb-jtag-serial') return t('nativ (eingebautes USB-Serial/JTAG)');
  if (kind === 'uart-bridge') return t('über USB-UART-Wandler');
  if (kind === 'bootloader') return t('Bootloader (BOOTSEL, ohne seriellen Anschluss)');
  return kind ?? null;
}

export function usbRows(usb, { identity = true } = {}) {
  const rows = [
    ...(identity ? [[t('USB-Kennung'), `${hex4(usb.usb?.vendorId)}:${hex4(usb.usb?.productId) ?? '–'}`], [t('Chip'), usbChipText(usb)]] : []),
    [t('Zustand der USB-Abfrage'), usbStateText(usb.state, usb)],
  ];
  if (usb.state === 'ok') {
    rows.push([t('Firmware-Name'), usb.firmwareName], [t('Gerätename'), usb.deviceName], [t('Maske'), usb.mask], [t('KNX-Typ'), usb.knxType],
      [t('Applikationsnummer'), usb.applicationNumber], [t('Applikationsversion'), usb.applicationVersion]);
  }
  return rows;
}

export function netRows(net) {
  const rows = [[t('Zustand der Netzwerkabfrage'), net.state === 'mismatch' ? t('Die Antwort stammt von einem anderen Gerät (OpenKNX-SN passt nicht)') : usbStateText(net.state)]];
  if (net.state === 'ok') {
    rows.push([t('Firmware-Name'), net.firmwareName], [t('Gerätename'), net.deviceName], [t('Maske'), net.mask], [t('KNX-Typ'), net.knxType],
      [t('Applikationsnummer'), net.applicationNumber], [t('Applikationsversion'), net.applicationVersion]);
  }
  return rows;
}

export function portRows(port) {
  const rows = [
    [t('USB-Kennung'), `${hex4(port.vendorId)}:${hex4(port.productId) ?? '–'}`],
    [t('Chip'), usbChipText(port)],
    [t('Anbindung'), kindText(port.kind)],
    [t('Anschluss'), port.path],
    [t('Produkt'), port.product],
    [t('USB-Hersteller'), port.manufacturer],
  ];
  if (isBootPort(port)) rows.push([t('USB-Seriennummer (Bootloader)'), port.usbSerial]);
  else if (port.usbSerialOf === 'chip') rows.push([t('Hersteller-Seriennummer (vom USB)'), port.manufacturerSerialCandidate]);
  else if (port.usbSerialOf === 'bridge') rows.push([t('USB-Seriennummer des Wandlers'), port.usbSerial]);
  rows.push([t('Zustand der USB-Abfrage'), usbStateText(port.state, port)]);
  if (port.state === 'ok') {
    rows.push([t('Firmware-Name'), port.firmwareName], [t('Gerätename'), port.deviceName], [t('Maske'), port.mask], [t('KNX-Typ'), port.knxType],
      [t('Applikationsnummer'), port.applicationNumber], [t('Applikationsversion'), port.applicationVersion]);
  }
  return rows;
}

export function serialErrorText(error, platform = null) {
  if (!error) return null;
  if (error.code === 'timeout' || error.code === 'ETIMEDOUT') return t('Zeitlimit überschritten');
  if (error.code === 'ENOENT') {
    if (platform === 'linux') return t('Verzeichnis /sys/class/tty nicht gefunden');
    if (platform === 'win32') return t('reg.exe nicht gefunden');
    if (platform === 'darwin') return t('ioreg nicht gefunden');
    return t('Systemprogramm nicht gefunden');
  }
  if (/^\d+$/.test(String(error.code))) return t('Systemprogramm endete mit Fehlercode {code}', { code: error.code });
  return error.message || String(error.code);
}

export function driveRows(drive) {
  const rows = [];
  if (drive.kind === 'bootloader') {
    rows.push([t('Zustand'), t('Bootloader')], [t('Chip'), drive.chip], [t('Bootloader-Version'), drive.bootloader?.version], [t('Modell'), drive.bootloader?.model], [t('Board-ID'), drive.bootloader?.boardId]);
  } else {
    rows.push([t('Firmware-Name'), drive.firmwareName], [t('Board'), drive.board], [t('Applikationsnummer'), drive.applicationNumber], [t('Applikationsversion'), drive.applicationVersion], [t('Prozessormodus'), drive.cpuMode]);
  }
  return rows;
}
