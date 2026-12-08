## What's new

**Editor**
- Programming – cost-based for OpenKNX devices: before writing, the editor estimates for each load object how long each possible way takes (number of telegrams and bytes) and picks the fastest one: write only the differences, bridge short gaps instead of starting a new telegram, or rewrite the object in one piece. In our measurements on real devices this made downloads **up to three times faster** (e.g. 52 s → 18 s); a full download took 16 s instead of 35 s with ETS6.
  - Applies to OpenKNX devices; for all other devices it can be switched on with the renamed setting "Apply optimized OpenKNX programming to all devices".
  - A partial download first reads the load stamps of the device. If nothing has changed, it ends after a few seconds as "Already up to date" without writing anything. This applies to all devices that support it.
  - The progress bar follows the bytes that are actually planned.
  - Programming the individual address always needs the programming button or the serial number. It waits up to 5 minutes and checks the mask before writing. "Overwrite individual address" also accepts 15.15.255 and the address of your own interface.
  - Operations: history entries can be deleted one by one, and "Remove successful" is new.
- Interfaces: "Automatic" briefly checks the interface before each operation and monitor, and switches to the next one if it fails. The order follows the number of couplers to the target device. While idle, the selection only shows "Automatic".
- Assigning group objects: dragging a multi-selection from one list onto another (e.g. group objects onto group addresses) opens an assignment dialog.
  - It shows lines between source and target, with anchors on both sides. Assignments can be dragged in both directions and removed again.
  - Automatic suggestions use name, data type, status and channel. Uncertain suggestions are marked and can be confirmed from the context menu.
  - "Swap sides", column menu, and headings that show the symbol, address and name. Each list holds at most 50 entries.
  - Changes are only added for now. Nothing is moved.
  - Dropping several group objects on a single address links them directly if the sizes match. Otherwise the dialog opens.
- "Link with…" dialog:
  - Search with its own history.
  - Arrow keys and spin buttons count the address up and down, carrying over into the middle and main group. The default is the last used address +1, and a button finds the next free address.
  - A placeholder row stands for addresses that are not listed. The message for an address that is already taken names it, with data type, size and reason.
  - Esc closes the dialog, and you can choose whether the name suggestion comes from the object function or the name.
- Group address field: ←/→ select the content of the neighbouring part, and ↑/↓ count the part under the cursor.
- Group object table:
  - A group address in a row is its own object: its menu acts only on that address, and "Disconnect all" is new.
  - Disconnect and Del act on all selected rows, as one undo step.
  - Flags that are not set show "-".
  - The tooltip on a group address shows the other connected devices.
- Diagnostics: when a project is open, the first open project is preselected. The send button has a new icon, and its tooltip names Enter.
- Devices: a new or moved device is selected, opened and visible afterwards. Pasting onto a selected device inserts at its position.
  - "Add devices" only offers lines and segments with a matching medium.
  - A coupler is parked instead of giving an error when device 0 of the line is taken.
- Changing the application with data transfer copies all old values. A new default only applies to new parameters.
  - The dialog stays in step 3 while checking. "Removed group objects" is the first tab.
- Backups: the size of a checkpoint shows the space it newly uses. The total space of all checkpoints appears below the table.
- Interface:
  - Toolbars under the tabs show navigation text on the left, buttons right-aligned and the search field on the far right.
  - Inactive tabs no longer look disabled, and all tabs have the same width.
  - Expanding a tree node scrolls so that as much of the subtree as possible is visible.
  - Right-clicking a table header only opens the column menu.
- The parameter page no longer loses the first click after an input.
- After a server restart, the editor only reloads once open dialogs, imports, exports and backups have finished.

**Device Manager**
- Uploading firmware is now a step-by-step dialog.
  - Sources: catalog, imported package or a single file, with a variant choice. The header shows the running firmware.
  - OTA works from a factory image, and ESP32 over USB is faster.
  - It finishes with a summary. When running in the suite, it offers "Create .knxprod" and "Load into Editor".
- Firmware update over the bus: the packet size follows the device, and checks during the restart run faster.
- Pinging over KNX reads the firmware of an OpenKNX device. The firmware is shown on the tile, in the search and in the properties.
- Device view with a filter bar under the tabs and a table view as an alternative to tiles.
- Project devices follow changes made in the Editor without reloading.

