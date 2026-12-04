## What's new

**Editor**
- KNX Cloud Connect:
  - Diagnostics now also works over the cloud: group and bus monitor, line scan and the device page offer the cloud devices of the selected project as a connection.
  - Access tokens are supported: if the cloud service asks for one, a dialog asks for it. The token is only kept in the server's memory and is gone after a restart.
  - A connection stays the same until the operation or monitor has finished. Programming via the cloud continues when the gateway restarts.
- Programming:
  - Fixed a case where a parameter changed to 0 (or the memory's fill value) was not written to the device.
  - Full downloads send less data, and restarting a device takes up to 2 seconds less.
  - Programming the individual address of an IP device also writes its IP configuration, like ETS6. Afterwards "Adr" and "Cfg" are set like in ETS6.
  - Unloading the individual address or a factory reset also resets "Adr" and "Cfg", like ETS6. The serial number stays in the project.
  - After a full download, the editor waits for an IP device to restart before it reads the assigned IP address.
- Group address field: space, "/" and Tab now all move to the next part. Typing "5/0/3" no longer gives a wrong address.
- Group monitor: the group address field turns red for invalid addresses and orange for addresses that are not in the project.
- Diagnostics: if a monitor cannot be started, every click on "Start" shows the error again. A remembered selection of a deleted project becomes "No project" instead of showing an error.
- Opening a project that has to be prepared first shows the progress in the project's own tab, also in other open windows. The properties panel shows the project details in the meantime.

**Editor and Viewer**
- Changing the application of a device is now a step-by-step dialog: pre-check, result, apply, load. You choose between "Data transfer" (recommended for upgrades) and "Default settings". "Default settings" resets parameters and group object settings and removes all links of the device. Downgrades are clearly marked as not intended.
- Changing the application no longer fails for applications whose scripts write log messages (e.g. OpenKNX RoomController 5.7).
- Simple tables now look and sort like all other tables. The memory view keeps its sort order.

**Device Manager**
- The tooltip and properties of a project device show its location in the building, one line per level. The search also finds rooms.
- All toolbar buttons stay reachable in narrow windows.
- A firmware update over the bus continues after transfer errors. The console shows the cause of failed packets.

**All tools**
- Search field: the down arrow key also opens the history from the buttons next to the field.

## Neu in dieser Version

**Editor**
- KNX Cloud Connect:
  - Die Diagnose geht jetzt auch über die Cloud: Gruppen- und Busmonitor, Linien-Scan und die Geräteseite bieten die Cloud-Geräte des gewählten Projekts als Verbindung an.
  - Zugangs-Token werden unterstützt: verlangt der Cloud-Dienst eines, fragt ein Dialog danach. Das Token liegt nur im Arbeitsspeicher des Servers und ist nach einem Neustart weg.
  - Eine Verbindung bleibt fest, bis die Operation oder der Monitor beendet ist. Das Programmieren über die Cloud läuft weiter, wenn das Gateway neu startet.
- Programmieren:
  - Fehler behoben, durch den ein auf 0 (oder den Füllwert des Speichers) geänderter Parameter in manchen Fällen nicht ins Gerät geschrieben wurde.
  - Vollständiges Laden überträgt weniger Daten, der Neustart eines Geräts dauert bis zu 2 Sekunden kürzer.
  - Beim Programmieren der physikalischen Adresse eines IP-Geräts wird wie in der ETS6 auch seine IP-Konfiguration geschrieben. Danach sind „Adr“ und „Cfg“ wie in der ETS6 gesetzt.
  - Entladen der physikalischen Adresse und Werksreset nehmen wie in der ETS6 auch „Adr“ und „Cfg“ zurück. Die Seriennummer bleibt im Projekt.
  - Nach dem vollständigen Laden wartet der Editor den Neustart eines IP-Geräts ab, bevor er die zugewiesene IP-Adresse liest.
- Gruppenadress-Feld: Leerzeichen, „/“ und Tab springen jetzt alle zum nächsten Teil. Die Eingabe „5/0/3“ ergibt keine falsche Adresse mehr.
- Gruppenmonitor: das Gruppenadress-Feld wird bei ungültigen Adressen rot und bei Adressen, die nicht im Projekt stehen, orange.
- Diagnose: lässt sich ein Monitor nicht starten, zeigt jeder Klick auf „Start“ den Fehler erneut. Eine gemerkte Wahl eines gelöschten Projekts wird „Kein Projekt“ statt einer Fehlermeldung.
- Muss ein Projekt beim Öffnen erst vorbereitet werden, zeigt der Reiter des Projekts den Fortschritt, auch in anderen offenen Fenstern. Das Eigenschaften-Panel zeigt in der Zeit die Projektdetails.

**Editor und Viewer**
- Der Applikationswechsel ist jetzt ein Schrittdialog: Vorabprüfung, Ergebnis, Übernehmen, Laden. Man wählt zwischen „Datenübernahme“ (bei Upgrades empfohlen) und „Standardeinstellung“. „Standardeinstellung“ setzt Parameter und KO-Einstellungen zurück und entfernt alle Verknüpfungen des Geräts. Downgrades sind deutlich als nicht vorgesehen gekennzeichnet.
- Der Applikationswechsel scheitert nicht mehr an Applikationen, deren Skripte Log-Ausgaben schreiben (z. B. OpenKNX RaumController 5.7).
- Einfache Tabellen sehen jetzt aus und sortieren wie alle anderen Tabellen. Die Speicheransicht behält ihre Sortierung.

**Gerätemanager**
- Tooltip und Eigenschaften eines Projektgeräts zeigen seinen Ort im Gebäude, eine Zeile je Ebene. Die Suche findet auch Räume.
- Alle Knöpfe der Werkzeugleiste bleiben in schmalen Fenstern erreichbar.
- Das Firmware-Update über den Bus setzt nach Übertragungsfehlern fort. Die Konsole nennt die Ursache fehlgeschlagener Pakete.

**Alle Werkzeuge**
- Suchfeld: Pfeil runter öffnet den Verlauf auch von den Knöpfen neben dem Feld aus.
