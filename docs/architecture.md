# Architektur

## Ziel

Ein eigenes, frei gestaltbares Touch-Interface für das **CORSAIR XENEON
EDGE** (14,5″ Zusatzdisplay, 2560×720, wird von Windows als normaler
zweiter Monitor erkannt), das beim Antippen von Buttons **Tastenkombinationen
ans System sendet** – primärer Anwendungsfall: **Star Citizen** (Shortcuts,
kein Maus-Makro-Bedarf). Die Oberfläche bildet die Cockpit-Panels des
Spiels nach (gruppierte Panels mit Rahmen/Titel, Toggle-Schalter,
Seitennavigation). Lokal vermutete Toggle-Zustände werden über
**Game.log-Events** automatisch zurückgesetzt bzw. je Schiff
wiederhergestellt (seit v2.4) und können seit v2.9 zusätzlich per
**Long-Press am Widget manuell korrigiert** werden – ohne Tastenversand.
Seit v2.10 passt sich zudem die **komplette Optik dem aktuellen Schiff an**
(Ship-Themes, docs/ship-themes.md) – z. B. MISC gold/türkis/rund, RSI Apollo
weiß/orange mit abgeschrägten Ecken; ohne Schiff gilt der cyanfarbene
Default-Look.

## Tech-Stack & Architektur

- **Electron** (Main-Prozess: Fenster, Monitor-Erkennung, Tastenversand,
  Config-Handling, Game.log-Watcher) + **React 18 + Vite** (Renderer) +
  **Zustand** (State) + **MUI** (Komponenten/Theme).
- **Tastenversand seit v2.8/v2.9 über eigenen Scancode-Sender**
  (`scancodeSender.js`): direkter `SendInput`-Aufruf mit
  `KEYEVENTF_SCANCODE` per **koffi** (FFI, N-API-Prebuilds, kein Compiler
  nötig). Das frühere `@nut-tree-fork/nut-js` ist **komplett entfernt** –
  Hintergrund in docs/adr/0002.
- Struktur: **`config.json`** → optionaler Abschnitt `gamelog` +
  `pages[]` → `panels[]` → `widgets[]`. Vier Widget-Typen: `button`
  (Momentan-Taste, optional mit `hold` für Tap/Halten, v2.14) und `toggle` (merkt sich lokalen On/Off-Zustand,
  vermutet – außer mit `telemetry`-Bindung, dann echter Zustand aus dem
  Spiel, v2.18, docs/telemetry.md), `cycle` (NEU v2.21: mehrere Zustände,
  die eine Taste der Reihe nach durchschaltet, z. B. Kameraansicht; docs/interaction-model.md) und `boost`
  (v2.23: Halten = Taste unten, mit Reserve-Balken; docs/telemetry.md).
  **Key-Namen im nut-js-Schema** (`LeftControl`, `RightAlt`, `F5`, `Num0`,
  `NumPad0` …) – bewusst beibehalten, damit bestehende Configs beim
  nut.js-Ausbau nicht brechen; per Test gepinnt.

