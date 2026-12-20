# SC Deck

Touch-Oberfläche für das CORSAIR XENEON EDGE (2560×720), die Tastenkombinationen an Star Citizen sendet.
Panels, Buttons und Toggles kommen aus `config.json`; die Optik folgt dem aktuellen Schiff (Ship-Themes).
Toggle-Zustände sind vermutet und werden über Game.log, Tastatur/Joystick und Telemetrie mit dem Spiel abgeglichen.

Stack: Electron, React 18, Vite, Zustand, MUI, koffi (SendInput), gRPC-Telemetrie. Zielplattform ist Windows 11.

## Befehle

- `npm run dev`: Vite und Electron mit Hot-Reload
- `npm test`: Unit-Tests, reines Node
- `npm run build`: Renderer nach `dist/`
- `npm run test:ui`: baut und startet die Playwright-Suiten; unter Windows `PYTHONIOENCODING=utf-8` setzen, Python heißt dort `python`
- `npm run dist:dir`: gepackte App in `release/win-unpacked`, ohne Tests
- `npm run telemetry:record`: Telemetrie-Mitschnitt nach `recordings/` (Windows, laufendes Spiel)

## Modulkarte

**(pur)** = ohne Electron, React und DOM, direkt unit-testbar.

Main (Repo-Root, CommonJS):

- `main.js`: Fenster, Monitorwahl, Config laden, IPC, Verdrahtung aller Quellen
- `preload.js`: Bridge `window.scDeck`
- `configValidation.js` (pur): prüft `config.json`
- `scancodeSender.js` (pur bis auf koffi): `SCANCODES`, Event-Sequenz, SendInput
- `gamelog.js` (pur): Parser, Tailer, Pipeline
- `inputHook.js` (pur bis auf Worker und koffi): Rohdaten → Key-Namen, Filter
- `inputHookWorker.js`: Tastatur-Hook im Worker-Thread (koffi)
- `actionmaps.js` (pur): `actionmaps.xml` → Bindings je Aktion
- `telemetrySchema.js` (pur): Schema aus `StarCitizen.exe`
- `telemetry.js` (pur): gRPC-Client mit Reconnect, Frames → flache Pfade
- `scripts/build.mjs`: Packaging (`npm run dist*`); `scripts/telemetry-record.mjs`: Mitschnitt

Renderer (`src/`, ES-Module):

- `main.jsx`: React-Entry; `page/App.jsx`: Bridge-Abos, Laden/Fehler/Normal
- `store.js`: Zustand-Store, Event-Queue, Snapshot-Speichern
- `gameEvents.js` (pur): Game.log-Event → Toggles, Cursor, Snapshot
- `inputActions.js` (pur): Eingabe → Aktion → Toggles (`effects`)
- `telemetryBinding.js` (pur): Telemetrie-Werte → Toggles
- `telemetryShip.js` (pur): Sitz, Schiff, Theme-Klasse, Sperre zu Fuß
- `annunciators.js` (pur): Warnlampen; `displayValues.js` (pur): Boost und Zähler
- `joystick.js`: Gamepad-Polling, Button-Diff (pur)
- `useLongPress.js`: Hooks `useLongPress`, `useTapOrHold`
- `component/`: `Panel.jsx` verteilt auf `ButtonWidget`, `ToggleWidget`, `CycleWidget`, `BoostWidget`; dazu `PageNav`, `AnnunciatorBar`, `StatusBar`
- `themes/`: `default.js` (alle Slots), `registry.js` (Präfix → Theme), `resolve.js` und `shape.js` (pur), `logos.js`, `ShipThemeProvider.jsx`, `manufacturers/`, `ships/`

## Harte Regeln

