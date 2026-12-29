# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-29)

- **v2.24.0 ist veröffentlicht** (2026-12-28): Pull Request #1 nach `main` gemergt, alle vier CI-Jobs grün, auch `audit`.
  Das GitHub-Repo wurde dafür mit bereinigter History neu angelegt, es bleibt öffentlich. Ältere Commit-Nummern gelten
  nicht mehr. Die gepackte App ist gebaut und gestartet, die alte Config wurde dabei gesichert.
- **Arbeitsweise ab jetzt:** `main` ist geschützt (Pull Request, Pflicht-Checks `unit`, `ui`, `windows-build`, kein
  Force-Push). Änderungen also auf einem Branch; pushen und mergen macht der Nutzer.
- **2026-12-23, im Spiel bestätigt:** Fallback ohne Telemetrie entfernt (docs/adr/0022): keine Ersatztasten, Schiff nur
  aus dem Sitz, ohne Telemetrie gesperrt, Warnbalken. Security-Review: drei niedrige Funde, als Grenzen in
  `docs/known-limitations.md`.
- Am 2026-12-22 gebaut, im Spiel bestätigt (2026-12-25):
  - Schiffsdarstellung im Schild-Widget: Schildbögen auf einem Kreis, Rumpf-Füllstand mit Pulsieren, Silhouetten,
    Konverter `npm run ship:svg` (docs/adr/0018 bis 0020, `docs/telemetry.md`, `docs/ship-themes.md`)
  - Aus dem Spieltest: Schildstufen gelb ≤ 40 %, rot ≤ 20 %; Treffer blitzen auch unter Dauerbeschuss;
    blinkende Warnlampen (HIT) leuchten
  - Mit Telemetrie bestimmt der Sitz das Schiff (docs/adr/0021): Theme schon beim Hinsetzen, beim Aufstehen
    sofort Default, Sperre und Toggles `initial`; Schiffsname in der Statusleiste nur im Sitz
- Früher im Umbau: Sicherheitsfunde (`docs/security-review-2026-12.md`), Electron 45, Einstellungsfenster
  (docs/adr/0014), Telemetrie 5.0 mit Passphrase (docs/adr/0013), Spielaktionen statt Tasten (docs/adr/0016),
  neue Widgets und automatischer Seitenwechsel (docs/adr/0017). Die alte `config.json` liegt lokal als
  `config.json.backup-2026-12-20` (nie committen).
- 2026-12-27/28, Buttons im Spiel getestet (Details und Mitschnitte: `docs/telemetry.md`):
  - bestätigt: REQUEST LANDING, REQUEST CARGO LANDING, SPD LIMIT, SCM/NAV, ESP (Taste `Ctrl+E`), GIMBAL LOCK, WIND COMP,
    Schildanzeige bei Treffern, kein grundloser Warnbalken
  - entfernt: ALARM, SIL, PROX-Button, STABILITY (ohne Wirkung; die Warnlampe PROX bleibt)
- 2026-12-28: 178 Schiffsumrisse aus vorhandenen GLB-Modellen erzeugt, nur lokal in `src/ships/assets/`. Alle Schiffe aus den
  Spiel-Logs sind abgedeckt. Der Renderer wächst damit von 0,4 auf 5,5 MB.
- 2026-12-28: SHIP und FLIGHT / IFCS zu einer Seite SHIP / FLIGHT vereint, doppelte Headlights (LIGHTS) entfernt, SELF DESTRUCT
  auf COMMS / SYSTEM. Größe, Startzeit und die getesteten Schiffsumrisse auf dem Deck vom Nutzer bestätigt.
- 2026-12-28: Panel-Option `spread` (mehr Abstand bei COUNTERMEASURES und LANDING), DOORS OPENED an die Telemetrie
  gebunden, im Spiel bestätigt. DOORS LOCKED entfernt: ohne Wirkung, wartet auf einen SC-Patch (`docs/backlog.md`).
- 2026-12-29, Pull Request #3 gemergt: Vite 8, React-Plugin 6, `concurrently` 10, `cross-env` 10, `wait-on` 9, electron-builder
  26.18; Config heißt jetzt `vite.config.mjs`. Geprüft: 669 Unit-Tests, 12 UI-Suiten, Dev-Server, Probepaket (nur Inhalt), Bilder
  gleich, `npm run dev` (Nutzer). Ungeprüft: die gepackte App.
