## What's new

**All tools**
- Desktop program: the suite can now be opened from other devices on the network, in the browser. Turn it on under "Access" in the settings of the start page, Editor, Device Manager or Virtual: choose one or more network cards, or all of them, and set your own password. It is off by default. Not yet tested from a second device.
- Only turn on network access in protected networks: anyone who signs in has practically full access to the computer, including its files, and the connection is not encrypted (http).
- The desktop program now has a tray icon if the system supports it.
- When you close the last window, the suite now always asks whether to keep running in the background or quit. Previously it quit without asking.
- The start page has its own settings: language, light or dark, version and update, and connections (tunnels, keyring, maximum APDU length). It now follows the selected language.
- Linux: the suite now comes as a `.deb` or `.rpm` package instead of an AppImage, with a menu entry and icon for each tool. Updates can be installed from within the program; the system asks for the administrator password. Not yet tested on a real Ubuntu or Fedora desktop.
- Existing AppImages no longer report updates. To switch: install the package, delete the old AppImage file, then delete the old menu entry `~/.local/share/applications/openknx-suite.desktop`. The folder `~/.local/share/OpenKNX/Suite` with your projects and settings stays.

**Editor**
- Group and bus monitor: if the connection is lost, the monitor reconnects to the same interface by itself for up to 60 seconds. Loss and reconnection appear as lines between the telegrams.
- Programming while a monitor is running on the same interface: planning the download no longer causes the interface to drop the connection.
- Deleting several entries at once now also works when the editor is opened from another device via `http://`, for example with Docker.

**Device Manager**
- New context menu entries "Start Loader" and "Exit Loader" for devices with the OpenKNX firmware loader. Starting requires the device's web console; exiting requires firmware stored in the loader.
- The IP dot no longer stays green when a device has become unreachable: the Device Manager now checks again by itself. If only the device's web server is not responding, it says so.

## Neu in dieser Version

**Alle Werkzeuge**
- Desktop-Programm: Die Suite lässt sich jetzt von anderen Geräten im Netzwerk aus im Browser öffnen. Eingeschaltet wird das unter „Zugriff“ in den Einstellungen von Startseite, Editor, Gerätemanager oder Virtual: eine, mehrere oder alle Netzwerkkarten wählen und ein eigenes Passwort setzen. Standardmäßig ist es aus. Von einem zweiten Gerät aus noch nicht geprüft.
- Den Netzwerkzugriff nur in geschützten Netzwerken einschalten: Wer sich anmeldet, hat praktisch Vollzugriff auf den Rechner, auch auf seine Dateien, und die Verbindung ist nicht verschlüsselt (http).
- Das Desktop-Programm hat jetzt ein Tray-Icon, wenn das System es unterstützt.
- Beim Schließen des letzten Fensters fragt die Suite jetzt immer, ob sie im Hintergrund weiterlaufen oder beendet werden soll. Bisher endete sie ohne Frage.
- Die Startseite hat eigene Einstellungen: Sprache, hell oder dunkel, Version und Update sowie Verbindungen (Tunnel, Schlüsselbund, maximale APDU-Länge). Sie folgt jetzt der gewählten Sprache.
- Linux: Die Suite gibt es jetzt als `.deb`- oder `.rpm`-Paket statt als AppImage, mit Menüeintrag und Symbol je Werkzeug. Updates lassen sich aus dem Programm installieren, das System fragt dabei nach dem Administratorpasswort. Auf einem echten Ubuntu- oder Fedora-Desktop noch nicht geprüft.
- Vorhandene AppImages melden keine Updates mehr. Umstieg: Paket installieren, die alte AppImage-Datei löschen, dann den alten Menüeintrag `~/.local/share/applications/openknx-suite.desktop` löschen. Der Ordner `~/.local/share/OpenKNX/Suite` mit Projekten und Einstellungen bleibt.

**Editor**
- Gruppen- und Busmonitor: Geht die Verbindung verloren, verbindet sich der Monitor bis zu 60 Sekunden lang selbst neu mit derselben Schnittstelle. Verlust und Wiederkehr stehen als Zeilen zwischen den Telegrammen.
- Programmieren bei laufendem Monitor an derselben Schnittstelle: Die Planung des Ladevorgangs führt nicht mehr dazu, dass die Schnittstelle die Verbindung trennt.
- Mehrere Einträge auf einmal löschen geht jetzt auch, wenn der Editor von einem anderen Gerät über `http://` geöffnet ist, zum Beispiel mit Docker.

**Gerätemanager**
- Neue Einträge im Kontextmenü: „Starte Loader“ und „Beende Loader“ für Geräte mit OpenKNX-Firmware-Loader. Das Starten braucht die Webkonsole des Geräts, das Beenden eine im Loader hinterlegte Firmware.
- Der IP-Punkt bleibt nicht mehr grün, wenn ein Gerät nicht mehr erreichbar ist: Der Gerätemanager prüft jetzt selbst nach. Antwortet nur der Webserver des Geräts nicht, steht das dabei.
