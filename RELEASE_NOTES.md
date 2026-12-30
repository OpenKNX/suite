## What's new

**All tools**
- Menus and lists now highlight only one entry at a time, whether you use the mouse or the arrow keys. In context menus, no submenu stays open by mistake any more.
- Enter and Space in an open menu no longer trigger the button behind it.
- Linux: since the last test version, the suite comes as a `.deb` or `.rpm` package instead of an AppImage. Existing AppImages no longer report updates. To switch: install the package, delete the old AppImage file, then delete the old menu entry `~/.local/share/applications/openknx-suite.desktop`. The folder `~/.local/share/OpenKNX/Suite` with your projects and settings stays.

**Editor**
- Programming an IP device through its own tunnel: if the device changes its tunnel address during the download, the editor now reconnects and downloads once more from the start. Previously the first download was aborted. Not yet confirmed on a real device.
- A restart command that did not reach the device is no longer reported as success.
- KNX IP Secure through the device's own tunnel: turning off security, factory reset and unloading now reconnect after the restart and finish the operation. The editor no longer asks for the tunnel password when turning off security, unless it was restarted in the meantime. So far only tested with simulated devices.
- Buttons with online scripts: the connection to the device is kept alive while a question is open. So far only tested with simulated devices.
- Group and bus monitor: hex values are now shown in upper case.

**Editor and Viewer**
- Buttons with scripts on the parameter page: if a script hides linked group objects, the question now appears while the script is running, and only once per click. "No" keeps the links and undoes the values the script had set up to that point.

**Device Manager**
- New devices on the network appear as soon as they announce themselves. The search also starts again when you open the Device Manager or return to it, and after the computer wakes from sleep.
- Less network traffic: the Device Manager no longer searches every 30 seconds, but at increasing intervals.

## Neu in dieser Version

**Alle Werkzeuge**
- Menüs und Listen heben nur noch einen Eintrag hervor, egal ob mit Maus oder Pfeiltasten. In Kontextmenüs bleibt kein Untermenü mehr versehentlich stehen.
- Enter und Leertaste in einem offenen Menü lösen nicht mehr den Knopf dahinter aus.
- Linux: Seit der letzten Testversion gibt es die Suite als `.deb`- oder `.rpm`-Paket statt als AppImage. Vorhandene AppImages melden keine Updates mehr. Umstieg: Paket installieren, die alte AppImage-Datei löschen, dann den alten Menüeintrag `~/.local/share/applications/openknx-suite.desktop` löschen. Der Ordner `~/.local/share/OpenKNX/Suite` mit Projekten und Einstellungen bleibt.

**Editor**
- Programmieren eines IP-Geräts über seinen eigenen Tunnel: Wechselt das Gerät beim Laden seine Tunneladresse, verbindet sich der Editor jetzt neu und lädt einmal von vorn. Bisher brach das erste Laden ab. An einem echten Gerät noch nicht bestätigt.
- Ein Neustart-Befehl, der das Gerät nicht erreicht hat, wird nicht mehr als Erfolg gemeldet.
- KNX IP Secure über den eigenen Tunnel des Geräts: Sicherheit abschalten, Werksreset und Entladen verbinden sich nach dem Neustart neu und führen den Vorgang zu Ende. Beim Abschalten der Sicherheit fragt der Editor nicht mehr nach dem Tunnelpasswort, außer er wurde zwischendurch neu gestartet. Bisher nur mit simulierten Geräten geprüft.
- Schaltflächen mit Online-Skripten: Die Verbindung zum Gerät bleibt bestehen, während eine Rückfrage offen ist. Bisher nur mit simulierten Geräten geprüft.
- Gruppen- und Busmonitor: Hex-Werte stehen jetzt in Großschrift.

**Editor und Viewer**
- Schaltflächen mit Skripten auf der Parameterseite: Blendet ein Skript verknüpfte Kommunikationsobjekte aus, erscheint die Rückfrage jetzt, während das Skript läuft, und nur einmal je Klick. „Nein“ behält die Verknüpfungen und nimmt die Werte zurück, die das Skript bis dahin gesetzt hatte.

**Gerätemanager**
- Neue Geräte im Netzwerk erscheinen, sobald sie sich ankündigen. Die Suche beginnt außerdem neu, wenn man den Gerätemanager öffnet oder zu ihm zurückkehrt, und nach dem Ruhezustand des Rechners.
- Weniger Netzwerkverkehr: Der Gerätemanager sucht nicht mehr alle 30 Sekunden, sondern in wachsenden Abständen.