- 2026-12-29, Pull Request #4 gemergt: ungenutzter Tastatur-Zweig entfernt, das Deck wertet nur Joystick-Buttons aus.
  Geprüft: 665 Unit-Tests, alle UI-Suiten (CI), POWER, WPN und Flight Ready am Stick (Nutzer).
- 2026-12-29: neue Aktionsliste (Build 5.0.205.51942) gleicht der alten, Precision Mode wartet auf einen SC-Patch (`docs/backlog.md`).
- 2026-12-29, Branch `refactor/store-slices`, gepusht, noch kein Pull Request: `main.js` und `store.js` in Module geteilt
  (docs/adr/0023, 0024), hängender BOOST behoben, Panel-Linien der Schiffsansicht unter 90 % Rumpf lückenhaft. Vom Nutzer
  bestätigt: BOOST, Spielaktionen, Einstellungsfenster, Neustart. Ungeprüft: Panel-Linien im Spiel.
- 2026-12-29, Branch `feat/deck-editor` (baut darauf auf, lokal): Editor Stufe 1 (docs/adr/0025), vom Nutzer mit
  `npm run dev` bestätigt. Ungeprüft: gepackte App mit „Reset to default…“.
- 2026-12-29, Branch `feat/deck-editor-layout` (baut darauf auf, lokal): Editor Stufe 2 (docs/adr/0026), Schritte 1 bis 4:
  verschieben, Panels und Seiten bearbeiten und löschen, das Deck blättert mit. Geprüft: Unit-Tests der geänderten
  Module, Suiten `editor`, `editor.structure` und `hotreload`. Ungeprüft: echtes Electron, volle Testläufe.
- Zuletzt vollständig grün: 736 Unit-Tests und 12 UI-Suiten am 2026-12-29, vor dem Editor. Letztes Security-Review am
  2026-12-28, vor dem nächsten Release wieder nötig (Main-Module, neue Fenster-Bridge und IPC-Kanäle, Abhängigkeiten).

## 1. ToDos des Nutzers

- [ ] Pull Request für `refactor/store-slices` anlegen und mit Merge-Commit mergen (kein Squash, der Editor baut darauf auf).
  Er enthält auch die Doku aus dem offenen Pull Request #5, der muss nicht einzeln gemergt werden.
- [ ] Umbau im Editor mit `npm run dev` testen: Widgets, Panels und Seiten verschieben, schnell klicken, Undo, das Deck
  blättert mit; BOOST halten und dabei etwas verschieben.
- [ ] Gepackte App: Editor speichern, Neustart, „Reset to default…“.
- [ ] Backup-Ordner `sc-deck-github` (außerhalb des Repos, enthält die alte History) löschen, wenn alles läuft. Nie hochladen.
- Mining und Salvage bleiben im Spiel ungeprüft (kein passendes Schiff).

Später:
- [ ] Mitschnitt mit der Constellation: Treffer von hinten, links und rechts, je eine Marke (Notiz + Enter). Vier Seiten und
  „erste Seite = vorne“ sind belegt (`docs/telemetry.md`), die Reihenfolge der übrigen drei nicht.

## 2. Nächste Aufgaben für den Agenten

- [ ] **Einstieg:** nach dem Test des Umbaus fragen. Merge-Reihenfolge: `refactor/store-slices`, `feat/deck-editor`,
  `feat/deck-editor-layout`.
- [ ] Editor Stufe 2, Rest: 5. einfache weitere Felder (`span`, `spaceBefore` auch bei Toggle und Cycle, `onFoot`, `global`,
  `initial`, `action`, `hold`), 6. Live-Werte aus geprüfter Liste, `count`, `segments`, `states`, `requires`, 7. Widgets,
  Panels und Seiten anlegen, 8. Ziehen mit der Maus.
- [ ] Sobald der Constellation-Mitschnitt da ist: Reihenfolge der Schildseiten auswerten (`log-analyst`), Anzeige und Doku anpassen.

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
