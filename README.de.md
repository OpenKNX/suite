# OpenKNX Suite

[English](README.en.md) · **Deutsch**

Die OpenKNX Suite ist eine Sammlung von Programmen für KNX und OpenKNX-Geräte. Du kannst sie als Programm für deinen Rechner oder als Docker-Image nutzen.

## Was ist drin?

- **OpenKNX Editor** ist eine Alternative zur offiziellen ETS. Hier kannst du KNX-Projekte (`.knxproj`) mit der gewohnten Parameteransicht bearbeiten, Geräte über KNXnet/IP programmieren und den Bus mit der Diagnose prüfen. Der Editor orientiert sich eng an der ETS und speichert deine Projekte kompatibel, sodass du jederzeit zur ETS zurückkehren kannst.
- **OpenKNX Gerätemanager** ist eine Verwaltung für deine OpenKNX-Geräte und wird zukünftig die OpenKNX Toolbox ablösen. Hier kannst du Geräte im Netz und per USB finden, Firmware aufspielen, die Konsole eines Geräts öffnen und über den KNX-Bus die Dateien auf dem Gerät verwalten.
- **OpenKNX Viewer** ist eine Webseite zum Ansehen von KNX-Projekten. Hier kannst du ein Projekt im Browser öffnen und durchsehen, ändern lässt es sich nicht. Die Daten bleiben in deinem Browser. Du findest ihn unter https://tools.openknx.de/viewer/. Er gehört nicht zu den Releases und nicht zum Docker-Image.
- **OpenKNX Virtual** ist ein virtueller KNX-Bus mit simulierten Geräten. Hier kannst du Editor und Gerätemanager ohne echte Hardware ausprobieren. Wir nutzen ihn vor allem für unsere eigenen Tests, für Endanwender ist er wenig interessant.

Editor, Gerätemanager und Virtual gibt es als Programm (App) für Windows, macOS (Apple Silicon) und Linux. Jedes Programm ist ein eigener Download je Plattform.
Für Intel-Macs gibt es kein Programm.

## Windows

Die Programme sind einzelne, portable `.exe`-Dateien. Du musst nichts installieren.

Die Programme sind **nicht signiert**. Windows zeigt deshalb beim ersten Start eine Sicherheitswarnung von Microsoft Defender SmartScreen („Der Computer wurde durch Windows geschützt“). So gibst du ein Programm frei:

1. Klicke in der Meldung auf **Weitere Informationen**.
2. Klicke auf **Trotzdem ausführen**.

Das machst du einmal für jede `.exe`.

## macOS

Die Apps sind **nicht signiert und nicht notarisiert** (nur ad-hoc signiert). Der Gatekeeper von macOS blockiert sie deshalb. Gib jede heruntergeladene App vor dem ersten Start mit einem Befehl frei.

1. Verschiebe die Apps nach `/Applications` (Programme).
2. Öffne das Terminal und gib ein. Der Befehl darf mehrere Apps nennen, nimm nur die, die du hast:

```sh
xattr -dr com.apple.quarantine "/Applications/OpenKNX Editor.app" "/Applications/OpenKNX Devices.app" "/Applications/OpenKNX Virtual.app"
```

Der Befehl entfernt die Quarantäne-Markierung, die macOS beim Download an die Datei hängt. Liegt eine App woanders, passe den Pfad an.

**Lokales Netzwerk erlauben.** macOS fragt nicht selbst nach. Öffne nach dem ersten Start **Systemeinstellungen › Datenschutz & Sicherheit › Lokales Netzwerk** und aktiviere den Schalter neben dem Programm. Ohne diese Berechtigung findet der Editor keine KNX-Schnittstellen und der Gerätemanager keine Geräte.

## Linux

Die Programme sind AppImages.

1. Mach jedes AppImage bei Bedarf ausführbar: `chmod +x <Datei>.AppImage`.
2. Ein AppImage braucht FUSE 2 (`libfuse2`). Ohne FUSE startest du es mit `--appimage-extract-and-run`.
3. Für USB-Geräte musst du Mitglied der Gruppe `dialout` sein (bei Arch, Fedora und openSUSE kann sie `uucp` heißen). Melde dich danach neu an.

## Docker