**Virtual**
- External access per TP line or segment: a port (local only) to which real KNX stacks can connect as participants of the line. It is set up in the line's properties, and connections are listed.
- Device list: no ID column, and the programming mode column is now headed "Prog.".

**All tools**
- New setting "Show description before device name" (Editor and Device Manager).
- Settings look the same in all tools, without a right sidebar.
- The loading screen is also shown in the Device Manager and in Virtual, including "Server not reachable". Starts from the browser cache are faster.
- Row buttons in add dialogs show a minus instead of a bin.

## Neu in dieser Version

**Editor**
- Programmieren – kostenbasiert bei OpenKNX-Geräten: Vor dem Schreiben schätzt der Editor je Ladeobjekt, wie lange jeder mögliche Weg dauert (Zahl der Telegramme und Bytes), und nimmt den schnellsten: nur die Änderungen schreiben, kurze Lücken überbrücken statt ein neues Telegramm zu beginnen, oder das Objekt in einem Stück neu schreiben. In unseren Messungen an echten Geräten wurde das Laden dadurch **bis zu dreimal so schnell** (z. B. 52 s → 18 s); ein vollständiges Laden dauerte 16 s statt 35 s in der ETS6.
  - Gilt für OpenKNX-Geräte; für alle anderen lässt es sich mit der umbenannten Einstellung „Optimierte OpenKNX-Programmierung für alle Geräte anwenden“ einschalten.
  - Partielles Laden liest zuerst die Ladestempel des Geräts. Ist nichts geändert, endet es nach wenigen Sekunden als „Bereits aktuell“, ohne etwas zu schreiben. Das gilt für alle Geräte, die das unterstützen.
  - Die Fortschrittsleiste folgt den tatsächlich geplanten Bytes.
  - Das Programmieren der physikalischen Adresse braucht immer Programmiertaste oder Seriennummer. Es wartet bis zu 5 Minuten und prüft die Maske vor dem Schreiben. „Physikalische Adresse überschreiben“ erlaubt auch 15.15.255 und die Adresse der eigenen Schnittstelle.
  - Operationen: Verlaufseinträge einzeln löschen, „Erfolgreiche entfernen“ ist neu.
- Schnittstellen: „Automatisch“ prüft die Schnittstelle vor jeder Operation und jedem Monitor kurz und nimmt sonst die nächste. Die Rangfolge richtet sich nach der Zahl der Koppler bis zum Zielgerät. Im Leerlauf zeigt die Auswahl nur „Automatisch“.
- Kommunikationsobjekte zuordnen: Eine Mehrfachauswahl von einer Liste auf eine andere ziehen (z. B. KOs auf Gruppenadressen) öffnet einen Zuordnungsdialog.
  - Er zeigt Linien zwischen Quelle und Ziel, mit Ankerpunkten auf beiden Seiten. Zuordnungen lassen sich in beide Richtungen ziehen und wieder lösen.
  - Die Automatik schlägt nach Name, Datentyp, Status und Kanal vor. Unsichere Vorschläge sind gekennzeichnet und lassen sich im Kontextmenü bestätigen.
  - „Seiten tauschen“, Spaltenmenü sowie Überschriften mit Symbol, Adresse und Name. Je Liste höchstens 50 Einträge.
  - Änderungen werden vorerst nur hinzugefügt. Es wird nichts verschoben.
  - Mehrere KOs auf eine einzelne Adresse abgelegt: Passen die Größen, werden sie direkt verknüpft, sonst öffnet sich der Dialog.
- Dialog „Verbinden mit…“:
  - Suche mit eigenem Verlauf.
  - Pfeiltasten und Spin-Knöpfe zählen die Adresse mit Übertrag über Mittel- und Hauptgruppe. Vorbelegt ist die zuletzt genutzte Adresse +1, ein Knopf sucht die nächste freie Adresse.
  - Eine Platzhalterzeile steht für nicht aufgeführte Adressen. Die Meldung zu einer schon vergebenen Adresse nennt sie mit Datentyp, Größe und Grund.
  - Esc schließt den Dialog, und man wählt, ob der Namensvorschlag aus der Objektfunktion oder dem Namen kommt.
