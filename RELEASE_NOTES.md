## What's new

**Editor**
- Group addresses: associations work like in ETS6 – drag an association row onto another group address to link it there as well; cut/paste (Ctrl+X/Ctrl+V) moves associations, copy/paste (Ctrl+C/Ctrl+V) adds them, also for multiple selected rows, each as one undo step.
- Linking follows ETS6: prompts for differing main data types ("Datapoint subtypes"), the data type selection only offers types of matching size, mismatching sizes are rejected.
- "Link with…": suggests the next matching group address after the last one linked, focuses the sub group, lets you rename an existing group address while linking, and scrolls the address into view.
- "Add …" for main/middle groups and group addresses opens the same add dialog as paste (rows with count and name, address generation).
- Undo after linking in the group address view jumps to the group address instead of opening the device.
- Catalog tab: button "To project ▾" and context menu "Add to project ›" for the open projects; jumps to the new device afterwards.
- View tabs: × opens a menu "Close project" · "Remove view"; context menu with "Duplicate view".
- Programming: partial download writes only the changed bytes even when the device reports a larger memory area than needed (much faster on e.g. Zennio devices). OpenKNX devices load the group object table differentially.
- Module parameters with a base value (BaseValue) get the correct default per module instance.
- Context help of the previous device is hidden when another application loads.

**Device Manager**
- Settings: "About" card with version and build time.

**Virtual**
- "About" card like in the Editor.

**Editor and Device Manager**
- Reloading the page no longer loses view state or unsaved device changes still in transit.

**All tools**
- Scrollbars appear as a thin line over the content (like Firefox), widen under the mouse and fade out after a few seconds.

## Neu in dieser Version

**Editor**
- Gruppenadressen: Assoziationen wie in der ETS6 – Zeile auf eine andere Gruppenadresse ziehen verknüpft dort zusätzlich; Ausschneiden/Einfügen (Strg+X/Strg+V) verschiebt, Kopieren/Einfügen (Strg+C/Strg+V) verknüpft zusätzlich, auch mit Mehrfachauswahl, jeweils ein Rückgängig-Schritt.
- Verknüpfen wie die ETS6: Rückfrage bei anderem Hauptdatentyp („Datenpunktsubtypen“), die Datentyp-Auswahl bietet nur Typen passender Größe, unpassende Größen werden abgelehnt.
- „Verbinden mit…“: schlägt die nächste passende Gruppenadresse hinter der zuletzt verbundenen vor, Fokus auf der Untergruppe, Name einer vorhandenen Gruppenadresse beim Verbinden änderbar, Adresse wird mittig eingeblendet.
- „… hinzufügen“ für Haupt-/Mittelgruppen und Gruppenadressen öffnet denselben Hinzufügen-Dialog wie das Einfügen (Reihen mit Anzahl und Name, Adressen erzeugen).
- Rückgängig nach dem Verknüpfen springt in der GA-Ansicht zur Gruppenadresse, statt das Gerät zu öffnen.
- Katalog-Reiter: Knopf „Zum Projekt ▾“ und Kontextmenü „Zum Projekt hinzufügen ›“ für die geöffneten Projekte, danach Sprung zum neuen Gerät.
- Ansichts-Reiter: × öffnet ein Menü „Projekt schließen“ · „Ansicht entfernen“, Kontextmenü mit „Ansicht duplizieren“.
- Programmieren: Teilladen schreibt nur die geänderten Bytes, auch wenn das Gerät einen größeren Speicherbereich meldet (deutlich schneller, z. B. bei Zennio-Geräten). OpenKNX-Geräte laden die KO-Tabelle differenziell.
- Modul-Parameter mit Basiswert (BaseValue) erhalten je Modulinstanz den richtigen Standardwert.
- Beim Laden einer anderen Applikation wird die Kontexthilfe des vorigen Geräts ausgeblendet.

**Gerätemanager**
- Einstellungen: Karte „Über“ mit Version und Build-Zeit.

**Virtual**
- Karte „Über“ wie im Editor.

**Editor und Gerätemanager**
- Neuladen der Seite verliert keinen Ansichtszustand und keine Geräteänderungen mehr, die gerade noch gespeichert werden.

**Alle Werkzeuge**
- Scrollbalken erscheinen als dünne Linie über dem Inhalt (wie in Firefox), werden unter der Maus breiter und blenden nach einigen Sekunden aus.
