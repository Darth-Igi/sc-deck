# Der Editor schickt einzelne Änderungen, nie die ganze Config

Andere Spieler passen ihr Deck in einem eigenen Fenster an, geöffnet aus dem Einstellungsfenster. Es ist
fokussierbar wie dieses (docs/adr/0001, 0014) und hat eine eigene Bridge mit eigenen IPC-Kanälen. Das Deck-Fenster
bekommt keine Schreibrechte und zeigt Änderungen über den Hot-Reload.

An den Main-Prozess gehen nur Operationen wie „Beschriftung setzen“ oder „Widget löschen“ (`configEdit.js`). Main
wendet sie auf die rohe Datei an, prüft das Ergebnis mit `validateConfig` und schreibt dann. So erreicht ein übernommener
Editor weder Log-Pfad noch Telemetrie-Adresse, und persönliche Einstellungen landen nie in der `config.json`.
Hat sich die Datei seit dem Laden geändert, wird nichts geschrieben.

Gespeichert wird die ganze Config an ihrem bisherigen Ort. Eine bearbeitete Config bleibt bei App-Updates stehen, neue
Standard-Buttons gibt es über „Auf Standard zurücksetzen“ (mit Backup). In der Entwicklung bearbeitet der Editor die
`config.json` im Projekt; Zurücksetzen ist dort gesperrt, weil es keinen zweiten Standard gibt.

Restrisiko: Der Editor kann neue Tastenkombinationen eintragen und damit die Liste aus docs/adr/0015 erweitern. Senden
kann er sie nicht, das braucht einen Tipp auf dem Deck. Windows-Tasten bleiben verboten.

Alternativen: die ganze Config aus dem Fenster schreiben (einfacher, aber mit allen Rechten auf Pfade und Adressen); nur
die Änderungen getrennt speichern und über den Standard legen (neue Buttons kämen bei Updates an, dafür braucht es
Konfliktregeln, die mit frei verschobenem Layout aufwendig werden).
