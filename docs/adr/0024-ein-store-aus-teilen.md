# Ein Store, zusammengesetzt aus Teilen

`src/store.js` erzeugt weiter den einzigen Zustand-Store. Zustand und Aktionen liegen nach Thema in `src/store/`:
`config` (Config, Seiten, Start), `gamelog`, `telemetry` (Werte, Sitz, Treffer, automatische Seite), `input` (Joystick) und
`widgets` (Tippen, Halten, Korrektur). `persistence` und `notice` hören nur auf Änderungen.

Grund: 719 Zeilen in einer Datei, die jede neue Funktion anfasst. Die Komponenten merken nichts davon.

Alternative: mehrere getrennte Stores. Verworfen, weil fast jede Aktion mehrere Bereiche in einem Schritt ändert
(Sitzwechsel tauscht Toggles, Schiff und Meldung); mit getrennten Stores gäbe es Zwischenzustände.
