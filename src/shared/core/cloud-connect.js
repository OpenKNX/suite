import { N_ } from './i18n.js';

const KEY_RE = /^cloud:([0-9A-F]{12})$/;
export const cloudKey = (serial) => `cloud:${String(serial).toUpperCase()}`;
export const CLOUD_UNKNOWN = 'cloud:?';
export const cloudSerialOf = (key) => (typeof key === 'string' ? KEY_RE.exec(key)?.[1] ?? null : null);

export const CLOUD_ERROR_TEXT = {
  cloudDevice: N_('Das für die KNX Cloud gewählte Gerät steht nicht mehr im Projekt – bitte eine andere Verbindung wählen.'),
  cloudProject: N_('Das Projekt ist nicht lesbar – die Verbindung lässt sich nicht bestimmen. Es wurde nichts gesendet.'),
  cloudKey: N_('Für das Gerät steht im Projekt kein Tool Key – ohne ihn ist keine Anmeldung an der KNX Cloud möglich.'),
  cloudAccess: N_('Im Projekt steht kein passendes Tunnel-Passwort für das Gerät – die Verbindung über die KNX Cloud braucht es.'),
  cloudAddress: N_('Die Adresse des Cloud-Dienstes für dieses Gerät ließ sich nicht ermitteln ({detail}).'),
  cloudLogin: N_('Der Cloud-Dienst kennt das Gerät nicht oder lehnt die Anmeldung mit dem Tool Key ab.'),
  cloudToken: N_('Der Cloud-Dienst verweigert den Zugriff. Ist im Gerät ein Zugangs-Token angelegt, reicht der Tool Key nicht – Token unterstützt der Editor noch nicht.'),
  cloudLimit: N_('Der Cloud-Dienst nimmt gerade keine weitere Verbindung an (Verbindungslimit erreicht).'),
  cloudOffline: N_('Das Gerät ist über die KNX Cloud nicht erreichbar.'),
  cloudHttp: N_('Der Cloud-Dienst hat die Verbindung nicht wie erwartet aufgebaut ({detail}).'),
};
export const CLOUD_FINAL = new Set(['cloudDevice', 'cloudKey', 'cloudAccess', 'cloudLogin', 'cloudToken']);