- **Keys:** `SCANCODES` in `scancodeSender.js` ist die einzige Quelle gültiger Key-Namen. Das nut-js-Namensschema bleibt (`Return` vs. `Enter` beachten). Ergänzungen nur mit Test in `test/scancode.test.js`.
- **Events:** Jedes Game.log-Event trägt `{ session, line }`, der Parser erzeugt höchstens ein Event pro Zeile; sonst verschluckt der Cursor Events. Andere Quellen senden ohne `session` (gilt immer) oder mit eindeutiger Position.
- **Telemetrie-Kanal:** Telemetrie läuft nur über `telemetry-event`; im Kanal `game-event` würde sie den Cursor zurücksetzen.
- **Event-Schema:** Änderungen betreffen immer beide Seiten und Testebenen: `gamelog.js`/`gamelog.test.js` und `gameEvents.js`/`gameEvents.test.mjs`/`gamelog.render.test.py`.
- **Verzahnung:** Key-Namen, Event-Typen, Config-Schema und IPC-Kanäle verbinden `main.js`, `scancodeSender.js`, `gamelog.js`, `configValidation.js`, `store.js` und `gameEvents.js`. Bei Änderungen alle mitprüfen.
- **Styling:** Farben und Formen sind Slots in `src/themes/default.js`, gelesen per `useShipTheme()` und `themeColor()`. Neue Slots bekommen als Default den bisherigen Wert; Farbslots kommen in `COLOR_SLOTS`/`NULLABLE_SLOTS` in `test/themes.test.mjs`. Pixelgleichheit mit `python test/screenshots.py <dir> [Klasse]` prüfen.
- **MUI:** In `sx` bedeuten Zahlen ≤ 1 bei width/height Prozent. Pixel immer als String angeben (`"1px"`).
- **Packaging:** Neue Main-Module und ihre node_modules gehören in `electron-builder.yml` und in `required` in `scripts/build.mjs`.
- **UI-Tests:** Suiten laden `test/fixtures/ui-config.json` oder eine eigene Config, nie die Nutzer-`config.json` (Altlast: `combat.render.test.py` tut es noch). Nach jeder Änderung am UI-Verhalten `dist/` neu bauen und alle Suiten laufen lassen.
- **Fixtures:** Telemetrie-Mitschnitte vor der Übernahme von `actor.state.uec_balance` befreien, Spielernamen in Logs ersetzen.
- **Patch-Drift:** Zuerst eine echte Game.log (`joined channel`, `ClearDriver`, `SetVehicleSpawningInformations`) bzw. das `schema.txt` eines neuen Mitschnitts vergleichen, erst dann Code ändern. Die Patterns sind Daten (`DEFAULT_PATTERNS`).
- **Nutzerdateien:** `config.json` und gitignorierte Dateien (`design-examples/`, `src/themes/assets/`, `recordings/`, `Game.log`, `actionmaps.xml`) gehören dem Nutzer und bleiben unverändert.

## Zusammenarbeit

- Phasenweise arbeiten: erst Fragen, dann Vorschläge mit Begründung, dann gemeinsam festlegen.
- Der Nutzer ist fit in JavaScript, mag kurze, klare Erklärungen und testet selbst im Spiel.
- Electron-Runtime, koffi/user32 und `npm run dist` prüft der Nutzer unter Windows. Benenne, was ungeprüft ist.

## Definition of Done

`npm test` ist grün, bei UI- oder Build-Änderungen auch `npm run build` und `npm run test:ui`, und die betroffene Doku (`Handover.md`, `README.md`) ist nachgezogen.

## Mehr Kontext

`Handover.md` ist lang; lies nur den passenden Abschnitt:

- §4 `main.js`, §5 Tastenversand, §6–6c Game.log und Eingaben, §6d Telemetrie: vor Änderungen am jeweiligen Modul
- §7 Ship-Themes: vor Theme-Arbeit; §8 Interaktionsmodell: vor Änderungen an Widgets oder Gesten
- §9 Einschränkungen, §10 Testing, §11 offene Schritte: vor Planung und Testumbau
- `README.md`: Config-Schema aus Nutzersicht; `docs/agent-setup.md`: laufender Umbau der Agenten-Infrastruktur
