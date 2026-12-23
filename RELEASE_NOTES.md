## What's new

**All tools**
- Dark mode: follows the operating system by default and can be changed in the settings under "Appearance".

**Editor**
- Secure download: no longer aborts on devices without a security IA table if that table would be empty (e.g. MDT SCN-IP100.03).
- Telegram log: keys and password hashes of KNX IP Secure devices are now redacted. Older logs may contain them in plain text, so please do not share those.

**Device Manager**
- New "Bus Scan": finds the OpenKNX devices of a line over the KNX bus and shows them under "Found".
- Firmware update over the network also works via an IP address you entered, even if the device is not detected.
- Firmware update over KNX is also available for devices under "Manual" with only a physical address.
- The firmware dialog shows all firmware files of a package. Unsuitable ones are grayed out, with the reason.
- "Found" and "Manual" only show project data if the KNX serial number matches.

## Neu in dieser Version

**Alle Werkzeuge**
- Dark Mode: folgt standardmäßig dem Betriebssystem, umstellbar in den Einstellungen unter „Darstellung“.

**Editor**
- Sicheres Laden: bricht bei Geräten ohne Security-IA-Tabelle nicht mehr ab, wenn diese Tabelle leer wäre (z. B. MDT SCN-IP100.03).
- Telegramm-Protokoll: Schlüssel und Passwort-Hashes von KNX-IP-Secure-Geräten werden jetzt geschwärzt. Ältere Protokolle können sie im Klartext enthalten, bitte nicht weitergeben.

**Gerätemanager**
- Neu „Bus-Scan“: findet die OpenKNX-Geräte einer Linie über den KNX-Bus und zeigt sie unter „Gefunden“.
- Firmware über das Netzwerk geht auch über eine eingetragene IP-Adresse, selbst wenn das Gerät nicht erkannt wird.
- Firmware über KNX geht auch bei Geräten unter „Manuell“, von denen nur die Physikalische Adresse bekannt ist.
- Der Firmware-Dialog zeigt alle Firmwares eines Pakets. Unpassende sind ausgegraut, mit Grund.
- „Gefunden“ und „Manuell“ zeigen Projektdaten nur noch bei gleicher KNX-Seriennummer.