### Dateien
```
sc-deck/
├── main.js                Electron Main-Prozess: Start und Verdrahtung
├── main/                  Module des Main-Prozesses (docs/adr/0023):
│                          windows, configStore, configEditor, files,
│                          keyDispatch, sources
├── preload.js             contextBridge: getConfig, sendHotkey, quitApp,
│                          getDeckState, saveDeckState (v2.12),
│                          onConfigChanged, onGameEvent, onInputEvent,
│                          getInputBindings, onTelemetryEvent +
│                          getTelemetry (v2.18)
├── telemetrySchema.js     Telemetrie-Schema aus StarCitizen.exe (Phase 0,
│                          async-Variante v2.18; Electron-frei, getestet)
├── telemetry.js           NEU v2.18: gRPC-Stream-Client mit Reconnect +
│                          Frame-Differ → flache Pfade (docs/telemetry.md)
├── scripts/telemetry-record.mjs  Phase 0: Mitschnitt-Werkzeug
│                          (npm run telemetry:record → recordings/)
├── scancodeSender.js      NEU v2.8: Scancode-Tabelle (Set 1) + SendInput
│                          via koffi; pure Teile (Mapping, Event-Sequenz)
│                          Electron-frei und unit-getestet (docs/key-sending.md)
├── configValidation.js    Reines Node-Modul, prüft config.json inkl.
│                          gamelog-Abschnitt; Key-Namen werden gegen die
│                          Scancode-Tabelle validiert (injiziert)
├── comboPolicy.js         Erlaubte Tastenkombinationen und Aktionen aus der Config (docs/adr/0015, 0016)
├── settings.js            Persönliche Einstellungen: prüfen, über die Config
│                          legen; Update der deployten Config (docs/adr/0014)
├── settingsPreload.js     Bridge des Einstellungsfensters
├── configEdit.js          Änderungen des Editors an der Config (docs/adr/0025)
├── configOptions.js       davon die weiteren Felder eines Widgets: Halten, Live-Werte, Breite ...
├── configLayout.js        davon der Aufbau: verschieben, löschen, IDs (docs/adr/0026)
├── editorPreload.js       Bridge des Editorfensters
├── actionmaps.js          NEU v2.16: actionmaps.xml parsen, Joystick-Buttons
│                          je Aktion (Electron-frei, getestet; docs/inputs.md)
├── gamelog.js             Game.log-Parser + Polling-Tailer + Pipeline
│                          (Session/Zeile je Event, v2.12; Electron-frei,
│                          unit-testbar; siehe docs/gamelog.md)
├── config.json            Ausgelieferte Config (echte Binds, keine Pfade und Namen,
│                          u. a. RightShift/RightControl/RightAlt-Combos)
├── vite.config.mjs
├── electron-builder.yml   Packaging (NSIS-Installer + portable .exe)
├── scripts/test-ui.mjs    npm run test:ui: Build + alle Playwright-Suiten
├── scripts/build.mjs      npm run dist*: Tests, Vite-Build, electron-builder
├── CLAUDE.md, CONTEXT.md, Handover.md, CHANGELOG.md, docs/  Doku
├── design-examples/       Referenz-Screenshots der Schiffs-MFDs pro Theme
│                          (Namensschema <Klasse>_NN.jpg, vom Nutzer)
├── src/
│   ├── main.jsx           React-Entry, ShipThemeProvider
│   ├── deckPages.js       pure: Spalten einer Seite, Seite nach dem Neuladen
│   ├── editor/            Editorfenster (editor.html): Editor, WidgetList,
│   │                      Widget-/NewWidget-/Panel-/PageForm, FormParts, OptionFields, KeysField,
│   │                      ActionField, ConfirmDialog; pure: draft, structure, drag, newWidget, options, telemetryList,
│   │                      consequences, keyCapture, gameActionList
│   ├── store.js           der eine Zustand-Store, setzt store/ zusammen
│   ├── store/             Teile des Stores (docs/adr/0024): config, gamelog,
│   │                      telemetry, input, widgets, persistence, notice
│   ├── joystick.js        NEU v2.15: Gamepad-API-Polling, pure
│   │                      Button-Diff (1-basiert wie SC) + ID-Parser
│   ├── inputActions.js    NEU v2.16: pure: Eingabe → Aktion (Matcher),
│   │                      Aktion → Toggles (flip + effects)
│   ├── displayValues.js   NEU v2.23: pure: Boost-Reserve + Bestandszahlen
│   ├── annunciators.js    NEU v2.22: pure: Lampenliste + Zustand je Lampe
│   ├── telemetryShip.js   NEU v2.19: pure: Sitz/Schiff/Theme-Klasse aus
│   │                      der Telemetrie, Eingabesperre zu Fuß
│   ├── telemetryBinding.js NEU v2.18: pure: Telemetrie-Werte → Toggles
│   │                      (live/pending/Sync in den vermuteten Zustand)
│   ├── gameEvents.js      pure Logik Event → Toggle-Update, Cursor,
│   │                      Snapshot (snapshotOf/restoreSnapshot)
│   ├── useLongPress.js    useLongPress (Guard für Quit/Reset) +
│   │                      useTapOrHold (für Toggles)
│   ├── themes/            NEU v2.10: Ship-Themes (docs/ship-themes.md)
│   │   ├── default.js     Default-Look (früher theme.js/"hud") + alle Slots
│   │   ├── resolve.js     pure: Präfix-Auflösung, Merge, Farbrollen
│   │   ├── shape.js       pure: round/chamfer-Formen als sx
│   │   ├── registry.js    Präfix → Theme (siehe Tabelle docs/ship-themes.md)
│   │   ├── logos.js       NEU v2.13: lädt assets/*.svg per import.meta.glob
│   │   │                  als Data-URLs (Präfix → Logo)
│   │   ├── assets/        NEU v2.13: Logo-SVGs <Präfix>.svg vom Nutzer –
│   │   │                  **gitignored** (Marken von CIG), Build läuft
│   │   │                  auch ohne
│   │   ├── ShipThemeProvider.jsx  baut MUI-Theme aus aktuellem Schiff,
│   │   │                  Hook useShipTheme()
│   │   ├── manufacturers/ AEGS, ANVL, CRUS, DRAK, KRIG, MISC, ORIG, RSI
│   │   └── ships/         ORIG_M80.js, RSI_Constellation.js
│   ├── page/App.jsx       Lädt Config, abonniert onConfigChanged +
│   │                      onGameEvent, Loading/Error/Normal-Zustand,
│   │                      Theme-Hintergrund/Logo
│   └── component/
│       ├── PageNav.jsx    ‹ Titel › Leiste, Reset-Button ⟲ (Long-Press),
│       │                  Quit-Button ⏻ (Long-Press)
│       ├── Panel.jsx      Panel; Titel "notch" (im Rahmen) oder "header";
│       │                  Grid zeilenweise (`columns`) oder spaltenweise
│       │                  (`rows`, v2.14)
│       ├── ButtonWidget.jsx  pointerdown; mit `hold`: Tap-oder-Hold (v2.14)
│       ├── CycleWidget.jsx   NEU v2.21: Mehrfachzustand (Segmente), Tap/Hold
│       ├── BoostWidget.jsx   NEU v2.23: Halten = Taste unten, Reserve-Balken
│       ├── AnnunciatorBar.jsx NEU v2.22: Warnlampen-Reihe unter der PageNav
│       ├── ToggleWidget.jsx  MUI-Switch; Tap-oder-Hold
│       └── StatusBar.jsx  Letzter Fehler + Game.log-Info (SHIP: …) +
│                          manuelle Korrekturen + Dev-Theme-Wähler
└── test/                  Unit- und UI-Tests, siehe docs/testing.md
```

