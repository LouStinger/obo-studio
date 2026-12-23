# OBO-Studio

Schreibwerkzeug im Browser für ein Buchprojekt: Zeitleiste, Grundregeln, Drehbuch, Bilderbibliothek. Reines HTML, CSS und JavaScript, kein Build, kein Framework, kein eigener Server. Ausgeliefert über GitHub Pages vom Zweig `main`.

**Antworte immer auf Deutsch.** Der Nutzer ist Gestalter, kein Programmierer: kurz erklären, was sich für ihn ändert, nicht wie der Code aussieht.

## Dieses Repository ist öffentlich

- Hier liegt nur Programmcode. **Nichts aus der Geschichte gehört hierher**: keine Figurennamen, keine Titel, keine Textbeispiele, auch nicht in Kommentaren, Tests oder Commit-Nachrichten.
- Die Inhalte liegen im privaten Repository `LouStinger/OBO`. Die Seite holt sie nach der Anmeldung mit einem persönlichen Zugangsschlüssel direkt über die GitHub-Schnittstelle. Den Werktitel liest sie erst dann aus dem Text.
- Keine Schlüssel, Tokens oder persönlichen Daten in den Code. Den Zugangsschlüssel erzeugt und trägt der Nutzer selbst ein.

## Aufbau

- `index.html`, `studio.css`: Seite und Gestaltung.
- `kern.js`: Lager (GitHub-Schnittstelle), Anmeldung, Laden, Speichern, Konflikte, Rückgängig, Seitenwechsel, eigene Dialoge (`OBO.frage`).
- `bilder.js`: Bilder verkleinern und hochladen, Großansicht, Auswahlfenster, Bibliothek.
- `zeitachse.js`: Zeitleiste (Zeitachse oben, Kapitelspalten mit Bausteinen darunter), Kapitel und Bausteine bearbeiten.
- `text.js`: Grundregeln und Drehbuch, absatzweise bearbeiten.
- `online.json`: wo die Inhalte liegen (Besitzer, Repository, Zweig, Pfade).
- `test/attrappe.py`: nachgebautes GitHub zum Testen.

Die Dateiformen, auf die der Code baut (Kapitelkopf, Bausteinzeilen, Drehbuch-Überschriften, Bildmarken), stehen in der `CLAUDE.md` des Inhalts-Repositorys und in den Kommentaren am Kopf von `zeitachse.js` und `text.js`.

## Regeln für Änderungen

- Jede Änderung im Studio schreibt in die Texte des Nutzers. Im Zweifel lieber nichts schreiben als etwas Falsches: Zeilen, die der Code nicht versteht, unverändert durchreichen.
- Alles, was der Nutzer tut, muss sich mit „Rückgängig“ zurückholen lassen (`OBO.merken()` vor der Änderung). Ausnahme sind gelöschte Bilddateien; davor wird gefragt.
- Schreibvorgänge laufen nacheinander über `lager.reihe`. Bilder gehen als ein Commit über die Git-Data-Schnittstelle, mit Abstand zwischen den Dateien (GitHub bremst ab etwa 80 neuen Dateien je Minute).
- Kein `confirm()` oder `alert()`, immer `OBO.frage` und `OBO.melde`.
- Beschriftungen auf Deutsch, knapp, ohne Fachwörter.
- Gestaltung: ruhig, typografisch, hell. Vorhandene Farben und Abstände aus `studio.css` verwenden.

## Testen

Ohne echten Schlüssel lässt sich nur am nachgebauten GitHub testen:

`python3 test/attrappe.py <Ordner mit diesem Code> <Ordner mit einer Kopie der Inhalte> 4627`

Dann `http://localhost:4627` öffnen. Der Testschlüssel steht in `test/attrappe.py`. Die Attrappe arbeitet nur im Speicher, ein Neustart setzt alles zurück. `node --check <datei>.js` vor jedem Commit.

Was nur am echten GitHub auffällt (Bremsen, Verzögerung nach dem Schreiben), kann die Attrappe nicht zeigen. Das im Abschluss dazusagen.

## Veröffentlichen

Push auf `main`, GitHub Pages baut in etwa einer Minute neu. Danach dem Nutzer sagen: Seite einmal neu laden.
