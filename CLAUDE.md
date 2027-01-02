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
- `zeitachse.js`: Zeitleiste (Zeitachse oben, darunter je Kapitel ein Block nur mit Überschrift). Klick öffnet das Kapitel im Drehbuch, „Ändern“ die Angaben zum Kapitel. Unterpunkte im Abriss zeigt sie bewusst nicht, reicht sie aber unverändert durch.
- `text.js`: Grundregeln, absatzweise bearbeiten. In der Figurentabelle (erste Spalte „Figur“) hat jede Zeile ein Vorschaubild; ein Klick öffnet die Großansicht und blättert durch alle Figuren mit Bild.
- `drehbuch.js`: Drehbuch, alles in einem Schreibfenster (`contenteditable`, ein Feld je Kapitel). Unberührte Absätze gehen Zeichen für Zeichen unverändert zurück in die Datei. Fetter Name mit Doppelpunkt und die Rede in Anführungszeichen erscheinen violett (`faerbeRede`): nur Anzeige, nichts davon steht in der Datei. Neue Browser färben über CSS Custom Highlight, ältere (iPad vor 17.2) über eine Farbfläche je Kapitel (`legeFolie`). Farben, die der Nutzer selbst setzt, stehen als `<rot>…</rot>` in der Datei (`OBO.FARBEN` in `kern.js`) und haben Vorrang vor dem Violett der Rede. `violett` ist derselbe Farbton wie dort (`::highlight(rede)` und `.folie` in `studio.css`): immer gemeinsam ändern. Bei Änderungen beide Wege testen, den zweiten mit entferntem `window.Highlight`.
- `online.json`: wo die Inhalte liegen (Besitzer, Repository, Zweig, Pfade).
- `test/attrappe.py`: nachgebautes GitHub zum Testen.

Die Dateiformen, auf die der Code baut (Kapitelkopf, Bausteinzeilen, Drehbuch-Überschriften, Bildmarken), stehen in der `CLAUDE.md` des Inhalts-Repositorys und in den Kommentaren am Kopf von `zeitachse.js`, `text.js` und `drehbuch.js`.

## Regeln für Änderungen

- Jede Änderung im Studio schreibt in die Texte des Nutzers. Im Zweifel lieber nichts schreiben als etwas Falsches: Zeilen, die der Code nicht versteht, unverändert durchreichen.
- Alles, was der Nutzer tut, muss sich mit „Rückgängig“ zurückholen lassen (`OBO.merken()` vor der Änderung). Ausnahme sind gelöschte Bilddateien; davor wird gefragt.
- Schreibvorgänge laufen nacheinander über `lager.reihe`. Bilder gehen als ein Commit über die Git-Data-Schnittstelle, mit Abstand zwischen den Dateien (GitHub bremst ab etwa 80 neuen Dateien je Minute).
- Kein `confirm()` oder `alert()`, immer `OBO.frage` und `OBO.melde`.
- Beschriftungen auf Deutsch, knapp, ohne Fachwörter.
- Gestaltung: ruhig, typografisch, hell. Vorhandene Farben und Abstände aus `studio.css` verwenden.

## Tippen muss flüssig bleiben

Der Nutzer schreibt auch am iPad mit externer Tastatur, in Chrome und Safari. Dort läuft alles auf WebKit.

- Bei einem Tastendruck nur das Nötigste tun: Text merken. Rechnen, Neuzeichnen und das Verkleinern eines Textfelds gehören in die Tipp-Pause (`vormerken` und `sichere` in `drehbuch.js`, `geaendert(false)` in `zeitachse.js`, `hoch` in `text.js`).
- Kein Passwortfeld auf der Seite lassen, wenn es nicht gebraucht wird: Das Anmeldeformular wird nach der Anmeldung aus der Seite genommen (`anmeldungWeg` in `kern.js`). Textfelder zum Schreiben tragen `autocomplete="off"`.
- Stand Dezember 2026: In Chrome am iPad war das Tippen im Drehbuch langsam, in Safari und in anderen Chrome-Tabs nicht. Die beiden Punkte oben sind die Antwort darauf. Ob der zweite in Chrome am iPad geholfen hat, hat der Nutzer noch nicht bestätigt. Hakt es weiter, dort ansetzen und nicht beim Rechnen: In WebKit kostet ein Tastendruck im Studio etwa 1 ms.
- Rechtschreibprüfung und Autokorrektur nicht abschalten, ohne zu fragen.

## Testen

Ohne echten Schlüssel lässt sich nur am nachgebauten GitHub testen:

`python3 test/attrappe.py <Ordner mit diesem Code> <Ordner mit einer Kopie der Inhalte> 4627`

Dann `http://localhost:4627` öffnen. Der Testschlüssel steht in `test/attrappe.py`. Die Attrappe arbeitet nur im Speicher, ein Neustart setzt alles zurück. `node --check <datei>.js` vor jedem Commit.

Was nur am echten GitHub auffällt (Bremsen, Verzögerung nach dem Schreiben), kann die Attrappe nicht zeigen. Das im Abschluss dazusagen.

Chrome am iPad lässt sich hier nicht nachstellen. WebKit für Linux kommt am nächsten (`apt-get update`, dann `apt-get install gir1.2-webkit2-4.1 xvfb`, dann mit dem Python des Systems ein `WebKit2.WebView` unter `xvfb-run` steuern). Auch das im Abschluss dazusagen.

## Veröffentlichen

Vorher in `index.html` die Zahl hinter `?v=` bei allen Dateien erhöhen, sonst nimmt der Browser bis zu zehn Minuten lang alte Dateien aus dem Zwischenspeicher. Push auf `main`, GitHub Pages baut in etwa einer Minute neu. Danach dem Nutzer sagen: Seite einmal neu laden.