## Umgebung (wichtig für Kontext)

- Zielsystem: **Windows 11**, Node.js **24 LTS** empfohlen.
- Anti-Cheat: Star Citizen nutzt EasyAntiCheat. **Tastatur**-Events per
  `SendInput` sind unproblematisch; EAC blockiert nur synthetische
  **Maus**-Events im relativen Modus. Deshalb bewusst keine Maus-Simulation.
  Der Scancode-Sender nutzt **denselben `SendInput`-Pfad** wie vorher
  nut.js, nur mit korrekten Flags – Risikoprofil unverändert. Das reine
  **Lesen** von Game.log ist unkritisch (lokale Textdatei, von
  Community-Tools etabliert).
- Läuft SC/RSI-Launcher erhöht, muss die App ebenfalls als **Administrator**
  laufen (Windows UIPI blockiert sonst Input-Injection; der Sender erkennt
  das inzwischen am `SendInput`-Rückgabewert und meldet es als Fehler in
  die StatusBar).

## main.js und main/: zentrale Design-Entscheidungen

- **Fenster ist `focusable: false`** (docs/adr/0001): Beenden deshalb über den
  globalen Shortcut **Ctrl+Alt+Q** oder den Quit-Button (Long-Press-gesichert).
- **Vollbild ohne `resizable: false`**: Mit dieser Option füllt Electron 45 trotz `fullscreen: true` nur
  den Arbeitsbereich, und die Taskleiste bleibt sichtbar.
- **Tastenversand** (seit v2.8): `scancodeSender` wird beim Start
  fail-fast initialisiert (wie früher nut.js); Ladefehler landen als
  Warnung im Config-Ergebnis und pro Tastendruck als Fehler in der
  StatusBar. Auf Nicht-Windows (Dev-Maschine) bleibt der Sender null –
  UI läuft, Versand meldet sauber einen Fehler. `doSendKeys` prüft
  zusätzlich `canSendViaScancodes` gegen rohen IPC-Input (ein
  kompromittierter Renderer könnte beliebige Strings schicken).
