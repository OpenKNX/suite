## What's new

**All tools**
- Desktop program: the suite can be opened in a browser from other devices on the network. Turn it on under "Access" in the settings, choose the network cards and set a password. It is off by default. Use it only in protected networks: anyone who signs in has practically full access to the computer, and the connection is not encrypted (http).
- The suite is for local use only and must never be reachable from the internet. SECURITY.md explains how to report security problems confidentially.
- Desktop program: tray icon, if the system supports it. When the last window is closed, the suite asks whether to keep running in the background or quit.
- The start page has its own settings: language, light or dark, version and update, connections.
- Right-click the logo to choose automatic, light or dark and to copy the version.
- With a password (e.g. Docker): new "Stay signed in", valid for up to 30 days without use. With a fixed password you stay signed in after a server restart.
- Settings, KNX master: "Update from internet" updates all existing master files in one go.
- Menus and lists highlight only one entry, whether you use the mouse or the arrow keys.
- Linux: the suite comes as a `.deb` or `.rpm` package instead of an AppImage, and updates can be installed from within the program. Existing AppImages no longer report updates. To switch: install the package, delete the old AppImage file, then delete the old menu entry `~/.local/share/applications/openknx-suite.desktop`. The folder `~/.local/share/OpenKNX/Suite` with your projects and settings stays.

**Editor, Device Manager and Virtual**
- A dot on the server icon shows whether the connection to the suite is up (green) or down (red).

**Editor and Device Manager**
- Your own tunnels are checked on the port you entered, not only on 3671, and also over TCP. "Test connection" now works in the Device Manager too.

**Editor**
- Programming: the group object table is no longer too short for some applications, e.g. MDT DALI Control Pro64 V2.1 and MDT heating actuators.
- Partial programming no longer aborts with a checksum error when a device has changed bytes in its own parameter memory (e.g. MDT AKH-0400.03).
- Partial programming with a different application in the device: the message from the product database is shown.
- Programming an IP device through its own tunnel: if the tunnel address changes while loading, the editor reconnects and starts the download again.
- KNX IP Secure now also for IP interfaces with mask 0012, e.g. MDT SCN-IP000.03.
- Secure download: no abort when the device has a smaller security table for group objects than the application expects. If the first key does not fit, the editor tries the other known keys.
- Group and bus monitor: if the connection is lost, the monitor tries to reconnect for up to 60 seconds.
- Diagnostics: only the most important notice is shown. The notices about tunnel addresses assigned in the project are gone.
- Functions: group addresses have a role, e.g. "Switch" or "Status". "Create function…" creates a function from selected group addresses. Del removes selected group addresses only from the function, no longer from the project.
- Test tool: test elements follow their group address when it is changed, moved or renumbered.
- Changing the application: tunnels keep their password, name, description, comment and group addresses.
- Del in the topology and building tree deletes all selected devices after confirmation. "Read device info" is directly in the device's context menu.

**Editor and Viewer**
- Communication objects: the arrows in the icon now show whether the object is an input, an output or both.
- Devices without an application program (e.g. power supplies) show their product name in the selected language.
- Script buttons on the parameter page: if a script hides linked communication objects, you are asked only once per click. "No" keeps the links.

**Device Manager**
- Network update through the OpenKNX firmware loader: if a device can only be updated through its loader, the Device Manager switches to it by itself. This needs the device's web console. The loader itself can be updated too; the firmware must then be installed again.
- New in the context menu: "Start loader" and "Exit loader".
- Firmware update over the KNX bus now also for the RP2350.
- Files over the KNX bus: downloads no longer abort with large telegram lengths and also work with older file transfer modules.
- New devices on the network appear as soon as they announce themselves, with less network traffic.
- The IP dot no longer stays green when a device is unreachable.
- Tiles show the known hardware even when the device is offline.
- Flashing a different application: the warning names both applications.

**Virtual**
- Navigation bar with back, forward and path in all views, including the monitors and settings.

## Neu in dieser Version

**Alle Werkzeuge**
- Desktop-Programm: Die Suite lässt sich von anderen Geräten im Netzwerk aus im Browser öffnen. Einschalten unter „Zugriff“ in den Einstellungen, Netzwerkkarten wählen und ein Passwort setzen. Standardmäßig ist es aus. Nur in geschützten Netzwerken verwenden: Wer sich anmeldet, hat praktisch Vollzugriff auf den Rechner, und die Verbindung ist nicht verschlüsselt (http).
- Die Suite ist nur für den lokalen Betrieb gedacht und darf nie aus dem Internet erreichbar sein. In der SECURITY.md steht, wie man Sicherheitsprobleme vertraulich meldet.
- Desktop-Programm: Tray-Icon, wenn das System es unterstützt. Beim Schließen des letzten Fensters fragt die Suite, ob sie im Hintergrund weiterlaufen oder beendet werden soll.
- Die Startseite hat eigene Einstellungen: Sprache, hell oder dunkel, Version und Update, Verbindungen.
- Rechtsklick auf das Logo: Automatisch, Hell oder Dunkel wählen und die Version kopieren.
- Mit Passwort (z. B. Docker): neu „Angemeldet bleiben“, gültig bis 30 Tage ohne Nutzung. Mit festem Passwort bleibt man nach einem Neustart des Servers angemeldet.
- Einstellungen, KNX-Master: „Aus Internet aktualisieren“ aktualisiert alle vorhandenen Master auf einmal.
- Menüs und Listen heben nur noch einen Eintrag hervor, egal ob mit Maus oder Pfeiltasten.
- Linux: Die Suite gibt es als `.deb`- oder `.rpm`-Paket statt als AppImage, Updates lassen sich aus dem Programm installieren. Vorhandene AppImages melden keine Updates mehr. Umstieg: Paket installieren, die alte AppImage-Datei löschen, dann den alten Menüeintrag `~/.local/share/applications/openknx-suite.desktop` löschen. Der Ordner `~/.local/share/OpenKNX/Suite` mit Projekten und Einstellungen bleibt.

