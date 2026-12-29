# SC Deck

Touch-Oberfläche für das CORSAIR XENEON EDGE (2560×720), die Tastenkombinationen an Star Citizen sendet. Panels, Buttons und Toggles kommen aus `config.json`; die Optik folgt dem aktuellen Schiff (Ship-Themes). Toggle-Zustände sind vermutet und werden über Game.log, Joystick und Telemetrie mit dem Spiel abgeglichen.
Stack: Electron, React 18, Vite, Zustand, MUI, koffi (SendInput), gRPC-Telemetrie. Zielplattform ist Windows 11.

## Befehle

- `npm run dev`: Vite und Electron mit Hot-Reload
- `npm test`: Unit-Tests mit `node --test` (Node ≥ 22); einzeln: `node --test test/<datei>`
- `npm run build`: Renderer nach `dist/`
- `npm run test:ui`: baut einmal, startet alle `test/*.test.py` (Playwright) und listet Fehlschläge am Ende; einzelne Suite: `python test/<datei>` mit `PYTHONIOENCODING=utf-8`
- `npm run dist:dir`: gepackte App in `release/win-unpacked`, ohne Tests
- `npm run telemetry:record`: Telemetrie-Mitschnitt nach `recordings/`; `telemetry:actions`: auslösbare Spielaktionen (Windows, laufendes Spiel)
- `npm run ship:svg -- <modell.glb> [KLASSE]`: lokaler Schiffsumriss nach `src/ships/assets/` (docs/ship-themes.md)

## Modulkarte

**(pur)** = ohne Electron, React und DOM, direkt unit-testbar.

Main (Repo-Root, CommonJS):

- `main.js`: Start, IPC-Kanäle, Verdrahtung der Module in `main/` (docs/adr/0023)
- `main/windows.js`: Fenster, Monitorwahl, IPC-Sperre; einziges Modul in `main/` mit Electron
- `main/configStore.js`: Config laden und aktualisieren, persönliche Einstellungen, Deck-State; `main/files.js`: Dateihelfer
- `main/keyDispatch.js`: Warteschlangen für Tasten und Spielaktionen, gehaltene Tasten, Notfall-Loslassen
- `main/sources.js`: Game.log, Belegungen und Telemetrie starten und weiterreichen
- `main/configEditor.js`: Config für den Editor schreiben: Revision, Backup, Undo, Zurücksetzen
- `preload.js`: Bridge `window.scDeck`; `settingsPreload.js`: Bridge des Einstellungsfensters (`src/settings.html`); `editorPreload.js`: Bridge des Editors (`src/editor.html`)
- `configEdit.js` (pur): Änderungen des Editors, Felder je Widget-Typ, Folgen beim Löschen (docs/adr/0025); `configLayout.js` (pur): Aufbau ändern, IDs (docs/adr/0026); `configOptions.js` (pur): weitere Felder
- `configValidation.js` (pur): prüft `config.json`
- `scancodeSender.js` (pur bis auf koffi): `SCANCODES`, Event-Sequenz, SendInput
- `gamelog.js` (pur): Parser, Tailer, Pipeline
- `comboPolicy.js` (pur): erlaubte Tastenkombinationen und Aktionen; `settings.js` (pur): persönliche Einstellungen, Config-Update
- `actionmaps.js` (pur): `actionmaps.xml` → Bindings je Aktion
- `telemetrySchema.js` (pur): Schema aus `StarCitizen.exe`
- `telemetry.js` (pur): gRPC-Client mit Reconnect, Frames → flache Pfade
- `scripts/build.mjs`: Packaging (`npm run dist*`); `scripts/test-ui.mjs`: UI-Suiten; `scripts/telemetry-record.mjs`: Mitschnitt; `scripts/ship-svg.mjs` mit `shipSvg.mjs` (pur): GLB → SVG

Renderer (`src/`, ES-Module):

- `main.jsx`: React-Entry; `page/App.jsx`: Bridge-Abos, Laden/Fehler/Normal
- `store.js`: der eine Zustand-Store aus den Teilen in `store/` (docs/adr/0024): `config` (auch Start und Event-Queue), `gamelog`,
  `telemetry`, `input`, `widgets`; `persistence` speichert den Snapshot, `notice` steuert den Warnbalken
