# Security Policy

[English](#english) · [Deutsch](#deutsch)

## English

### Reporting a vulnerability
Please do not open a public issue for security problems.
Report them confidentially: https://github.com/OpenKNX/suite/security/advisories/new

Reports in English or German are welcome. Please include:
- affected program (Editor, Viewer, Virtual, Device Manager) and version
- how it is run (Docker, desktop, `npm start`)
- steps to reproduce and the expected impact

Please remove personal data, passwords and KNX keys from project files, logs and screenshots.

### What happens next
- Confirmation of receipt
- Assessment, with questions in the confidential report if needed
- Fix in a new release, then publication of the advisory

Please keep the details confidential until a fix is available.
This is a volunteer project; there is no bug bounty.

### Supported versions
Only the latest release receives security fixes.

### Scope
Considered a vulnerability, for example:
- bypassing the password protection
- access to projects, keys or files without permission
- code execution through crafted project or product files

Not considered a vulnerability:
- access without a password when started with `--insecure` or in development mode
- the lack of protection of KNX installations without KNX Secure

### Local use only
The OpenKNX Suite is a local project. It must never be reachable from the internet.

## Deutsch

### Sicherheitslücke melden
Bitte für Sicherheitsprobleme kein öffentliches Issue anlegen.
Vertraulich melden: https://github.com/OpenKNX/suite/security/advisories/new

Meldungen sind auf Deutsch oder Englisch willkommen. Hilfreich sind:
- betroffenes Programm (Editor, Viewer, Virtual, Gerätemanager) und Version
- Art des Betriebs (Docker, Desktop, `npm start`)
- Schritte zum Nachstellen und erwartete Auswirkung

Bitte persönliche Daten, Passwörter und KNX-Schlüssel aus Projektdateien, Protokollen und Screenshots entfernen.

### Wie es weitergeht
- Eingangsbestätigung
- Bewertung, Rückfragen bei Bedarf in der vertraulichen Meldung
- Korrektur in einem neuen Release, danach Veröffentlichung der Sicherheitsmeldung

Bitte die Details vertraulich behandeln, bis eine Korrektur verfügbar ist.
Dies ist ein ehrenamtliches Projekt, Prämien gibt es nicht.

### Unterstützte Versionen
Sicherheitskorrekturen gibt es nur für das neueste Release.

### Geltungsbereich
Als Sicherheitslücke zählt zum Beispiel:
- Umgehen des Passwortschutzes
- Zugriff auf Projekte, Schlüssel oder Dateien ohne Berechtigung
- Ausführen von Code durch präparierte Projekt- oder Produktdateien

Nicht als Sicherheitslücke zählt:
- Zugriff ohne Passwort beim Start mit `--insecure` oder im Entwicklungsmodus
- fehlender Schutz von KNX-Anlagen ohne KNX Secure

### Nur für den lokalen Betrieb
Die OpenKNX Suite ist ein lokales Projekt. Sie darf niemals aus dem Internet erreichbar sein.