- **Hotkey-Queue**: `send-hotkey` läuft durch eine Promise-Queue, damit
  sich press/release zweier gleichzeitiger Taps nicht verschränken.
- **Config-Pfad Dev/Prod-abhängig** (`app.isPackaged`): Dev liest
  `config.json` direkt im Projektordner; gepackt liegt sie in
  `app.getPath("userData")`. `prepareUserConfig` kopiert sie beim ersten Start und nach einem App-Update
  erneut, solange der Nutzer sie nicht bearbeitet hat (`config.base` = Hash der letzten Kopie). Eine
  Kopie ohne `config.base` (vor v2.24) wird gesichert und ersetzt.
- **Einstellungsfenster**: eigenes, fokussierbares Fenster (docs/adr/0014), geöffnet mit langem Druck
  auf ⚙. `settings-save` schreibt `settings.json` und lädt alle Quellen neu.
- **Editorfenster** (docs/adr/0025): geöffnet mit „Edit deck…“ im Einstellungsfenster. `editor-apply` nimmt
  einzelne Änderungen an, `main/configEditor.js` vergleicht die Revision (Hash der Datei), prüft das Ergebnis und
  schreibt. Neu geladen wird allein über den Config-Hot-Reload, der auch dem Editor Bescheid gibt. Vor der ersten
  Änderung je Fenster entsteht `config.json.backup-<Zeit>`, Undo reicht 50 Schritte zurück und endet mit dem Fenster.
  Klicks laufen im Fenster nacheinander, jeder rechnet mit dem dann aktuellen Stand. Mit `editor-show-page` blättert
  das Deck zur Seite des gewählten Elements.
  Das Fenster hat kein Menü, sonst fingen dessen Kürzel die Tastenaufnahme ab.
- **Config-Hot-Reload**: `fs.watch` auf dem **Verzeichnis** (nicht der
  Datei – Editoren wie Notepad++ speichern per Rename-Replace, ein
  Datei-Watcher hinge sonst an einem toten Handle), debounced →
  `config-changed` an den Renderer; behält Seite + Toggle-Zustände.
  Derselbe Debounce startet den **Game.log-Watcher neu**, wenn sich `gamelog` geändert hat.
- **Config-Validierung**: Key-Namen werden gegen `SCANCODE_KEY_NAMES`
  geprüft – plattformunabhängig, Config-Editieren auf einer Dev-Maschine
  validiert identisch zum Zielsystem.
- **Game.log-Watcher-Lifecycle**: Start bei **jedem** `did-finish-load`
  (auch Reload) und bei jeder Änderung des Abschnitts `gamelog` – jedes Mal **Replay ab
  Zeile 1**; der Renderer überspringt bereits Verarbeitetes per Cursor
  (docs/gamelog.md). Events als `game-event` per IPC an den Renderer,
  Konsolen-Log `[gamelog] …` fürs Debugging von Pattern-Drift. Stop in
  `will-quit`.
- **Deck-State** (v2.12): `get-deck-state` / `save-deck-state` lesen bzw.
  schreiben `userData/deck-state.json` (Dev und gepackt; write + rename,
  max. 1 MB, nur Objekte). Main speichert nur – Validierung und
  Session-Prüfung macht der Renderer (`restoreSnapshot`).
- **Monitor-Hotplug**: `display-added`/`display-removed` → Fenster zieht
  auf den Xeneon Edge (2560×720, sonst Fallback Sekundärmonitor).
- **Sicherheit**: `sandbox: true`, kein Fenster darf navigieren oder Fenster öffnen, CSP ohne Netz
  (`vite.config.mjs`, nur Build). `handleDeck`/`handleSettings`/`handleEditor` prüfen, dass ein IPC-Aufruf aus dem
  Hauptframe des richtigen Fensters kommt. Gesendet werden nur Kombinationen aus der Config
  (docs/adr/0015), höchstens 32 Aufträge warten. `ELECTRON_START_URL` gilt nur ungepackt.

## Packaging

`npm run dist` / `dist:portable` /
`dist:installer` / `dist:dir` → `release/`; koffi per `asarUnpack`,
nur win32_x64-Prebuild. Details in `docs/development.md` und `electron-builder.yml`.
