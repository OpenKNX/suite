## What's new

**Editor**
- KNX Cloud Connect (first version): devices that support it can be used as the connection of a project, for programming, device info and group telegrams without local access to the installation. They appear in the connection selection with a cloud icon. "Automatic" uses the cloud if none of the project's own interfaces is found in the network. Requires the device's serial number and keys in the project. Access tokens, further devices behind a broker and the diagnostics monitors are not supported yet.
- Diagnostics: several group monitors (up to 4) and bus monitors (up to 2) can run at the same time, each in its own tab with its own connection and project. Tabs can be reordered.
- Diagnostics: split view with two areas, each with its own tab, search and sorting.
- Diagnostics is now also available as a view in the project window (group and bus monitor).
- Diagnostics: line scan, device page, monitors and programming no longer block each other. A monitor stops when its connection is lost.
- Group monitor: after you enter a group address, a tooltip shows its name.
- The connection is now selected per project instead of globally. Each project starts with "Automatic"; the selection lasts until the project is closed.
- Linking group addresses is much faster, especially in large projects.
- Importing and upgrading large product files needs much less memory. Even very large catalogs can be imported with 2 GB of RAM.
- A project is closed and locked while its schema is being upgraded.
- Online catalog: products with older data (up to schema 20) are downloaded in their ETS5 version.
- Project info shows the ETS version next to the schema, e.g. "ETS5.7 (Schema 20)".
- Settings: "Programming" is now a section under "Connections".
- Operations: the duration of a job no longer jumps when it finishes.

**All tools**
- Focused fields use the accent colour instead of the browser's own colour.
- Narrow toolbars are no longer cut off: buttons shrink to icons first, then the search field gets smaller. If space is very tight, the search field and the connection selection become icons too.
- Search history: individual entries can be deleted.

## Neu in dieser Version

**Editor**
- KNX Cloud Connect (erste Version): Geräte, die es unterstützen, lassen sich als Verbindung des Projekts nutzen, für Programmieren, Geräteinfo und Gruppentelegramme ohne lokalen Zugang zur Anlage. Sie stehen mit Wolken-Symbol in der Verbindungsauswahl. „Automatisch“ nimmt die Cloud, wenn keine eigene Schnittstelle des Projekts im Netz gefunden wird. Voraussetzung sind Seriennummer und Schlüssel des Geräts im Projekt. Zugangs-Token, weitere Geräte hinter einem Broker und die Monitore der Diagnose werden noch nicht unterstützt.
- Diagnose: mehrere Gruppenmonitore (bis zu 4) und Busmonitore (bis zu 2) laufen gleichzeitig, jeder in einem eigenen Reiter mit eigener Verbindung und eigenem Projekt. Die Reiter lassen sich umsortieren.
- Diagnose: geteilte Ansicht mit zwei Bereichen, jeder mit eigenem Reiter, eigener Suche und Sortierung.
- Die Diagnose gibt es jetzt auch als Ansicht im Projektfenster (Gruppen- und Busmonitor).
- Diagnose: Linien-Scan, Geräteseite, Monitore und Programmieren sperren sich nicht mehr gegenseitig. Ein Monitor endet, wenn seine Verbindung wegfällt.
- Gruppenmonitor: nach der Eingabe einer Gruppenadresse zeigt ein Tooltip ihren Namen.
- Die Verbindung wird je Projekt gewählt statt global. Jedes Projekt startet mit „Automatisch“, die Wahl gilt bis zum Schließen des Projekts.
- Das Verknüpfen von Gruppenadressen ist deutlich schneller, vor allem in großen Projekten.
- Import und Anheben großer Produktdateien brauchen deutlich weniger Arbeitsspeicher. Auch sehr große Kataloge lassen sich mit 2 GB RAM importieren.
- Ein Projekt ist geschlossen und gesperrt, solange sein Schema angehoben wird.
- Online-Katalog: Produkte mit älteren Daten (bis Schema 20) werden in der ETS5-Fassung geladen.
- Die Projekt-Info zeigt zum Schema die ETS-Version, z. B. „ETS5.7 (Schema 20)“.
- Einstellungen: „Programmierung“ ist jetzt ein Abschnitt unter „Verbindungen“.
- Operationen: die Dauer eines Auftrags springt beim Abschluss nicht mehr.

**Alle Werkzeuge**
- Felder mit Fokus zeigen die Akzentfarbe statt der Farbe des Browsers.
- Schmale Werkzeugleisten werden nicht mehr abgeschnitten: erst werden Knöpfe zu Symbolen, dann schrumpft das Suchfeld. Wird es sehr eng, werden auch Suchfeld und Verbindungswahl zu Symbolen.
- Suchverlauf: einzelne Einträge lassen sich löschen.
