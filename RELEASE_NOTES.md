## What's new

**Editor**
- Tooltips: the tools now use their own tooltips instead of the browser's, styled like ETS6. Large areas (tables, memory view) show them at the mouse pointer. Project tiles, view tabs and the ETS badge show details. The badge now shows e.g. "Schema: 23 (ETS from 6.2)". Context menus and tooltips show keys and mouse gestures as small chips.
- Properties panel follows the focus: a tree or table shows its own selection (device). A parameter is shown only while you are editing it. Several selected group addresses can be edited together, like in ETS6.
- Device tabs (channels, group objects, parameters, memory, associations) keep their scroll position and group object selection per panel, also when switching tabs and on back/forward.
- Selection in tables and trees: Ctrl+click sets the anchor, Shift+click adds the range to the existing selection.
- Context menus also list the implicit actions ("Open", "Open in second panel"). There is one "Copy text" entry everywhere.
- "Fit column widths to content" never makes a table narrower than its area. The extra space goes to the text columns, and the rightmost column keeps room for the scrollbar.
- Search history is shared by all search fields and is saved while you type (20 entries).
- Ctrl+I (⌘I on Mac) starts device info without group addresses.
- Tunnel slots always come from the application, also in ETS5 format and for parked devices. Addresses are assigned automatically when inserting a device or changing its application. Parking is allowed in every schema.
- Application change with value transfer calculates parameters like ETS6 (order of the old application, calculations cascade). "Recalculate" uses the same rule.
- Programming:
  - A partial download only writes the parameter bytes, never the whole segment.
  - Separate changed areas are written separately instead of as one large block.
  - The group object table is compared with the device before a partial download and loaded as a difference if needed, for all manufacturers.
  - When a parameter change activates or deactivates group objects, "Grp" is reset along with "Par", like in ETS6.
- Routing: only couplers that exist as devices in the project are queried for the maximum telegram length (like ETS6).

**Device Manager**
- File transfer determines the maximum telegram length along the route like the Editor. It uses the couplers of the selected Editor project if there is one.

**Viewer**
- Context menus only offer "Open" and "Open in second panel", with no editing entries. The same applies to read-only projects in the Editor.

**All tools**
- Scrollbars no longer overlap open drop-down lists. They keep a small gap from the edge, so splitters stay easy to grab.

## Neu in dieser Version

**Editor**
- Tooltips: eigene Tooltips im Stil der ETS6 statt der Browser-Tooltips. Große Flächen (Tabellen, Speicheransicht) zeigen sie am Mauszeiger. Projektkacheln, Ansichts-Reiter und das ETS-Kennzeichen zeigen Details. Das Kennzeichen zeigt jetzt z. B. „Schema: 23 (ETS ab 6.2)“. Kontextmenüs und Tooltips zeigen Tasten und Mausgesten als kleine Chips.
- Das Eigenschaften-Panel folgt dem Fokus: Baum oder Tabelle zeigt die eigene Auswahl (Gerät). Ein Parameter steht nur dort, solange man ihn bearbeitet. Mehrere markierte Gruppenadressen lassen sich gemeinsam bearbeiten, wie in der ETS6.
- Geräte-Reiter (Kanäle, KO, Parameter, Speicher, Assoziationen) behalten je Panel ihre Bildlaufstelle und die KO-Auswahl, auch beim Reiterwechsel und bei Zurück/Vor.
- Auswahl in Tabellen und Bäumen: Strg+Klick setzt den Anker, Umschalt+Klick fügt den Bereich zur bisherigen Auswahl hinzu.
- Kontextmenüs enthalten auch die impliziten Aktionen („Öffnen“, „Im zweiten Panel öffnen“). Es gibt überall ein einheitliches „Text kopieren“.
- „Spaltenbreiten an Inhalt anpassen“ macht Tabellen nie schmaler als ihren Bereich. Der Rest geht an die Textspalten, und die rechte Spalte behält Platz für den Scrollbalken.
- Der Suchverlauf gilt für alle Suchfelder gemeinsam und wird schon beim Tippen gespeichert (20 Einträge).
- Strg+I (Mac ⌘I) startet die Geräteinfo ohne Gruppenadressen.
- Tunnel-Plätze kommen immer aus der Applikation, auch im ETS5-Format und bei geparkten Geräten. Beim Einfügen und beim Applikationswechsel werden die Adressen automatisch vergeben. Parken ist in jedem Schema erlaubt.
- Ein Applikationswechsel mit Übernahme der Werte rechnet die Parameter wie die ETS6 (Reihenfolge der alten Applikation, Berechnungen als Kaskade). „Neu berechnen“ folgt derselben Regel.
- Programmieren:
  - Teilladen schreibt nur die Parameter-Oktette, nie das ganze Segment.
  - Getrennte geänderte Bereiche werden einzeln geschrieben statt als ein großer Block.
  - Die KO-Tabelle wird vor dem Teilladen mit dem Gerät verglichen und bei Bedarf als Differenz mitgeladen, für alle Hersteller.
  - Schaltet eine Parameteränderung KOs ein oder aus, wird „Grp“ wie in der ETS6 zusammen mit „Par“ zurückgesetzt.
- Weg: nach der maximalen Telegrammlänge werden nur Koppler gefragt, die als Gerät im Projekt stehen (wie die ETS6).

**Gerätemanager**
- Der Dateitransfer ermittelt die maximale Telegrammlänge des Wegs wie der Editor. Er nutzt die Koppler des gewählten Editor-Projekts, wenn eines gewählt ist.

**Viewer**
- Kontextmenüs bieten nur „Öffnen“ und „Im zweiten Panel öffnen“, keine bearbeitenden Einträge. Dasselbe gilt im Editor für schreibgeschützte Projekte.

**Alle Werkzeuge**
- Scrollbalken laufen nicht mehr über offene Klapplisten. Sie halten etwas Abstand zum Rand, damit Trenner gut greifbar bleiben.
