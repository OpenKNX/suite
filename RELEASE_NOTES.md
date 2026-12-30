## What's new

**All tools**
- Security: without a password, the suite can only be opened via localhost, IP addresses and local names (e.g. `nas`, `nas.local`, `knx.fritz.box`). Other names work once they are listed in `OPENKNX_ALLOWED_HOSTS`. With a password nothing changes.
- Security: all tools now send the same protective headers and cannot be embedded in other web pages.

**Editor and Device Manager**
- Your own tunnels can now point to your own computer (127.x).

**Device Manager and Virtual**
- Security: the password check now covers every spelling of an address.

**Editor**
- KNX Secure: a secured request now only accepts a secured answer. Unsecured answers from another device no longer count as a value or confirmation.
- Secure download: if two devices share the same address, this is detected before security settings are written to the device.
- Keyring: a `.knxkeys` file with a wrong or missing signature is rejected with its own message. If a file contains no authentication code, the stored one is kept.
- KNX IP Secure: the tunnel also uses the authentication code of the management access of the same interface to verify it.
- Export: short connection problems no longer abort the export, and an interrupted download is repeated once. If it still fails, the message states the reason, e.g. that the server was restarted.

## Neu in dieser Version

**Alle Werkzeuge**
- Sicherheit: Ohne Passwort lässt sich die Suite nur noch über localhost, IP-Adressen und lokale Namen öffnen (z. B. `nas`, `nas.local`, `knx.fritz.box`). Andere Namen gehen, wenn sie in `OPENKNX_ALLOWED_HOSTS` stehen. Mit Passwort ändert sich nichts.
- Sicherheit: Alle Werkzeuge senden jetzt dieselben Schutz-Kopfzeilen und lassen sich nicht in fremde Webseiten einbetten.

**Editor und Gerätemanager**
- Eigene Tunnel dürfen jetzt auf den eigenen Rechner zeigen (127.x).

**Gerätemanager und Virtual**
- Sicherheit: Die Passwortprüfung erfasst jetzt jede Schreibweise einer Adresse.

**Editor**
- KNX Secure: Auf eine gesicherte Anfrage zählt nur noch eine gesicherte Antwort. Ungesicherte Antworten eines anderen Geräts gelten nicht mehr als Wert oder Bestätigung.
- Sicheres Laden: Haben zwei Geräte dieselbe Adresse, wird das erkannt, bevor Sicherheitseinstellungen ins Gerät geschrieben werden.
- Schlüsselbund: Eine `.knxkeys` mit falscher oder fehlender Signatur wird mit eigener Meldung abgelehnt. Enthält eine Datei keinen Authentifizierungscode, bleibt der gespeicherte erhalten.
- KNX IP Secure: Der Tunnel prüft die Schnittstelle auch mit dem Authentifizierungscode des Verwaltungs-Zugangs derselben Schnittstelle.
- Export: Kurze Verbindungsstörungen brechen den Export nicht mehr ab, und ein unterbrochener Download wird einmal wiederholt. Scheitert er trotzdem, nennt die Meldung den Grund, z. B. einen Neustart des Servers.
