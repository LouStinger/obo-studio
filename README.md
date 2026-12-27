# OBO-Studio

Ein Schreibwerkzeug im Browser: Zeitleiste, Grundregeln, Drehbuch und Bilderbibliothek für ein Buchprojekt.

Hier liegt nur der Programmcode. Texte, Daten und Bilder liegen in einem getrennten, privaten Repository;
der Browser holt sie nach der Anmeldung mit einem persönlichen Zugangsschlüssel direkt von GitHub.
Einen eigenen Server gibt es nicht.

- `index.html`, `studio.css`: Seite und Gestaltung
- `kern.js`: Laden, Speichern, Anmeldung, Rückgängig
- `bilder.js`: Bilder hochladen, Großansicht, Bibliothek
- `zeitachse.js`: Zeitleiste
- `text.js`: Grundregeln
- `drehbuch.js`: Drehbuch, ein Schreibfenster
- `online.json`: wo die Inhalte liegen
- `test/attrappe.py`: nachgebautes GitHub zum Testen auf dem eigenen Rechner
