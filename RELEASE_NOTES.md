## What's new

**Device Manager**
- Network update via the OpenKNX firmware loader: if a device can only be updated through its loader, the Device Manager switches it there itself and then installs the firmware. This requires the device's web console.
- Updating the loader itself: the file is recognized as a loader, and the dialog no longer hangs at "Waiting for restart". The OpenKNX firmware must be installed again afterwards.
- Devices in the loader show the application and version of the installed firmware, if the loader reports them.
- Firmware update over the KNX bus now also for the RP2350 (not yet tested on a real device).
- Files over the KNX bus: downloading no longer aborts with large telegram lengths, and also works with devices that have an older file transfer module (before 0.1.5). Uploads and firmware updates cope better with lost replies and older modules (not yet tested on a device).
- When deleting files on the device, the wait dialog stays until the folder has been read again.
- "This computer" shows the whole computer again when the suite runs locally. With Docker or network access it remains limited to the data folder.

**Editor**
- KNX IP Secure for IP interfaces with mask 0012, e.g. MDT SCN-IP000.03: secure download, switching security off, factory reset and unloading now work. Previously the editor refused the secure download. Checked against ETS6 recordings and a simulated device, not yet on a real device.
- Secure download: if the first key does not match, the editor now tries the other known keys on a new connection each time. Previously the search could end because the device dropped the connection.
- Switching security off on KNX IP Secure devices: the password in the device is now reset to the factory state (empty password).
- Group addresses below functions have the same context menu as in the group address list, including "Read value" and "Write value".
- Del with several selected group addresses in a function only removes them from the function. Previously it deleted them from the project.
- Changing the application program: tunnels keep their password, name, description, comment and group addresses.
- Monitors: the program stays responsive while telegrams are coming in, even when Windows accessibility features are active.

**Editor and Viewer**
- Date and color fields: the text is vertically centered again outside the parameter page.

## Neu in dieser Version

**Gerätemanager**
- Netzwerk-Update über den OpenKNX-Firmware-Loader: Lässt sich ein Gerät nur über seinen Loader aktualisieren, wechselt der Gerätemanager selbst dorthin und spielt dann die Firmware auf. Dafür ist die Webkonsole des Geräts nötig.
- Update des Loaders selbst: Die Datei wird als Loader erkannt, und der Dialog bleibt nicht mehr bei „Warten auf Neustart“ hängen. Die OpenKNX-Firmware muss danach neu aufgespielt werden.
- Geräte im Loader zeigen Applikation und Version der installierten Firmware, wenn der Loader sie meldet.
- Firmware-Update über den KNX-Bus jetzt auch für den RP2350 (am echten Gerät noch nicht geprüft).
- Dateien über den KNX-Bus: Das Herunterladen bricht bei großen Telegrammlängen nicht mehr ab und geht auch mit Geräten, die ein älteres Dateitransfer-Modul haben (vor 0.1.5). Hochladen und Firmware-Update kommen besser mit verlorenen Antworten und älteren Modulen zurecht (am Gerät noch nicht geprüft).
- Beim Löschen von Dateien im Gerät bleibt der Warte-Dialog stehen, bis der Ordner neu gelesen ist.
- „Dieser Rechner“ zeigt wieder den ganzen Rechner, wenn die Suite lokal läuft. Bei Docker oder Zugriff über das Netzwerk bleibt es beim Datenordner.

**Editor**
- KNX IP Secure für IP-Schnittstellen mit Maske 0012, z. B. MDT SCN-IP000.03: Sicheres Laden, Abschalten der Sicherheit, Werksreset und Entladen gehen jetzt. Bisher lehnte der Editor das sichere Laden ab. Geprüft an ETS6-Mitschnitten und einem simulierten Gerät, noch nicht am echten Gerät.
- Sicheres Laden: Passt der erste Schlüssel nicht, probiert der Editor die weiteren bekannten Schlüssel jeweils auf einer neuen Verbindung. Bisher konnte die Suche enden, weil das Gerät die Verbindung trennte.
- Abschalten der Sicherheit bei Geräten mit KNX IP Secure: Das Passwort im Gerät wird jetzt auf den Werkszustand (leeres Passwort) gesetzt.
- Gruppenadressen unter Funktionen haben dasselbe Kontextmenü wie in der Gruppenadressen-Liste, auch „Wert lesen“ und „Wert schreiben“.
- Entf bei mehreren markierten Gruppenadressen einer Funktion entfernt sie nur noch aus der Funktion. Bisher wurden sie aus dem Projekt gelöscht.
- Applikationswechsel: Tunnel behalten Passwort, Name, Beschreibung, Kommentar und Gruppenadressen.
- Monitore: Das Programm bleibt bei laufenden Telegrammen bedienbar, auch wenn Bedienungshilfen von Windows aktiv sind.

**Editor und Viewer**
- Datums- und Farbfelder: Der Text steht außerhalb der Parameterseite wieder mittig.
