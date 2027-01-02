## What's new

**All tools**
- New: OpenKNX MCP gives AI assistants access to the Editor, Device Manager and Virtual. You choose for each function what an assistant may do, and a log shows every call. MCP is off by default; programming devices has to be allowed separately.
- New: automatic backups to a folder of your choice, e.g. on a network drive or in a cloud folder that is available on your computer. Once a folder and password are set, the suite backs up daily or weekly by itself, and only if something has changed. Backups are encrypted with your password. You choose whether to back up settings only, catalogs and uploads as well, or everything including projects.

**Desktop program**
- New: the suite can start automatically without a window when you log in to your computer (setting on the start page, off by default). Not available for the portable exe.
- New: open additional Editor windows by right-clicking the Editor tile, or the Editor icon in the taskbar (Windows). The tile's menu also lists the open Editor windows.
- Windows: updates now show a progress bar. If you open the suite during the installation, a message tells you that it will start by itself afterwards.
- If a suite is already running, starting the portable exe now shows a message saying so.

**Editor and Device Manager**
- A selected interface is never replaced by another one. Only "Automatic" chooses freely.
- Both tools now share one tunnel per interface instead of each using its own.
- The connection menu shows which connections are active and who is using them. You can edit your own tunnels directly from there.
- Changes to connections and a running programming mode search appear by themselves in all open windows.

**Editor**
- Windows that have a project open read-only show changes immediately, without reloading. If the editing window is closed and only one other window has the project open, that window takes over editing.
- Project overview, catalog and settings pick up changes made in other windows by themselves.
- Project backups can also be copied automatically to the backup folder (without checkpoints).
- Group and bus monitor: names and data types appear by themselves once the project has loaded, also for telegrams already shown.
- The physical address of an interface can now also be viewed and changed via KNX Cloud Connect.
- Fixed: starting online functions and partial downloads could block the server while a connection was open.
- Buttons in the parameter view: if an action removes links to group addresses, a complete list is shown at the end.
- If you select something else while devices are being added, your selection is kept.

**Editor and Viewer**
- Fixed: importing older projects (schema 12 to 14) no longer wrongly reports missing communication objects.
- Parameter view of ETS2/ETS3 applications: content that depends on a parameter that is not present is now hidden, as in the ETS.

## Neu in dieser Version

**Alle Werkzeuge**
- Neu: OpenKNX MCP gibt KI-Assistenten Zugang zu Editor, Gerätemanager und Virtual. Je Funktion legst du fest, was ein Assistent darf, und ein Protokoll zeigt jeden Aufruf. MCP ist anfangs aus; das Programmieren von Geräten muss eigens erlaubt werden.
- Neu: Automatische Backups in einen Ordner deiner Wahl, z. B. auf ein Netzlaufwerk oder in einen Cloud-Ordner, der am Rechner eingebunden ist. Die Suite sichert täglich oder wöchentlich von selbst, sobald Ordner und Passwort eingestellt sind, und nur, wenn sich etwas geändert hat. Die Backups sind mit deinem Passwort verschlüsselt. Wählbar ist, ob nur Einstellungen, auch Kataloge und Uploads oder alles samt Projekten gesichert wird.

**Desktop-Programm**
- Neu: Die Suite kann bei der Anmeldung am Rechner automatisch ohne Fenster starten (Einstellung auf der Startseite, anfangs aus). Bei der portablen exe gibt es das nicht.
- Neu: Weitere Editor-Fenster lassen sich per Rechtsklick auf die Editor-Kachel oder auf das Editor-Symbol in der Taskleiste (Windows) öffnen. Das Menü der Kachel listet auch die offenen Editor-Fenster.
- Windows: Updates zeigen jetzt einen Fortschrittsbalken. Öffnest du die Suite während der Installation, erscheint ein Hinweis, dass sie danach von selbst startet.
- Läuft bereits eine Suite, erscheint beim Start der portablen exe ein entsprechender Hinweis.

**Editor und Gerätemanager**
- Eine gewählte Schnittstelle wird nie durch eine andere ersetzt. Nur „Automatisch“ wählt frei.
- Beide Werkzeuge teilen sich jetzt einen Tunnel je Schnittstelle, statt jeweils einen eigenen zu belegen.
- Das Verbindungsmenü zeigt, welche Verbindungen aktiv sind und wer sie nutzt. Eigene Tunnel lassen sich direkt von dort bearbeiten.
- Änderungen an Verbindungen und eine laufende Programmiermodus-Suche erscheinen in allen offenen Fenstern von selbst.

**Editor**
- Fenster, die ein Projekt nur lesen, zeigen Änderungen sofort, ohne Neuladen. Wird das bearbeitende Fenster geschlossen und hat nur noch ein anderes Fenster das Projekt offen, übernimmt dieses die Bearbeitung.
- Projektübersicht, Katalog und Einstellungen übernehmen Änderungen aus anderen Fenstern von selbst.
- Projektsicherungen können zusätzlich automatisch in den Backup-Ordner kopiert werden (ohne Checkpoints).
- Gruppen- und Busmonitor: Namen und Datentypen erscheinen von selbst, sobald das Projekt geladen ist, auch bei schon angezeigten Telegrammen.
- Die physikalische Adresse einer Schnittstelle lässt sich jetzt auch über KNX Cloud Connect ansehen und ändern.
- Behoben: Der Start von Online-Funktionen und das Teilladen konnten den Server bei offener Verbindung anhalten.
- Schaltflächen in der Parameteransicht: Entfernt eine Aktion Verknüpfungen mit Gruppenadressen, erscheint am Schluss eine vollständige Liste.
- Wählst du etwas anderes aus, während Geräte angelegt werden, bleibt deine Auswahl erhalten.

**Editor und Viewer**
- Behoben: Beim Import älterer Projekte (Schema 12 bis 14) werden Kommunikationsobjekte nicht mehr fälschlich als fehlend gemeldet.
- Parameteransicht von ETS2-/ETS3-Applikationen: Inhalte, die von einem nicht vorhandenen Parameter abhängen, werden jetzt wie in der ETS ausgeblendet.
