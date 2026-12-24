## What's new

**Editor**
- New "Restore Device": brings back a single device from a checkpoint or backup without resetting the whole project.
- "Symbols" tab now also for the MDT push button Smart 55/63.
- Switching off device security no longer fails if the device does not respond to the reset.
- Device info: the card under operations shows connection and progress even without an open window.
- Tables: the selected row is kept while the view is still loading.
- Online buttons in the parameters work again when the suite runs with a password (e.g. Docker).

**Device Manager**
- Product databases (.knxprod) can be added from the catalog directly to the editor catalog.
- After a firmware update, "Load into the editor" is now always offered if the application needs an update. If the matching device in the project is known, it is updated and opened as well.
- Imported release zips bring their own details, such as version and device names. Older zips with an extra top-level folder also work.
- Firmware update: the program warns if the firmware is meant for a different device. Firmware for the unsupported SAMD chips is hidden.
- Firmware update: clicking "Continue in background" is no longer lost.

## Neu in dieser Version

**Editor**
- Neu „Gerät zurückholen“: holt ein einzelnes Gerät aus einem Checkpoint oder einer Sicherung zurück, ohne das ganze Projekt zurückzusetzen.
- Reiter „Symbole“ jetzt auch für den MDT Taster Smart 55/63.
- Gerätesicherheit ausschalten scheitert nicht mehr, wenn das Gerät nicht auf das Zurücksetzen antwortet.
- Geräteinfo: Die Karte in den Operationen zeigt Verbindung und Fortschritt auch ohne geöffnetes Fenster.
- Tabellen: Die gewählte Zeile bleibt erhalten, während die Ansicht noch lädt.
- Online-Schaltflächen in den Parametern funktionieren wieder, wenn die Suite mit Passwort läuft (z. B. Docker).

**Gerätemanager**
- Produktdatenbanken (.knxprod) lassen sich aus dem Katalog direkt in den Katalog des Editors übernehmen.
- Nach dem Aufspielen einer Firmware gibt es „In den Editor laden“ jetzt immer, wenn die Applikation ein Update braucht. Ist das passende Gerät im Projekt bekannt, wird es gleich mit aktualisiert und geöffnet.
- Importierte Release-Zips bringen ihre Angaben selbst mit, z. B. Version und Gerätenamen. Auch ältere Zips mit zusätzlichem Oberordner funktionieren.
- Firmware aufspielen: Das Programm warnt, wenn die Firmware für ein anderes Gerät ist. Firmware für die nicht unterstützten SAMD-Chips wird ausgeblendet.
- Firmware aufspielen: Der Klick auf „Im Hintergrund weiter“ geht nicht mehr verloren.
