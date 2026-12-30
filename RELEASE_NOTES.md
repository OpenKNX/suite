## What's new

**Editor**
- Partial programming no longer aborts with "The checksum of the device does not match the written parameters" when a device has changed bytes in its own parameter memory. The editor now stores the checksum the device reports, just like ETS6. This was reported for the MDT heating actuator AKH-0400.03 and can affect other devices too. So far only tested with simulated devices. If an earlier attempt was aborted, the application in the device is unloaded: program it completely once, after that partial programming should work.

**Device Manager**
- Flashing a single firmware file that contains a different application: the warning now names both applications, and the summary at the end shows the new name instead of the old one.

**All tools**
- Settings, KNX master: "Update from internet" updates all existing master files in one go. If some of them fail, the others continue and one message lists the errors at the end.
- Settings: a globe next to the title marks cards that apply to more than one tool.
- Security: updated components for downloading program updates; redirects are now limited and checked.
- The suite is for local use only and must never be reachable from the internet. SECURITY.md now explains how to report security problems confidentially.
- Linux: the suite comes as a `.deb` or `.rpm` package instead of an AppImage. Existing AppImages no longer report updates. To switch: install the package, delete the old AppImage file, then delete the old menu entry `~/.local/share/applications/openknx-suite.desktop`. The folder `~/.local/share/OpenKNX/Suite` with your projects and settings stays.

## Neu in dieser Version

**Editor**
- Partielles Programmieren bricht nicht mehr mit „Die Prüfsumme des Geräts passt nicht zu den geschriebenen Parametern“ ab, wenn ein Gerät Bytes in seinem Parameterspeicher selbst geändert hat. Der Editor merkt sich jetzt wie die ETS6 die Prüfsumme, die das Gerät meldet. Gemeldet wurde das beim MDT-Heizungsaktor AKH-0400.03, es kann auch andere Geräte betreffen. Bisher nur mit simulierten Geräten geprüft. Ist ein früherer Versuch abgebrochen, ist die Applikation im Gerät entladen: einmal vollständig programmieren, danach sollte das partielle Programmieren funktionieren.

**Gerätemanager**
- Aufspielen einer einzelnen Firmware-Datei mit einer anderen Applikation: Die Warnung nennt jetzt beide Applikationen, und der Abschluss zeigt den neuen Namen statt des alten.

**Alle Werkzeuge**
- Einstellungen, KNX-Master: „Aus Internet aktualisieren“ aktualisiert alle vorhandenen Master auf einmal. Scheitern einzelne, laufen die übrigen weiter, und am Ende nennt eine Meldung die Fehler.
- Einstellungen: Eine Weltkugel neben dem Titel kennzeichnet Karten, die für mehr als ein Werkzeug gelten.
- Sicherheit: Bausteine zum Laden von Programm-Updates aktualisiert; Weiterleitungen werden jetzt begrenzt und geprüft.
- Die Suite ist nur für den lokalen Betrieb gedacht und darf nie aus dem Internet erreichbar sein. In der SECURITY.md steht jetzt, wie man Sicherheitsprobleme vertraulich meldet.
- Linux: Die Suite gibt es als `.deb`- oder `.rpm`-Paket statt als AppImage. Vorhandene AppImages melden keine Updates mehr. Umstieg: Paket installieren, die alte AppImage-Datei löschen, dann den alten Menüeintrag `~/.local/share/applications/openknx-suite.desktop` löschen. Der Ordner `~/.local/share/OpenKNX/Suite` mit Projekten und Einstellungen bleibt.