**Editor, Gerätemanager und Virtual**
- Ein Punkt am Server-Symbol zeigt, ob die Verbindung zur Suite steht (grün) oder nicht (rot).

**Editor und Gerätemanager**
- Eigene Tunnel werden auf dem eingetragenen Port geprüft, nicht nur auf 3671, und auch über TCP. „Verbindung testen“ geht jetzt auch im Gerätemanager.

**Editor**
- Programmieren: Die Gruppenobjekttabelle ist bei einigen Applikationen nicht mehr zu kurz, z. B. MDT DALI Control Pro64 V2.1 und MDT Heizungsaktoren.
- Partielles Programmieren bricht nicht mehr mit einem Prüfsummenfehler ab, wenn ein Gerät Bytes in seinem Parameterspeicher selbst geändert hat (z. B. MDT AKH-0400.03).
- Partielles Programmieren bei anderer Applikation im Gerät: Es erscheint die Meldung aus der Produktdatenbank.
- Programmieren eines IP-Geräts über seinen eigenen Tunnel: Wechselt dabei die Tunneladresse, verbindet sich der Editor neu und lädt noch einmal von vorn.
- KNX IP Secure jetzt auch für IP-Schnittstellen mit Maske 0012, z. B. MDT SCN-IP000.03.
- Sicheres Laden: kein Abbruch mehr, wenn das Gerät eine kleinere Tabelle für die Sicherheit der Gruppenobjekte hat, als die Applikation vorsieht. Passt der erste Schlüssel nicht, probiert der Editor die weiteren bekannten.
- Gruppen- und Busmonitor: Geht die Verbindung verloren, versucht der Monitor bis zu 60 Sekunden lang, sich neu zu verbinden.
- Diagnose: Es steht nur noch der wichtigste Hinweis da. Die Hinweise zu Tunnel-Adressen, die im Projekt vergeben sind, entfallen.
- Funktionen: Gruppenadressen haben eine Rolle, z. B. „Schalten“ oder „Status“. „Funktion erzeugen…“ legt eine Funktion aus markierten Gruppenadressen an. Entf entfernt markierte Gruppenadressen nur noch aus der Funktion, nicht mehr aus dem Projekt.
- Testtool: Die Elemente folgen ihrer Gruppenadresse, wenn sie geändert, verschoben oder umnummeriert wird.
- Applikationswechsel: Tunnel behalten Passwort, Name, Beschreibung, Kommentar und Gruppenadressen.
- Entf im Topologie- und Gebäude-Baum löscht nach Rückfrage alle markierten Geräte. „Geräteinfo abfragen“ steht direkt im Kontextmenü des Geräts.

**Editor und Viewer**
- Kommunikationsobjekte: Die Pfeile im Symbol zeigen jetzt, ob das Objekt Eingang, Ausgang oder beides ist.
- Geräte ohne Applikationsprogramm (z. B. Netzteile) zeigen ihren Produktnamen in der gewählten Sprache.
- Schaltflächen mit Skripten auf der Parameterseite: Blendet ein Skript verknüpfte Kommunikationsobjekte aus, kommt die Rückfrage nur einmal je Klick. „Nein“ behält die Verknüpfungen.

**Gerätemanager**
- Netzwerk-Update über den OpenKNX-Firmware-Loader: Lässt sich ein Gerät nur über seinen Loader aktualisieren, wechselt der Gerätemanager selbst dorthin. Dafür ist die Webkonsole des Geräts nötig. Auch der Loader selbst lässt sich aktualisieren, danach muss die Firmware neu aufgespielt werden.
- Neu im Kontextmenü: „Starte Loader“ und „Beende Loader“.
- Firmware-Update über den KNX-Bus jetzt auch für den RP2350.
- Dateien über den KNX-Bus: Das Herunterladen bricht bei großen Telegrammlängen nicht mehr ab und geht auch mit älteren Dateitransfer-Modulen.
- Neue Geräte im Netzwerk erscheinen, sobald sie sich ankündigen, bei weniger Netzwerkverkehr.
- Der IP-Punkt bleibt nicht mehr grün, wenn ein Gerät nicht erreichbar ist.
- Kacheln zeigen die bekannte Hardware, auch wenn das Gerät offline ist.
- Aufspielen einer anderen Applikation: Die Warnung nennt beide Applikationen.

**Virtual**
- Navigationsleiste mit Zurück, Vor und Pfad in allen Ansichten, auch in den Monitoren und Einstellungen.
