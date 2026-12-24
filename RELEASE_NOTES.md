## What's new

**All tools**
- One keyring for the whole suite: unlock it once and it is open in the Editor, Device Manager and Virtual.
- If the keyring is locked, the program first offers to unlock it and then continues automatically. If a stored login is rejected, it now says whether it came from the project or the keyring.

**Editor**
- Connections: multicast can now be selected even without a KNX IP router, as soon as a KNX IP device responds on that network card.
- "Automatic" picks the better route: devices in 0.0.x via multicast, all others preferably via a tunnel if there is no router.
- Assigning the address with the programming button no longer aborts with an incompatible device message when a different device responds under the old address.
- Partial download: a device that does not respond is now reported as "no response" instead of "up to date".

**Device Manager**
- New: console over the network, without a USB cable, for devices whose firmware includes a web console.
- Device details are now also read over the network automatically for these devices.
- Firmware update: ESP32 files now also show application and version, if included. The program warns if the firmware is meant for a different device and checks the version after the restart.
- After a firmware update, "Load into the editor" always opens the device if it is known in the project. A note appears if the project contains a different application.
- Devices in the bootloader: the loader version is no longer shown as the firmware version.

## Neu in dieser Version

**Alle Werkzeuge**
- Ein Schlüsselbund für die ganze Suite: einmal entsperrt, ist er in Editor, Gerätemanager und Virtual offen.
- Ist der Schlüsselbund gesperrt, bietet das Programm zuerst das Entsperren an und macht danach von selbst weiter. Wird ein gespeicherter Zugang abgelehnt, steht jetzt dabei, ob er aus dem Projekt oder dem Schlüsselbund stammt.

**Editor**
- Verbindungen: Multicast ist auch ohne KNX-IP-Router wählbar, sobald ein KNX-IP-Gerät an der Netzwerkkarte antwortet.
- „Automatisch“ wählt den besseren Weg: Geräte in 0.0.x über Multicast, alle anderen ohne Router bevorzugt über einen Tunnel.
- Adresse per Programmiertaste vergeben: kein Abbruch mehr wegen eines nicht kompatiblen Geräts, wenn unter der alten Adresse ein anderes Gerät antwortet.
- Partielles Programmieren: Ein Gerät, das nicht antwortet, wird jetzt als „keine Antwort“ gemeldet statt als „aktuell“.

**Gerätemanager**
- Neu: Konsole über das Netzwerk, ohne USB-Kabel, für Geräte mit Webkonsole in der Firmware.
- Gerätedetails werden bei diesen Geräten jetzt auch von selbst über das Netzwerk gelesen.
- Firmware aufspielen: Auch ESP32-Dateien zeigen jetzt Applikation und Version, sofern enthalten. Das Programm warnt, wenn die Firmware für ein anderes Gerät ist, und prüft nach dem Neustart die Version.
- Nach dem Aufspielen öffnet „In den Editor laden“ immer das Gerät, wenn es im Projekt bekannt ist. Steht im Projekt eine andere Applikation, erscheint ein Hinweis.
- Geräte im Bootloader: Die Version des Loaders wird nicht mehr als Firmware-Version angezeigt.
