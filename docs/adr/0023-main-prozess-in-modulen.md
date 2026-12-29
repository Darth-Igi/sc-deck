# Der Main-Prozess ist in Module nach Aufgabe geteilt

`main.js` startet nur noch und verdrahtet. Die Arbeit machen Module in `main/`: `configStore` (Dateien des Nutzers),
`keyDispatch` (Tasten und Spielaktionen), `sources` (Game.log, Belegungen, Telemetrie), `windows` (Fenster, IPC-Sperre).
Nur `main.js` und `windows` kennen Electron, die anderen bekommen alles als Parameter.

Grund: Die Logik gegen hängende Tasten ließ sich in `main.js` nicht ohne Electron testen, und der geplante Editor
braucht eine Stelle, die `config.json` schreibt. `test/mainWiring.test.js` lässt `main.js` mit nachgebautem Electron laufen
und prüft, dass alles zusammenpasst.

Alternative: alles in `main.js` lassen und nur mit nachgebautem Electron testen. Verworfen, weil Zeitabläufe
(Watchdog, Warteschlange) so kaum einzeln prüfbar sind.