- Gruppenadress-Feld: ←/→ markieren den Inhalt des Nachbarfelds, ↑/↓ zählen das Feld unter dem Cursor.
- KO-Tabelle:
  - Eine Gruppenadresse in der Zeile ist ein eigenes Objekt: Ihr Menü wirkt nur auf diese Adresse, „Alle trennen“ ist neu.
  - Trennen und Entf wirken auf alle markierten Zeilen, als ein Rückgängig-Schritt.
  - Nicht gesetzte Flags zeigen „-“.
  - Der Tooltip einer Gruppenadresse nennt die übrigen verbundenen Geräte.
- Diagnose: Ist ein Projekt offen, ist das erste offene Projekt vorgewählt. Der Senden-Knopf hat ein neues Symbol, sein Tooltip nennt Enter.
- Geräte: Ein neues oder verschobenes Gerät ist danach gewählt, geöffnet und sichtbar. Einfügen auf ein markiertes Gerät fügt an dessen Platz ein.
  - „Geräte hinzufügen“ bietet nur Linien und Segmente mit passendem Medium an.
  - Ein Koppler wird geparkt statt eines Fehlers, wenn Teilnehmer 0 der Linie belegt ist.
- Applikationswechsel mit Datenübernahme kopiert alle alten Werte. Ein neuer Standard gilt nur für neue Parameter.
  - Der Dialog bleibt beim Prüfen in Schritt 3. „Wegfallende Kommunikationsobjekte“ ist der erste Reiter.
- Sicherungen: Die Größe eines Checkpoints zeigt den neu belegten Platz. Unter der Tabelle steht der belegte Platz aller Checkpoints.
- Oberfläche:
  - Leisten unter den Reitern zeigen links den Navigationstext, rechtsbündig die Knöpfe und ganz rechts das Suchfeld.
  - Inaktive Reiter wirken nicht mehr gesperrt, alle Reiter sind gleich breit.
  - Beim Aufklappen eines Knotens rollt der Baum, sodass möglichst viel vom Unterbaum zu sehen ist.
  - Rechtsklick auf einen Tabellenkopf öffnet nur das Spaltenmenü.
- Die Parameterseite verliert den ersten Klick nach einer Eingabe nicht mehr.
- Nach einem Serverneustart lädt der Editor erst neu, wenn offene Dialoge, Import, Export und Sicherung abgeschlossen sind.

**Gerätemanager**
- Firmware aufspielen ist jetzt ein Schrittdialog.
  - Quellen: Katalog, importiertes Paket oder Einzeldatei, mit Wahl der Variante. Die Kopfzeile zeigt die laufende Firmware.
  - OTA geht auch aus einem Factory-Image, ESP32 über USB ist schneller.
  - Am Ende steht eine Zusammenfassung. Im Suite-Betrieb gibt es „.knxprod erstellen“ und „In den Editor laden“.
- Firmware-Update über den Bus: Die Paketgröße richtet sich nach dem Gerät, die Abfragen beim Neustart laufen schneller.
- Anpingen über KNX liest die Firmware eines OpenKNX-Geräts. Sie steht auf der Kachel, in der Suche und in den Eigenschaften.
- Geräteansicht mit Filterleiste unter den Reitern und Tabellenansicht als Alternative zu den Kacheln.
- Projektgeräte folgen Änderungen im Editor ohne Neuladen.

**Virtual**
- Externer Zugang je TP-Linie oder -Segment: ein Port (nur lokal), an dem sich echte KNX-Stacks als Teilnehmer der Linie verbinden. Eingerichtet wird er in den Eigenschaften der Linie, die Verbindungen werden aufgelistet.
- Geräteliste: keine Spalte „Kennung“, die Spalte für den Programmiermodus heißt „Prog.“.

**Alle Werkzeuge**
- Neue Einstellung „Beschreibung vor dem Gerätenamen zeigen“ (Editor und Gerätemanager).
- Die Einstellungen sehen in allen Werkzeugen gleich aus, ohne rechte Leiste.
- Das Ladebild gibt es auch im Gerätemanager und in Virtual, samt „Server nicht erreichbar“. Starts aus dem Browser-Cache gehen schneller.
- Zeilenknöpfe in Hinzufügen-Dialogen zeigen ein Minus statt eines Papierkorbs.
