const N_ = (text) => text;

export const MCP_HINTS = Object.freeze({
  read: N_('Anlage, Linien, Produkte, Geräte, Tabellen, Telegramme und Protokolle ansehen. Gilt immer, sobald das Werkzeug erlaubt ist.'),
  edit: N_('Geräte und Koppler anlegen und ändern, Störungen und externe Zugänge einstellen.'),
  bus: N_('Programmiermodus, Spannung und Neustart schalten und Telegramme senden.'),
  program: N_('Geräte der Anlage programmieren.'),
  destructive: N_('Linien und Geräte entfernen und Geräte in den Werkszustand setzen.'),
});
