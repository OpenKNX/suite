## What's new

**All tools**
- Dark mode: follows the operating system by default and can be changed in the settings under "Appearance".
- One keyring for the whole suite: unlock it once and it is open in the Editor, Device Manager and Virtual.
- If the keyring is locked, the program first offers to unlock it and then continues automatically. If a stored login is rejected, it now says whether it came from the project or the keyring.

**Editor**
- New "Restore Device": brings back a single device from a checkpoint or backup without resetting the whole project.
- "Symbols" tab now also for the MDT push button Smart 55/63.
- Connections: multicast can now be selected even without a KNX IP router, as soon as a KNX IP device responds on that network card.
- "Automatic" picks the better route: devices in 0.0.x via multicast, all others preferably via a tunnel if there is no router.
- Secure download: no longer aborts on devices without a security IA table if that table would be empty (e.g. MDT SCN-IP100.03).
- Partial download: a device that does not respond is now reported as "no response" instead of "up to date".
- Assigning the address with the programming button no longer aborts with an incompatible device message when a different device responds under the old address.
- Switching off device security no longer fails if the device does not respond to the reset.
- Telegram log: keys and password hashes of KNX IP Secure devices are now redacted. Older logs may contain them in plain text, so please do not share those.
- Device info: the card under operations shows connection and progress even without an open window.
- Online buttons in the parameters work again when the suite runs with a password (e.g. Docker).
- Tables: the selected row is kept while the view is still loading.

**Device Manager**
- New "Bus Scan": finds the OpenKNX devices of a line over the KNX bus and shows them under "Found".
- New: console over the network, without a USB cable, for devices whose firmware includes a web console. Device details are also read this way automatically.
- Product databases (.knxprod) can be added from the catalog directly to the editor catalog.
- Firmware update over the network also works via an IP address you entered, and over KNX for devices with only a physical address.
- The firmware dialog shows all firmware files of a package. Unsuitable ones are grayed out, with the reason.
- The program warns if the firmware is meant for a different device. ESP32 files now also show application and version, if included.
- After a firmware update, "Load into the editor" adds the matching application to the editor catalog. If the device is known in the project, it opens there and is updated if the application matches.
- Imported release zips bring their own details, such as version and device names. Older zips with an extra top-level folder also work.
- "Found" and "Manual" only show project data if the KNX serial number matches.
- Devices in the bootloader: the loader version is no longer shown as the firmware version.

## Neu in dieser Version

**Alle Werkzeuge**
- Dark Mode: folgt standardmäßig dem Betriebssystem, umstellbar in den Einstellungen unter „Darstellung“.
- Ein Schlüsselbund für die ganze Suite: einmal entsperrt, ist er in Editor, Gerätemanager und Virtual offen.
- Ist der Schlüsselbund gesperrt, bietet das Programm zuerst das Entsperren an und macht danach von selbst weiter. Wird ein gespeicherter Zugang abgelehnt, steht jetzt dabei, ob er aus dem Projekt oder dem Schlüsselbund stammt.

**Editor**
- Neu „Gerät zurückholen“: holt ein einzelnes Gerät aus einem Checkpoint oder einer Sicherung zurück, ohne das ganze Projekt zurückzusetzen.
- Reiter „Symbole“ jetzt auch für den MDT Taster Smart 55/63.
- Verbindungen: Multicast ist auch ohne KNX-IP-Router wählbar, sobald ein KNX-IP-Gerät an der Netzwerkkarte antwortet.
- „Automatisch“ wählt den besseren Weg: Geräte in 0.0.x über Multicast, alle anderen ohne Router bevorzugt über einen Tunnel.
- Sicheres Laden: bricht bei Geräten ohne Security-IA-Tabelle nicht mehr ab, wenn diese Tabelle leer wäre (z. B. MDT SCN-IP100.03).
- Partielles Programmieren: Ein Gerät, das nicht antwortet, wird jetzt als „keine Antwort“ gemeldet statt als „aktuell“.
- Adresse per Programmiertaste vergeben: kein Abbruch mehr wegen eines nicht kompatiblen Geräts, wenn unter der alten Adresse ein anderes Gerät antwortet.
- Gerätesicherheit ausschalten scheitert nicht mehr, wenn das Gerät nicht auf das Zurücksetzen antwortet.
- Telegramm-Protokoll: Schlüssel und Passwort-Hashes von KNX-IP-Secure-Geräten werden jetzt geschwärzt. Ältere Protokolle können sie im Klartext enthalten, bitte nicht weitergeben.
- Geräteinfo: Die Karte in den Operationen zeigt Verbindung und Fortschritt auch ohne geöffnetes Fenster.
- Online-Schaltflächen in den Parametern funktionieren wieder, wenn die Suite mit Passwort läuft (z. B. Docker).
- Tabellen: Die gewählte Zeile bleibt erhalten, während die Ansicht noch lädt.

**Gerätemanager**
- Neu „Bus-Scan“: findet die OpenKNX-Geräte einer Linie über den KNX-Bus und zeigt sie unter „Gefunden“.
- Neu: Konsole über das Netzwerk, ohne USB-Kabel, für Geräte mit Webkonsole in der Firmware. Auch Gerätedetails werden so von selbst gelesen.
- Produktdatenbanken (.knxprod) lassen sich aus dem Katalog direkt in den Katalog des Editors übernehmen.
- Firmware über das Netzwerk geht auch über eine eingetragene IP-Adresse, über KNX auch bei Geräten, von denen nur die Physikalische Adresse bekannt ist.
- Der Firmware-Dialog zeigt alle Firmwares eines Pakets. Unpassende sind ausgegraut, mit Grund.
- Das Programm warnt, wenn die Firmware für ein anderes Gerät ist. Auch ESP32-Dateien zeigen jetzt Applikation und Version, sofern enthalten.
- Nach dem Aufspielen übernimmt „In den Editor laden“ die passende Applikation in den Katalog des Editors. Ist das Gerät im Projekt bekannt, öffnet es sich dort und wird bei gleicher Applikation mit aktualisiert.
- Importierte Release-Zips bringen ihre Angaben selbst mit, z. B. Version und Gerätenamen. Auch ältere Zips mit zusätzlichem Oberordner funktionieren.
- „Gefunden“ und „Manuell“ zeigen Projektdaten nur noch bei gleicher KNX-Seriennummer.
- Geräte im Bootloader: Die Version des Loaders wird nicht mehr als Firmware-Version angezeigt.