Das Image `ghcr.io/openknx/suite` enthält Editor und Gerätemanager und optional Virtual (vor allem für unsere eigenen Tests). Alle laufen unter **einem** Port, und du bedienst sie im Browser.
Die Startseite liegt unter `/`, dahinter `/editor/` und `/devices/`, mit `OPENKNX_VIRTUAL=1` auch `/virtual/`. Der Viewer ist nicht im Image, du findest ihn unter [tools.openknx.de/viewer/](https://tools.openknx.de/viewer/).

Das Image ist privat. Vor dem ersten Start meldest du dich mit `docker login ghcr.io` an (Zugriffstoken mit dem Recht `read:packages`). Docker muss in Version 25 oder neuer installiert sein.

### Beispielaufruf

```sh
docker run -d --name openknx-suite --restart unless-stopped --stop-timeout 30 \
  --network host \
  -v openknx-suite-data:/data \
  -e OPENKNX_PASSWORD= \
  ghcr.io/openknx/suite:latest
```

Trag hinter `OPENKNX_PASSWORD=` dein Passwort ein.

Virtual läuft nur, wenn du zusätzlich `-e OPENKNX_VIRTUAL=1` angibst (für den normalen Betrieb brauchst du es nicht). Danach öffnest du `http://<adresse-deines-rechners>:6569/` im Browser. Du meldest dich einmal an, danach fragt kein anderes Programm erneut nach dem Passwort.

### Beispiel: Start mit systemd (Linux-Server)

Auf einem Linux-Server startest du den Container am bequemsten über systemd: Er läuft nach dem Booten von selbst, wird bei einem Absturz neu gestartet, und die Logs liegen im Journal. Das Passwort steht dabei nicht in der Unit, sondern in einer eigenen Datei.

1. Lege `/etc/openknx-suite.env` an und schütze sie (`sudo chmod 600 /etc/openknx-suite.env`):

   ```
   OPENKNX_PASSWORD=
   ```

   Trag hinter `OPENKNX_PASSWORD=` dein Passwort ein.

2. Lege `/etc/systemd/system/openknx-suite.service` an:

   ```ini
   [Unit]
   Description=OpenKNX Suite
   After=docker.service network-online.target
   StartLimitIntervalSec=300
   StartLimitBurst=5
   Requires=docker.service
   Wants=network-online.target

   [Service]
   TimeoutStartSec=0
   ExecStartPre=-/usr/bin/docker rm -f openknx-suite
   ExecStartPre=-/usr/bin/docker pull ghcr.io/openknx/suite:latest
   ExecStart=/usr/bin/docker run --rm --name openknx-suite --network host -v openknx-suite-data:/data --env-file /etc/openknx-suite.env ghcr.io/openknx/suite:latest
   ExecStop=/usr/bin/docker stop -t 30 openknx-suite
   TimeoutStopSec=40
   Restart=always
   RestartSec=5
   RestartPreventExitStatus=2

   [Install]
   WantedBy=multi-user.target
   ```

3. Lade systemd neu und starte den Dienst gleich mit dem Systemstart:

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now openknx-suite
   ```

Die Werte in `/etc/openknx-suite.env` schreibst du ohne Anführungszeichen (`--env-file` gibt sie sonst mit den Anführungszeichen weiter). Das `-` vor dem `docker pull` sorgt dafür, dass der Dienst auch ohne Netz mit dem vorhandenen Image startet; `TimeoutStartSec=0` gibt dem Herunterladen so viel Zeit, wie es braucht. Bei einem Fehler in der Einstellung (der Container beendet sich mit Exit 2, etwa bei fehlendem Passwort oder einem ungültigen Eintrag) startet der Dienst nicht endlos neu; der Grund steht in `journalctl -u openknx-suite`.

Aktualisieren: Jeder Neustart des Dienstes holt eine neue Version, falls es eine gibt: `sudo systemctl restart openknx-suite`. Logs: `journalctl -u openknx-suite -f`. Weitere Einstellungen (siehe unten) trägst du als weitere Zeilen in `/etc/openknx-suite.env` ein. Die Anmeldung bei `ghcr.io` (`docker login`) muss für den Benutzer gelten, unter dem systemd Docker aufruft (meist `root`).

### Wichtig: Host-Netz verwenden

Nutze immer `--network host`. Die Suche nach KNXnet/IP-Schnittstellen, KNX IP Routing und die Gerätesuche per mDNS brauchen Multicast.
Im normalen Bridge-Netz (`-p 6569:6569`) läuft zwar die Oberfläche, aber Multicast erreicht dein echtes Netz nicht. Die automatische Erkennung entfällt dann, im Log steht ein Hinweis darauf.

**Docker Desktop unter Windows und macOS** läuft in einer virtuellen Maschine. Auch der Host-Modus meint dort in der Regel das Netz dieser VM, nicht dein echtes LAN. Multicast und Erkennung funktionieren deshalb meist nicht.
Nutze Docker am besten auf einem Linux-Rechner (Server oder NAS). Das Image gibt es für `linux/amd64` und `linux/arm64`. Unter Windows und macOS nimmst du besser die Programme.

### Passwort

`OPENKNX_PASSWORD` schützt alle Programme mit einer gemeinsamen Anmeldung.

### Einstellungen

Alle Einstellungen laufen über Umgebungsvariablen. Statt `1` gehen auch `true` und `yes`.

| Variable | Wofür | Standard |
|---|---|---|
| `OPENKNX_PORT` | der eine Port für alle Programme | `6569` |
| `OPENKNX_PASSWORD` | Passwort für alle Programme | keins; ohne startet der Container nicht |
| `OPENKNX_VIRTUAL` | `1`: Virtual zusätzlich starten. Virtual ist vor allem für die Entwicklung gedacht; Editor und Gerätemanager laufen immer | aus |
| `OPENKNX_INSECURE` | `1`: ohne Passwort starten, alle Programme offen (nur als bewusste Ausnahme) | aus |
| `OPENKNX_HOST` | optional: IP-Adresse der Netzwerkschnittstelle, an die der Port gebunden wird, z. B. `192.168.1.10` | `0.0.0.0` (alle Schnittstellen) |
| `OPENKNX_ALLOWED_HOSTS` | zusätzliche Hostnamen, mit denen man die Programme aufrufen darf, durch Komma getrennt (IP-Adressen und `localhost` gehen immer) | – |
| `OPENKNX_ALLOWED_PEERS` | Netze in CIDR-Schreibweise, die sich verbinden dürfen, durch Komma getrennt, z. B. `192.168.1.0/24,fd00::/8`; alle anderen bekommen 403 | `0.0.0.0/0,::/0` (jeder) |
| `OPENKNX_ALLOWED_PROXIES` | Adressen oder Netze der Reverse-Proxys vor dem Container, durch Komma getrennt, z. B. `127.0.0.1`; nur von ihnen zählen `X-Forwarded-For` und `X-Forwarded-Proto` | – (kein Proxy) |

Das Passwort ist alles, was du für den Start brauchst.

### Im Alltag

- **Beenden:** `docker stop -t 30 openknx-suite`. Der Editor braucht beim Beenden bis zu rund 26 Sekunden. Gib dem Container deshalb diese Zeit (`--stop-timeout 30` bzw. `docker stop -t 30`, wie in den Beispielen oben).
- **Log ansehen:** `docker logs -f openknx-suite`, mit systemd `journalctl -u openknx-suite -f`
- **Läuft alles?** Der Container prüft sich selbst. In `docker ps` siehst du den Zustand.
- **Aktualisieren:** mit systemd `sudo systemctl restart openknx-suite`, sonst `docker pull ghcr.io/openknx/suite:latest`, den Container mit `docker rm -f openknx-suite` entfernen und den Beispielaufruf wiederholen. Deine Daten im Volume bleiben erhalten. Nach einem Neustart meldest du dich einmal neu an.
- **Sichern:** sichere das Volume `/data` (im Beispiel `openknx-suite-data`).

## Ohne Docker (Node)

Du brauchst Node 24 oder neuer. Hol das Repo und starte die Suite. `npm start` installiert die Abhängigkeiten und baut das Programm beim ersten Start selbst (das dauert einige Minuten):

```sh
git clone https://github.com/openknx/suite.git
cd suite
npm start
```

Die Konsole nennt die Adresse mit einem Token, z. B. `http://127.0.0.1:6569/?token=…`. Ohne weitere Angaben läuft die Suite nur auf deinem Rechner, ohne Passwort, geschützt durch dieses Token. Den Port (`6569`) änderst du mit `OPENKNX_PORT`. Die Daten liegen im Ordner `data/` im Repo.

Für den Zugriff aus dem Netz setzt du dieselben Variablen wie beim Docker-Image (Tabelle unter „Einstellungen“), z. B. `OPENKNX_PASSWORD`. Dann gilt kein Token mehr, sondern das Passwort, und die Suite lauscht auf `OPENKNX_HOST` (Standard `0.0.0.0`):

```sh
OPENKNX_PASSWORD=<passwort> npm start
```

```powershell
$env:OPENKNX_PASSWORD="<passwort>"; npm start
```

Die Adresse ist dann `http://<adresse-deines-rechners>:6569/`.

## Wo liegen meine Daten?

Die Programme speichern alles in einem Datenordner. Unter Windows ist das `%LOCALAPPDATA%\OpenKNX\Suite`, unter macOS `~/Library/Application Support/OpenKNX/Suite`, unter Linux `~/.local/share/OpenKNX/Suite`.
Im Docker-Image ist es das Volume `/data`. Dort bleibt alles erhalten, auch wenn du den Container löschst oder aktualisierst.
Den Aufbau beschreibt [README.Data.de.md](README.Data.de.md).

## Lizenz

Die OpenKNX Suite steht unter der [European Union Public Licence 1.2 (EUPL-1.2)](LICENSE). Du darfst sie frei nutzen, auch gewerblich, verändern und weitergeben. Wer sie verändert weitergibt oder als Dienst anbietet, muss den Quellcode unter derselben Lizenz offenlegen, die Urheberhinweise erhalten und die Änderungen kennzeichnen. Die amtliche deutsche Fassung der Lizenz findest du auf [interoperable-europe.ec.europa.eu](https://interoperable-europe.ec.europa.eu/collection/eupl/eupl-text-eupl-12).

Einen Hinweis zur Entwicklung mit KI findest du in [README.AI.de.md](README.AI.de.md).
