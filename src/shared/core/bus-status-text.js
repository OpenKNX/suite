import { N_ } from './i18n.js';

export const NO_MORE_CONNECTIONS = 'E_NO_MORE_CONNECTIONS';

export const NO_MORE_CONNECTIONS_TEXT = N_('Alle Tunnel der Schnittstelle sind belegt ({detail}) – bitte andere Verbindungen zu dieser Schnittstelle schließen oder etwas warten, bis die Schnittstelle nicht abgemeldete Verbindungen von selbst freigibt.');

export const isNoMoreConnections = (code, detail) => code === 'status' && detail === NO_MORE_CONNECTIONS;

export const statusTextKey = (code, detail, allgemein) => (isNoMoreConnections(code, detail) ? NO_MORE_CONNECTIONS_TEXT : allgemein);