- `gameEvents.js` (pur): Game.log-Event → Toggles, Cursor, Snapshot
- `inputActions.js` (pur): Eingabe → Aktion → Toggles (`effects`)
- `telemetryBinding.js` (pur): Telemetrie-Werte → Toggles
- `telemetryShip.js` (pur): Sitz-Phasen, Sitz-Schiff, Theme-Klasse, Sperre zu Fuß
- `telemetryNotice.js` (pur): Warnbalken bei fehlender Telemetrie
- `annunciators.js` (pur): Warnlampen; `displayValues.js` (pur): Boost und Zähler
- `gameActions.js` (pur): Auslöser eines Widgets (`trigger`)
- `gauges.js`, `quantum.js` (pur): Balken, Schilde, Phasen des Quantumsprungs; `autoPage.js` (pur): Seite je Betriebsmodus
- `shipStatus.js` (pur): Rumpf, Schildzustand, Fahrwerk, Licht, Treffer, Schildbögen; `themes/silhouettes.js` (pur): Grundformen, Outlines, `parseShipSvg`; `ships/index.js`: lokale Umrisse (`@ship-assets`)
- `joystick.js`: Gamepad-Polling, Button-Diff (pur)
- `useLongPress.js`: Hooks `useLongPress`, `useTapOrHold`
- `component/`: `Panel.jsx` verteilt auf `ButtonWidget`, `ToggleWidget`, `CycleWidget`, `BoostWidget`, `GaugeWidget`, `ShieldWidget`, `QuantumWidget`, `SegmentToggle`; dazu `PageNav`, `AnnunciatorBar`, `TelemetryNotice`, `StatusBar`
- `deckPages.js` (pur): Spalten einer Seite, Seite nach dem Neuladen
- `editor/`: Editorfenster, `Editor.jsx` als Einstieg; `draft.js`, `structure.js`, `newWidget.js`, `options.js`, `drag.js`, `telemetryList.js`, `consequences.js`, `keyCapture.js`, `gameActionList.js` (pur)
- `themes/`: `default.js` (alle Slots), `registry.js` (Präfix → Theme), `resolve.js` und `shape.js` (pur), `logos.js`, `ShipThemeProvider.jsx`, `manufacturers/`, `ships/`

## Harte Regeln

- **Keys:** `SCANCODES` in `scancodeSender.js` ist die einzige Quelle gültiger Key-Namen. Das nut-js-Namensschema bleibt (`Return` vs. `Enter` beachten). Ergänzungen nur mit Test in `test/scancode.test.js`.
- **Events:** Jedes Game.log-Event trägt `{ session, line }`, der Parser erzeugt höchstens ein Event pro Zeile; sonst verschluckt der Cursor Events. Andere Quellen senden ohne `session` (gilt immer) oder mit eindeutiger Position.
- **Telemetrie-Kanal:** Telemetrie läuft nur über `telemetry-event`; im Kanal `game-event` würde sie den Cursor zurücksetzen.
- **Event-Schema:** Änderungen betreffen immer beide Seiten und Testebenen: `gamelog.js`/`gamelog.test.js` und `gameEvents.js`/`gameEvents.test.mjs`/`gamelog.render.test.py`.
- **Verzahnung:** Key-Namen, Event-Typen, Config-Schema und IPC-Kanäle verbinden `main.js` mit `main/`, `scancodeSender.js`, `gamelog.js`, `configValidation.js`, `store.js` und `gameEvents.js`. Bei Änderungen alle mitprüfen.
- **Styling:** Farben und Formen sind Slots in `src/themes/default.js`, gelesen per `useShipTheme()` und `themeColor()`. Neue Slots bekommen als Default den bisherigen Wert; Farbslots kommen in `COLOR_SLOTS`/`NULLABLE_SLOTS` in `test/themes.test.mjs`. Pixelgleichheit mit `python test/screenshots.py <dir> [Klasse]` prüfen.
- **MUI:** In `sx` bedeuten Zahlen ≤ 1 bei width/height Prozent. Pixel immer als String angeben (`"1px"`).
- **Packaging:** Neue Main-Module und ihre node_modules gehören in `electron-builder.yml` und in `required` in `scripts/build.mjs`.
- **UI-Tests:** Suiten laden eine Config aus `test/fixtures/` oder eine eigene, nie die Nutzer-`config.json`. Sie testen gegen `dist/`, also vor einer einzelnen Suite `npm run build`.
- **Persönliche Daten:** Pfade, Namen und Passphrasen gehören in die `settings.json` des Nutzers, nie ins Repo. Spielernamen und „client node“-IDs in Log-Fixtures ersetzen; Mitschnitte bereinigt `createFrameSanitizer`.
- **Patch-Drift:** Zuerst eine echte Game.log (`joined channel`, `ClearDriver`, `SetVehicleSpawningInformations`) bzw. das `schema.txt` eines neuen Mitschnitts vergleichen, erst dann Code ändern. Die Patterns sind Daten (`DEFAULT_PATTERNS`).
- **Nutzerdateien:** `config.json` und gitignorierte Dateien (`design-examples/`, `src/themes/assets/`, `recordings/`, `Game.log`, `actionmaps.xml`) gehören dem Nutzer und bleiben unverändert.

