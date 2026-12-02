## What's new

**Editor**
- Older products and projects: the global catalog now accepts product files from schema 10 onwards and upgrades them the same way ETS does. Files that cannot be upgraded cleanly are rejected, with a hint to upgrade them in ETS first. Older projects are upgraded to schema 23 on import, like the ETS6 import. A notice recommends using a version upgraded by ETS (the demo version is enough) if one is available.
- Catalog import runs in the background with progress per file and can be cancelled. Upgrading and exporting large projects uses much less memory and no longer blocks the program.
- One "Catalog" panel with the tabs "Project catalog" and "Global catalog", both with the same tree. "Replace" is gone. "Add to global catalog" asks first and is also in the context menu.
- Search moved into the toolbars of the project window, the catalog and the device tabs (parameters, group objects, memory, associations). Each tab and each area keeps its own search text.
- Search history is kept per topic (addresses, device, diagnostics, project, catalogs). Search hits are highlighted in blue everywhere. Yellow now only marks changes.
- All "Add …" dialogs (group addresses, buildings and rooms, functions, trades, "Paste special", topology) share one layout. Free addresses are checked while you type.
- Group addresses: rename several selected group addresses at once with search and replace. When several are selected, the data type can be chosen as long as the linked group objects have the same size.
- Tunnels: the association list of a tunnel has a toolbar ("Disconnect all", "Copy all …") and can copy associations to one tunnel or to all other tunnels. In the tree, devices that use additional addresses show a small blue marker. The tooltip lists those addresses.
- New context menus where there were none before: page list and group object tree, channel table, device tabs, history ("Undo up to here"), tasks, segments, column menu, diagnostic telegrams. Context menus show shortcuts as plain text.
- "Remove view" deletes the view immediately. The restore point is gone.
- Settings and "Advanced" show the selected menu item as a tab.
- Group monitor: the send area is now a list. Each row has a group address, data type, value and the received value, plus send and read buttons. Switching values (1.x) have their own buttons, and common values are available from a ▾ next to "Send". The group address field has sub-fields, a drop-down with search and a history.
- Diagnostics: the message counter shows "(n shown, m filtered)" and "(m in buffer)". Switching programming mode works like ETS6 on devices with mask 0705.
- Programming:
  - If a device holds an unknown state, a partial download switches to a full download before the first write.
  - Unchanged load objects are skipped during a partial download.
  - Address and association tables are written as a difference on OpenKNX devices. For other devices there is a new setting "Write optimised for all devices" (off by default).
  - Missing connect/disconnect steps are added like ETS6.
  - Devices with the "User" memory area are programmed like ETS6.
  - After a connection fault, programming reconnects and repeats the disturbed block.
- Colour values (e.g. from the channel copy script of OpenKNX applications) are saved in the ETS format. Exported projects open in ETS5 again.

**Viewer**
- Project catalog with a context menu (read-only, no "Remove").

**Virtual**
- Faults can be set per device (e.g. swallowed answers, disconnect after n telegrams, delayed replies), to test how tools handle a disturbed bus.

## Neu in dieser Version