## Abläufe

- **Neue Funktion:** Der Subagent `test-author` bekommt Spec, Modul, Exporte und Signaturen und schreibt rote Tests, ohne die Implementierung zu kennen. Dann implementierst du, bis sie grün sind. Seine Tests änderst du nur nach Rückfrage beim Nutzer.
- **Sicherheit:** Vor einem Release läuft der Subagent `security-reviewer`, wenn sich seit dem letzten Main-Module, `preload.js`, `src/index.html`, CI oder Abhängigkeiten geändert haben.
- **Größere Vorhaben** (mehrere Module oder mehr als eine Session) beginnen mit dem `Plan`-Agenten oder, falls verfügbar, `wayfinder` bzw. `grill-with-docs`. Jede Entscheidung daraus wird ein ADR.

## Zusammenarbeit

- Phasenweise arbeiten: erst Fragen, dann Vorschläge mit Begründung, dann gemeinsam festlegen. Der Nutzer ist fit in JavaScript, kennt etwas AutoHotkey, mag kurze, klare Erklärungen und testet selbst (Notepad++, Spiel). Bei mehrdeutigen Architekturfragen nachfragen.
- Am Ende einer Sitzung offene Punkte und nächste Aufgaben in `Handover.md` festhalten.
- Fragen zu `Game.log`, `recordings/` oder `actionmaps.xml` gehen an den Subagenten `log-analyst`; die Dateien sind zu groß für den Hauptkontext.
- Hooks (`.claude/settings.json`): Ein Stop-Hook verlangt grüne Unit-Tests, ein Guard blockiert `git push`, `git reset --hard`, `git clean -f`, `git branch -D` und `rm -rf`. Solche Befehle führt der Nutzer selbst aus (`! <befehl>`).
- Electron-Runtime, koffi/user32 und `npm run dist` prüft der Nutzer unter Windows. Benenne, was ungeprüft ist.

## Definition of Done

**Je Schritt** laufen nur die Tests der geänderten Module (`node --test test/<datei>`). Die volle Prüfung läuft
**nur vor einem Release** (Skill `release`): Subagent `verifier` mit `npm test` und `npm run test:ui`, dazu
`security-reviewer` und Pixelvergleich, soweit betroffen. Bis dahin nennst du im Bericht und in `Handover.md`, was ungeprüft ist.

Fertig ist ein Schritt, wenn die betroffene Doku nachgezogen ist:

- Verhalten oder Technik → das Themen-Dokument in `docs/`; Config-Schema → `docs/config.md`; Bedienung, Editor, eigene SVGs → `README.md` (englisch, nur für Spieler)
- Entscheidung mit echter Alternative → neues ADR in `docs/adr/`; neuer Begriff → `CONTEXT.md`
- neue Version → eine Zeile in `CHANGELOG.md`; Stand und nächste Schritte → `Handover.md`; Späteres → `docs/backlog.md`

Jede Information steht an genau einer Stelle, andere Dateien verweisen darauf.

## Mehr Kontext: vor Änderungen das passende Dokument lesen

- `Handover.md`: aktueller Stand und nächste Aufgaben, zu Beginn jeder Sitzung
- `CONTEXT.md`: Glossar; die Begriffe dort in Code, Doku und Gesprächen verwenden
- `docs/architecture.md`: `main.js` und `main/`, Config-Laden, Fenster, Packaging, Anti-Cheat
- `docs/config.md`: alle Felder der `config.json` (englisch); `docs/development.md`: Setup, Build, Paket
- `docs/key-sending.md`: Tastenversand; `docs/inputs.md`: Joystick, Aktionen
- `docs/gamelog.md`: Parser, Schiffserkennung, Persistenz; `docs/telemetry.md`: gRPC, Bindungen, Anzeige-Widgets
- `docs/power-management.md`: Power-Seite; `docs/ship-themes.md`: Themes, Slots, Logos
- `docs/interaction-model.md`: Tap, Halten, Widgets; `docs/testing.md`: Suiten und Stolperfallen
- `docs/security-review-2026-12.md`: bekannte Sicherheitsfunde, vor Arbeit an IPC oder Electron; `docs/known-limitations.md`: bewusste Grenzen, bevor du etwas als Bug behandelst
- `docs/adr/`: warum etwas so entschieden ist, bevor du es umbaust
- `docs/agent-setup.md`: Auftrag zum Umbau der Agenten-Infrastruktur