**Editor**
- Ältere Produkte und Projekte: der globale Katalog nimmt Produktdateien ab Schema 10 an und hebt sie wie die ETS an. Was sich nicht sauber anheben lässt, wird abgelehnt, mit dem Hinweis, die Datei zuerst in der ETS anzuheben. Ältere Projekte werden beim Import wie beim ETS6-Import auf Schema 23 angehoben. Ein Hinweis empfiehlt, eine mit der ETS angehobene Fassung zu verwenden (die Demo reicht), wenn es eine gibt.
- Der Katalog-Import läuft im Hintergrund, zeigt den Fortschritt je Datei und lässt sich abbrechen. Anheben und Export großer Projekte brauchen deutlich weniger Arbeitsspeicher und blockieren das Programm nicht mehr.
- Ein Panel „Katalog“ mit den Reitern „Projektkatalog“ und „Globaler Katalog“, beide mit demselben Baum. „Ersetzen“ entfällt. „In den globalen Katalog übernehmen“ fragt vorher nach und steht auch im Kontextmenü.
- Die Suche sitzt jetzt in den Werkzeugleisten von Projektfenster, Katalog und Geräte-Reitern (Parameter, KO, Speicher, Assoziationen). Jeder Reiter und jeder Bereich behält seinen eigenen Suchtext.
- Der Suchverlauf gilt je Thema (Adressen, Gerät, Diagnose, Projekt, Kataloge). Suchtreffer sind überall blau markiert. Gelb markiert nur noch Änderungen.
- Alle „… hinzufügen“-Dialoge (Gruppenadressen, Gebäudeteile und Räume, Funktionen, Gewerke, „Inhalte einfügen“, Topologie) haben denselben Aufbau. Freie Adressen werden schon beim Tippen geprüft.
- Gruppenadressen: mehrere markierte Gruppenadressen lassen sich per Suchen und Ersetzen umbenennen. Bei mehreren markierten ist der Datentyp wählbar, solange die verknüpften KOs gleich groß sind.
- Tunnel: die Assoziationsliste eines Tunnels hat eine Werkzeugleiste („Alle trennen“, „Alle kopieren …“) und kopiert Assoziationen auf einen Tunnel oder auf alle anderen. Geräte mit Zusatzadressen tragen im Baum einen kleinen blauen Marker. Der Tooltip nennt diese Adressen.
- Neue Kontextmenüs, wo es bisher keine gab: Seitenliste und KO-Baum, Kanäle-Tabelle, Geräte-Reiter, Historie („Bis hierher zurücknehmen“), Aufgaben, Segmente, Spaltenmenü, Telegramme der Diagnose. Kontextmenüs zeigen Kürzel als schlichten Text.
- „Ansicht entfernen“ löscht die Ansicht sofort. Der Wiederherstellungspunkt entfällt.
- Einstellungen und „Erweitert“ zeigen den gewählten Menüpunkt als Reiter.
- Gruppenmonitor: der Sende-Bereich ist jetzt eine Liste. Jede Zeile hat Gruppenadresse, Datenpunkttyp, Wert und empfangenen Wert, dazu Knöpfe für Senden und Lesen. Schaltwerte (1.x) haben eigene Knöpfe, gängige Werte gibt es über ▾ neben „Senden“. Das Feld für die Gruppenadresse hat Teilfelder, eine Klappliste mit Suche und einen Verlauf.
- Diagnose: der Nachrichtenzähler zeigt „(n angezeigt, m gefiltert)“ und „(m im Puffer)“. Der Programmiermodus lässt sich bei Geräten mit Maske 0705 wie in der ETS6 schalten.
- Programmieren:
  - Hat ein Gerät einen unbekannten Stand, wechselt das Teilladen vor dem ersten Schreiben auf vollständiges Laden.
  - Unveränderte Ladeobjekte werden beim Teilladen übersprungen.
  - Adress- und Assoziationstabelle werden bei OpenKNX-Geräten als Differenz geschrieben. Für andere Geräte gibt es die neue Einstellung „bei allen Geräten optimiert schreiben“ (Standard aus).
  - Fehlende Connect-/Disconnect-Schritte werden wie in der ETS6 ergänzt.
  - Geräte mit dem Speicherbereich „User“ werden wie in der ETS6 programmiert.
  - Nach einer Verbindungsstörung verbindet das Programmieren neu und wiederholt den gestörten Block.
- Farbwerte (z. B. aus dem Kanal-Kopieren-Skript von OpenKNX-Applikationen) werden im Format der ETS gespeichert. Exportierte Projekte öffnen sich wieder in der ETS5.

**Viewer**
- Projektkatalog mit Kontextmenü (nur lesend, ohne „Entfernen“).

**Virtual**
- Störungen lassen sich je Gerät einstellen (z. B. verschluckte Antworten, Trennen nach n Telegrammen, verzögerte Antworten), um zu prüfen, wie Werkzeuge mit einem gestörten Bus umgehen.
