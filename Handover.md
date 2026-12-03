# SC Deck – Projekt-Handoff

Stand: v2.23 (Boost-Widget, Gegenmaßnahmen mit Bestand, Panel-Stapeln; Details 6d/§11.0). Älter: v2.17.2 (Build-Fix: `actionmaps.js` fehlte im Paket; v2.17.1: Flight Ready wirkt jedes Mal, `once` aus der Config
genommen – Praxistest; v2.17: Master-Power: WPN/THR/SHLD hängen per `requires` an POWER; v2.16: Phase C: Tastatur- und Joystick-Eingaben schalten die
Power-Toggles über die SC-Belegungen aus `actionmaps.xml`, Flight Ready
schaltet alles ein, Power startet aus; v2.15: Phase B, Eingaben mitlesen;
v2.14: Power-Seite, je System
+1/−1/On-Off übereinander, Halten = MAX/MIN per langem Tastendruck; v2.13.1: Hersteller-Logos als
Wasserzeichen in Theme-Farbe, zentriert in jedem Panel; v2.12: Per-Schiff-Toggle-Zustände überleben einen App-Neustart, Klassennamen
aller Theme-Hersteller mit echter Game.log belegt; v2.11:
Ship-Themes für Aegis, Anvil, Crusader, Drake, Kruger, Origin 400i/M80, RSI
Aurora/Constellation; v2.10: Schiffserkennung über den Schiffs-Chatkanal +
Ship-Themes mit Hersteller-Fallback). Dieses Dokument
fasst zusammen, was gebaut wurde und warum, damit eine andere KI/Person ohne
Chatverlauf weiterarbeiten kann.

## 1. Ziel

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
(Ship-Themes, Abschnitt 7) – z. B. MISC gold/türkis/rund, RSI Apollo
weiß/orange mit abgeschrägten Ecken; ohne Schiff gilt der cyanfarbene
Default-Look.

## 2. Tech-Stack & Architektur

- **Electron** (Main-Prozess: Fenster, Monitor-Erkennung, Tastenversand,
  Config-Handling, Game.log-Watcher) + **React 18 + Vite** (Renderer) +
  **Zustand** (State) + **MUI** (Komponenten/Theme).
- **Tastenversand seit v2.8/v2.9 über eigenen Scancode-Sender**
  (`scancodeSender.js`): direkter `SendInput`-Aufruf mit
  `KEYEVENTF_SCANCODE` per **koffi** (FFI, N-API-Prebuilds, kein Compiler
  nötig). Das frühere `@nut-tree-fork/nut-js` ist **komplett entfernt** –
  Hintergrund in Abschnitt 5.
- Struktur: **`config.json`** → optionaler Abschnitt `gamelog` +
  `pages[]` → `panels[]` → `widgets[]`. Zwei Widget-Typen: `button`
  (Momentan-Taste, optional mit `hold` für Tap/Halten, v2.14) und `toggle` (merkt sich lokalen On/Off-Zustand,
  vermutet – außer mit `telemetry`-Bindung, dann echter Zustand aus dem
  Spiel, v2.18, Abschnitt 6d) und `cycle` (NEU v2.21: mehrere Zustände,
  die eine Taste der Reihe nach durchschaltet, z. B. Kameraansicht; §8).
  **Key-Namen im nut-js-Schema** (`LeftControl`, `RightAlt`, `F5`, `Num0`,
  `NumPad0` …) – bewusst beibehalten, damit bestehende Configs beim
  nut.js-Ausbau nicht brechen; per Test gepinnt.

### Dateien
```
sc-deck/
├── main.js                Electron Main-Prozess (siehe Abschnitt 4)
├── preload.js             contextBridge: getConfig, sendHotkey, quitApp,
│                          getDeckState, saveDeckState (v2.12),
│                          onConfigChanged, onGameEvent, onInputEvent,
│                          getInputBindings, onTelemetryEvent +
│                          getTelemetry (v2.18)
├── telemetrySchema.js     Telemetrie-Schema aus StarCitizen.exe (Phase 0,
│                          async-Variante v2.18; Electron-frei, getestet)
├── telemetry.js           NEU v2.18: gRPC-Stream-Client mit Reconnect +
│                          Frame-Differ → flache Pfade (Abschnitt 6d)
├── scripts/telemetry-record.mjs  Phase 0: Mitschnitt-Werkzeug
│                          (npm run telemetry:record → recordings/)
├── scancodeSender.js      NEU v2.8: Scancode-Tabelle (Set 1) + SendInput
│                          via koffi; pure Teile (Mapping, Event-Sequenz)
│                          Electron-frei und unit-getestet (Abschnitt 5)
├── configValidation.js    Reines Node-Modul, prüft config.json inkl.
│                          gamelog-Abschnitt; Key-Namen werden gegen die
│                          Scancode-Tabelle validiert (injiziert)
├── inputHook.js           NEU v2.15: Tastatur-Hook (Main): Rohdaten →
│                          Key-Namen, Filter eigene Tasten/Auto-Repeat
│                          (pure Teile getestet) + Worker-Steuerung
├── inputHookWorker.js     NEU v2.15: WH_KEYBOARD_LL im Worker-Thread mit
│                          eigener GetMessage-Schleife (koffi)
├── actionmaps.js          NEU v2.16: actionmaps.xml parsen, SC-Tastennamen →
│                          Config-Namen, Tastatur-Defaults, Bindings je
│                          Aktion (Electron-frei, getestet; Abschnitt 6c)
├── gamelog.js             Game.log-Parser + Polling-Tailer + Pipeline
│                          (Session/Zeile je Event, v2.12; Electron-frei,
│                          unit-testbar; siehe Abschnitt 6)
├── config.json            Nutzer-Config (gamelog enabled, echte Binds,
│                          u. a. RightShift/RightControl/RightAlt-Combos)
├── vite.config.js
├── electron-builder.yml   Packaging (NSIS-Installer + portable .exe)
├── scripts/build.mjs      npm run dist*: Tests, Vite-Build, electron-builder
├── design-examples/       Referenz-Screenshots der Schiffs-MFDs pro Theme
│                          (Namensschema <Klasse>_NN.jpg, vom Nutzer)
├── src/
│   ├── main.jsx           React-Entry, ShipThemeProvider
│   ├── store.js           Zustand-Store: pages, currentPageIndex,
│   │                      toggleStates, currentVehicleId/-Class/-Name,
│   │                      vehicleMemory, gameStatus, gamelogState,
│   │                      gamelogCursor + init/Event-Queue/Snapshot-
│   │                      Speichern (v2.12), themePreview (Dev),
│   │                      handleGameEvent, triggerButton/-Toggle,
│   │                      resetToggles, correctToggle
│   ├── joystick.js        NEU v2.15: Gamepad-API-Polling, pure
│   │                      Button-Diff (1-basiert wie SC) + ID-Parser
│   ├── inputActions.js    NEU v2.16: pure: Eingabe → Aktion (Matcher),
│   │                      Aktion → Toggles (flip + effects)
│   ├── annunciators.js    NEU v2.22: pure: Lampenliste + Zustand je Lampe
│   ├── telemetryShip.js   NEU v2.19: pure: Sitz/Schiff/Theme-Klasse aus
│   │                      der Telemetrie, Eingabesperre zu Fuß
│   ├── telemetryBinding.js NEU v2.18: pure: Telemetrie-Werte → Toggles
│   │                      (live/pending/Sync in den vermuteten Zustand)
│   ├── gameEvents.js      pure Logik Event → Toggle-Update, Cursor,
│   │                      Snapshot (snapshotOf/restoreSnapshot)
│   ├── useLongPress.js    useLongPress (Guard für Quit/Reset) +
│   │                      useTapOrHold (für Toggles)
│   ├── themes/            NEU v2.10: Ship-Themes (Abschnitt 7)
│   │   ├── default.js     Default-Look (früher theme.js/"hud") + alle Slots
│   │   ├── resolve.js     pure: Präfix-Auflösung, Merge, Farbrollen
│   │   ├── shape.js       pure: round/chamfer-Formen als sx
│   │   ├── registry.js    Präfix → Theme (siehe Tabelle Abschnitt 7)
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
│       ├── AnnunciatorBar.jsx NEU v2.22: Warnlampen-Reihe unter der PageNav
│       ├── ToggleWidget.jsx  MUI-Switch; Tap-oder-Hold
│       ├── DeckButton.jsx    (ungenutzt, Altbestand)
│       └── StatusBar.jsx  Letzter Fehler + Game.log-Info (SHIP: …) +
│                          manuelle Korrekturen + Dev-Theme-Wähler
└── test/
    ├── configValidation.test.js  25 Unit-Tests (inkl. gamelog, accent,
    │                             hold, rows/columns, input, action, effects)
    ├── gamelog.test.js           36 Unit-Tests: Parser (Kanal-Pfad mit
    │                             echten Log-Zeilen, Session-Replays,
    │                             Legacy-Zonenpfad), Pipeline, Tailer
    ├── gameEvents.test.mjs       21 Unit-Tests: Reset-/Restore-/Leave-Logik,
    │                             Cursor, Snapshot
    ├── themes.test.mjs           15 Unit-Tests (Präfix-Kette, Merge,
    │                             Farbrollen, Slot-Tippfehler-Check, echte
    │                             Session → Theme-Kette, Logo-Auswahl)
    ├── fixtures/
    │   ├── session-2026-09-28.log  NEU v2.12: schiffsrelevante Zeilen einer
    │   │                         echten Session (Handle → TestPilot), alle
    │   │                         Theme-Hersteller
    │   └── actionmaps-2026-10.xml  NEU v2.16: echte actionmaps.xml des
    │                             Nutzers (3 VKB-Geräte, keine Personendaten)
    ├── actionmaps.test.js        8 Unit-Tests (v2.16): Parser, Geräte-GUID,
    │                             Defaults/Rebind/Unbind, Tastennamen
    ├── inputActions.test.mjs     9 Unit-Tests (v2.16): Matcher (exakte
    │                             Modifier, Joystick per GUID), Flight Ready,
    │                             Master-Power
    ├── input.test.mjs            9 Unit-Tests (v2.15): Scancode→Name,
    │                             Filter (eigene Tasten, Repeat, Fremd-
    │                             Injection), Gamepad-ID, Button-Diff
    ├── scancode.test.js          10 Unit-Tests (Mapping, Flags,
    │                             Sequenz + Timing, Namensstabilität,
    │                             Struct-Layout)
    ├── render.test.py            Playwright headless: Rendering, Toggle
    │                             (Tap + Long-Press-Korrektur), Nav,
    │                             Reset, Power-Seite (Spalten, Tap/Hold),
    │                             Input-Debug-Zeile, Eingaben → Power-
    │                             Toggles (v2.16), Quit, Error-Screen
    ├── telemetrySchema.test.js   7 Unit-Tests: Descriptor finden/schneiden
    ├── telemetry.test.js         NEU v2.18: 10 Tests, Differ gegen echte
    │                             Aufnahme, Client gegen echten gRPC-Server
    ├── telemetryBinding.test.mjs NEU v2.18: 10 Unit-Tests live/pending/Sync
    ├── telemetryShip.test.mjs    NEU v2.19: Unit-Tests Sitz/Schiff/Theme
    ├── annunciators.test.mjs     NEU v2.22: Lampenliste/-zustände
    ├── fixtures/telemetry/       NEU v2.18: Aurora-Mitschnitt (543 Frames,
    │                             ohne aUEC) + schema-4.10.201.48085.desc
    ├── fixtures/ui-config.json   NEU v2.21: feste Config (Stand v2.17.2,
    │                             Handle → TestPilot) für render/hotreload/
    │                             gamelog.render – unabhängig von config.json
    ├── cycle.render.test.py      NEU v2.21: Playwright, Cycle-Widget
    ├── telemetry.render.test.py  NEU v2.18: Playwright, eigene Config:
    │                             Live-Werte, Tap bestätigt/zurück, Fallback
    ├── hotreload.test.py         Playwright: Hot-Reload behält Seite/Toggle
    ├── gamelog.render.test.py    Game-Events + Theme-Wechsel in der UI,
    │                             Persistenz (Queue, Restore, Cursor, Save)
    └── screenshots.py            NEU v2.10: Helfer (nicht in test:ui),
                                  PNGs aller Seiten, optional je Schiff
```

## 3. Umgebung (wichtig für Kontext)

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

## 4. main.js – zentrale Design-Entscheidungen

- **Fenster ist `focusable: false`**: Ein Tap auf das Deck darf dem Spiel
  nicht den OS-Fokus wegnehmen (sonst gehen gesendete Tasten ans eigene,
  unsichtbare Fenster statt ins Spiel – realer Bug, so gefunden und
  gefixt). Nebenwirkung: kein Alt+F4 → globaler Shortcut **Ctrl+Alt+Q**
  sowie Quit-Button in der UI (Long-Press-gesichert).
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
  `config.json` direkt im Projektordner; gepackt wird beim ersten Start
  nach `app.getPath("userData")` kopiert.
- **Config-Hot-Reload**: `fs.watch` auf dem **Verzeichnis** (nicht der
  Datei – Editoren wie Notepad++ speichern per Rename-Replace, ein
  Datei-Watcher hinge sonst an einem toten Handle), debounced →
  `config-changed` an den Renderer; behält Seite + Toggle-Zustände.
  Derselbe Debounce startet auch den **Game.log-Watcher neu**.
- **Config-Validierung**: Key-Namen werden gegen `SCANCODE_KEY_NAMES`
  geprüft – plattformunabhängig, Config-Editieren auf einer Dev-Maschine
  validiert identisch zum Zielsystem.
- **Game.log-Watcher-Lifecycle**: Start bei **jedem** `did-finish-load`
  (auch Reload) und bei jedem Config-Hot-Reload – jedes Mal **Replay ab
  Zeile 1**; der Renderer überspringt bereits Verarbeitetes per Cursor
  (Abschnitt 6a). Events als `game-event` per IPC an den Renderer,
  Konsolen-Log `[gamelog] …` fürs Debugging von Pattern-Drift. Stop in
  `will-quit`.
- **Deck-State** (v2.12): `get-deck-state` / `save-deck-state` lesen bzw.
  schreiben `userData/deck-state.json` (Dev und gepackt; write + rename,
  max. 1 MB, nur Objekte). Main speichert nur – Validierung und
  Session-Prüfung macht der Renderer (`restoreSnapshot`).
- **Monitor-Hotplug**: `display-added`/`display-removed` → Fenster zieht
  auf den Xeneon Edge (2560×720, sonst Fallback Sekundärmonitor).
- **Sicherheit**: `sandbox: true` (betrifft nur den Renderer – der
  koffi-FFI-Teil läuft im Main-Prozess), IPC-Input-Validierung in
  `send-hotkey`.

## 5. Scancode-Tastenversand (NEU v2.8, nut.js-Ausbau v2.9)

**Auslöser (realer Bug, vom Nutzer im Spiel gefunden):** Binds mit
**RightControl/RightAlt kamen im Spiel als LeftControl/LeftAlt an.**
Ursache: nut.js/libnut sendet `SendInput` mit Virtual-Key-Codes **ohne**
`KEYEVENTF_EXTENDEDKEY`. Auf Scancode-Ebene teilen sich RCtrl/RAlt aber
den Make-Code mit der linken Variante (0x1D/0x38) und unterscheiden sich
**nur** durch das Extended-Flag. SC liest Raw-Input/Scancodes → sieht
zwangsläufig links. (**RightShift war nie betroffen** – eigener Make-Code
0x36.) Mit nut.js allein nicht behebbar.

**Lösung:** `scancodeSender.js` ruft `SendInput` direkt mit
`KEYEVENTF_SCANCODE` + korrektem Extended-Flag auf, via **koffi**
(gewählt statt ffi-napi [unmaintained, bricht auf neuen Electrons] und
statt eigenem Native-Addon [bräuchte Compiler-Toolchain]). **Im Spiel
praxisverifiziert** – RCtrl/RAlt kommen korrekt an. Daraufhin in v2.9
nut.js komplett entfernt (eine native Dependency mit Build-Risiko
weniger).

Wichtige Eigenschaften:
- **Scancode-Tabelle** (`SCANCODES`, Set 1) mit **nut-js-Namen als Keys**
  → Config-Format unverändert. Bewusst nicht gemappt (waren vorher
  nut.js-Fallback, jetzt Validierungsfehler): Pause (E1-Sequenz),
  NumPadEqual, Clear, Fn, einige Media-Keys.
- Scancodes sind **positionsbasiert**: auf DE-Layout drückt Key `"Y"` die
  physische Z-Taste und umgekehrt. Da SC selbst scancode-basiert bindet,
  passt das konsistent zusammen; bei Support-Fragen zu Y/Z daran denken.
- `Return` = Haupt-Enter (0x1C), `Enter` = **NumPad**-Enter (0x1C + E0)
  – nut-js-Namenskonvention, beibehalten.
- Timing: Events einzeln mit ~15 ms Abstand, ~30 ms Hold vor dem
  Release (rückwärts) – Spiele samplen Input pro Frame, Modifier muss
  sicher vor der Haupttaste anliegen. Seit v2.14 ist der Hold pro Aufruf
  überschreibbar (`sendCombo(keys, { holdMs })`, IPC `send-hotkey(keys,
  holdMs)`, max. `MAX_HOLD_MS` = 5000, in Main validiert) – für
  SC-Aktionen mit Hold-Aktivierung. Timing als pure Funktion
  `buildTimedSequence` (getestet). Ein langer Hold blockiert die
  Hotkey-Queue so lange – gewollt, sonst verschränken sich Combos.
- Pure Teile (`buildInputSequence`, `canSendViaScancodes`) sind
  Electron-frei und laufen in Unit-Tests auf jeder Plattform; der
  FFI-Teil lädt nur auf win32. Das koffi-Struct-Layout (`INPUT` =
  40 Bytes auf x64, echte Union) ist **per Test gepinnt**, damit ein
  koffi-Update mit Packing-Änderung laut knallt.

## 6. Game.log-Integration (v2.4, Erkennung neu in v2.10) – Konzept & Entscheidungen

Grundlage: Handover "Externer Zugriff auf Star-Citizen-Statusdaten".
Kernaussagen dort: keine offizielle API, Game.log loggt **keine
Komponenten-States** (Lichter, Power, Schilde), Zeilenformate ändern sich
**zwischen Patches ohne Ankündigung**. Konsequenz: Game.log wird als
**Event-Trigger** genutzt, nie als State-Reader.

### Patch-Drift in v2.10: `OnEntityEnterZone` wird nicht mehr geloggt
Die bis v2.9 tragende Zeile (Interior-Zone mit Instanz-ID) kam in einer
echten Game.log vom 2026-09-27 **kein einziges Mal** vor – Schiffserkennung
und Per-Schiff-Memory waren dadurch unbemerkt tot (StatusBar zeigte nie ein
Schiff). Neue Signale (Ansatz übernommen von
[compumark/verselink](https://github.com/compumark/verselink), dort
`telemetry/internal/gamelog/parser.go`), alle mit echten Zeilen getestet:

| Zeile (gekürzt) | Bedeutung | Instanz-ID? |
|---|---|---|
| `Added notification "You have joined channel 'MISC Starlancer TAC : Handle'` | **Schiff betreten** (Schiffs-Chatkanal) | nein |
| `Added notification "You have left the channel '… : Handle'` (sic: „the“) | **Schiff verlassen** | nein |
| `SetVehicleSpawningInformations - VehicleEntityId: [848673759629]` | am ASOP-Terminal ausgeparkt | nur ID |
| `Attempting to stow current vehicle [848673759629]` | wieder eingelagert | nur ID |
| `ClearDriver: … releasing control token for 'MISC_Starlancer_TAC_848673759629'` | Pilotensitz verlassen (**kein** Aussteigen) | ja |
| `requesting control token` (Hinsetzen) | kommt im aktuellen Patch **nicht** vor | – |

- Kanalname = **Anzeigename** + Besitzer. Normalisierung (`parseShipChannel`):
  `@vehicle_Name`-Präfix weg (Form, die verselink sieht), Besitzer
  abtrennen, Hersteller-Anzeigename → Code (`MANUFACTURER_CODES`: Anvil →
  ANVL, Drake → DRAK …; MISC/RSI identisch), Leerzeichen → `_`. Ergebnis
  `vehicleClass` = `MISC_Starlancer_TAC`, `RSI_Apollo_Medivac`. Der
  Modellteil kann vom internen Klassennamen abweichen – egal, Themes sind
  auf diese Form geschlüsselt. **Nur englischer Client** getestet/relevant.
- Nur Kanäle mit ` : Besitzer` (oder `@vehicle_Name`) zählen – andere
  Chat-Kanäle werden ignoriert. Die Folgezeile, die das Spiel direkt nach
  der Notification schreibt, zählt nicht doppelt (Pattern verankert auf
  `Added notification`).
- **Schiffs-Schlüssel** (`vehicleId`) = `<vehicleClass>:<Besitzer>`, da die
  Kanalzeile keine ID enthält. Fremde Schiffe (anderer Besitzer) werden
  normal getrackt und bekommen auch ihr Theme.
- **Frische Instanz**: Ausparken setzt `pendingSpawnId`; der nächste
  Einstieg in ein **eigenes** Schiff bekommt diese ID. Weicht sie von der
  bekannten ID des Schiffs ab → `fresh: true` → Memory verworfen, Toggles
  `initial`. Stow-Zeile verwirft eine Ausparkung, die nie betreten wurde.
  `ClearDriver` liefert die echte ID nach und korrigiert eine falsch
  zugeordnete Ausparkung (die wird wieder pending).
- **Verlassen** = Kanal verlassen (nur wenn es das aktuelle Schiff ist),
  eigener Tod, Zerstörung des eigenen Schiffs, Spielneustart. Laut
  verselink fehlt die „left“-Zeile bei ca. der Hälfte der Ausstiege – ein
  Einstieg in ein anderes Schiff überschreibt ohnehin, Tod/Zerstörung/
  Neustart räumen ebenfalls ab.
- Legacy-Pfad `OnEntityEnterZone` bleibt als Fallback (Schlüssel =
  Instanzname), falls die Zeile zurückkommt.

| Situation | Deck-Verhalten |
|---|---|
| Vom Pilotensitz aufstehen | nichts (ClearDriver lernt nur die ID) |
| Aussteigen (Kanal verlassen) | Toggles gemerkt, Anzeige `initial`, Default-Theme |
| Wiedereinstieg selbes Schiff, kein Ausparken dazwischen | Restore aus `vehicleMemory` + Schiffs-Theme |
| Anderes Schiff betreten | altes gemerkt; neues: Restore oder `initial` |
| Selbes Schiff frisch ausgeparkt und betreten | `fresh` → Reset auf `initial` |
| Eigenes Schiff zerstört | Reset + Memory des Schiffs verworfen |
| Eigener Tod | Reset (Memory bleibt) |
| Spielneustart (Log truncated) | Reset + gesamtes Memory + Instanzwissen geleert |

**Praxisbeleg (Session 2026-09-28, seit v2.12 Test-Fixture):** M80 (2×, zweiter
Einstieg korrekt `fresh: false`), 400i, F7A Hornet Mk II, Gladius, Sabre, A1
Spirit, Corsair, L-21 Wolf, L-22 Alpha Wolf, Aurora Mk II, Constellation
Andromeda – alle Klassennamen, Instanz-IDs (stimmen mit ClearDriver überein)
und Theme-Ketten korrekt; jeder Ausstieg hatte seine „left“-Zeile. Fremde
`STOWING ON UNREGISTER`-Zeilen (andere IDs) verwerfen die eigene Ausparkung
korrekt nicht. Nicht im Log belegt: Tod, Zerstörung, Spielneustart,
Wiedereinstieg nach erneutem Ausparken.

**Bekannte Lücken:** "Im Schiff sitzen bleiben und ausschalten" ist weiterhin
nicht erkennbar (dafür die manuellen Korrekturen, Abschnitt 8). Wer Schiff X
ausparkt, aber zuerst in ein **anderes, schon draußen stehendes eigenes**
Schiff Y einsteigt, bekommt Y einmal fälschlich als `fresh` zurückgesetzt
(korrigiert sich beim ersten Aufstehen in Y per ClearDriver).

### Architektur der Integration
- **`gamelog.js`** (Main-Prozess-Seite, Electron-frei):
  - `createGameLogParser`: Zeile rein → semantisches Event raus
    (`vehicle-changed` mit `vehicleId`/`vehicleClass`/`manufacturer`/
    `shipName`/`owner`/`instanceId`/`fresh`, `vehicle-left` (NEU v2.10),
    `vehicle-destroyed` mit `isCurrent` und `vehicleId` = Schlüssel oder
    null, `player-killed`, `session-reset`, `player-identified`). Trackt
    intern aktuelles Schiff, Ausparkung, Instanz↔Schlüssel-Zuordnung und
    Spieler-Handle (auto-erkannt aus der Login-Zeile).
  - `createGameLogTailer`: **Polling** statt `fs.watch` (das Spiel hält
    die Datei offen; Polling ist der etablierte Weg der Community-Tools).
    Behandelt: Datei fehlt (wartet, Status "missing"), Partial-Lines,
    CRLF, **Truncation = Spielneustart** → `onTruncate`. Beim App-Start
    wird das bestehende Log von Anfang an **replayt**.
  - `createGameLogPipeline` (v2.12): Parser + Positions-Tagging, jedes
    Event bekommt `{ session, line }` (siehe 6a). Der Tailer liefert dazu
    `onLine(line, lineNo)`, Zählung ab Offset 0, Reset bei Truncation/
    fehlender Datei.
- **`src/gameEvents.js`** (Renderer-Seite, pure): `applyGameEvent`
  entscheidet Reset/Restore; `vehicleMemory` = `{ schiffsSchlüssel:
  toggleStates }`. Restore merged über `initialToggleStates`. Setzt
  `currentVehicleClass` (→ Theme) und `currentVehicleName` (→ StatusBar).
- **Pattern-Drift-Strategie**: Alle Regexes sind Daten
  (`DEFAULT_PATTERNS` in `gamelog.js`) und einzeln per
  `config.gamelog.patterns.<n>` überschreibbar – ohne Code-Änderung,
  greift per Hot-Reload sofort. Validierung prüft Kompilierbarkeit.

### 6a. Persistenz der Per-Schiff-Zustände (NEU v2.12)

**Grundproblem:** Jeder Watcher-Start spielt die Game.log **ab Zeile 1** neu
ab (App-Start, Fenster-Reload, Config-Hot-Reload). Mit gespeichertem
Zustand würde z. B. der erste (`fresh`) Einstieg der Session die Memory
wieder löschen. Das traf übrigens schon **vor** v2.12 den Hot-Reload: Config
speichern → Replay → Toggles des aktuellen Schiffs zurück auf `initial`
(Bug, mit dem Cursor nebenbei behoben).

**Lösung: Log-Position als Cursor.**
- Session = Zeitstempel der **ersten Log-Zeile** (`sessionIdOf`), Position =
  Zeilennummer (der Parser erzeugt max. ein Event pro Zeile → eindeutig).
- Der Renderer merkt sich `gamelogCursor` = Position des zuletzt
  angewendeten Events und **überspringt** Events derselben Session mit
  `line <= cursor.line` (`isAlreadyApplied`). Events ohne Session
  (`session-reset` nach Truncation) gelten immer und setzen den Cursor auf null.
- Die Pipeline erkennt zusätzlich eine **unbemerkt ersetzte** Log-Datei (Datei
  kurz weg, neue erste Zeile) und schickt dann `session-reset`.

**Snapshot** (`deck-state.json`, `snapshotOf`): `{ version: 1, cursor,
currentVehicleId/-Class/-Name, toggleStates, vehicleMemory }` – spiegelt den
Log **genau bis zum Cursor** wider. Gespeichert wird per Store-Subscribe
400 ms debounced, nur wenn ein Cursor existiert (ohne aktive Game.log-
Session gibt es nichts, wogegen ein späterer Start validieren könnte), und
sofort beim Quit-Button (IPC ist geordnet → vor dem Beenden geschrieben).
Ctrl+Alt+Q kann die letzten ≤ 400 ms verlieren – bewusst akzeptiert.

**Start-Ablauf** (`store.init`, idempotent wegen StrictMode): Config laden →
Snapshot holen → erst dann die bis dahin **gepufferten** Game-Events
abarbeiten (das Replay startet direkt nach dem Seitenladen und würde sonst
mit beidem racen). Das **erste** Event entscheidet: gleiche Session →
Snapshot einspielen (Toggles über die aktuellen `initial`-Werte gemergt,
Müll verworfen), danach normal mit Cursor-Skip weiter; andere Session →
Snapshot verworfen (Spiel wurde neu gestartet, alle Schiffe sind ohnehin
eingelagert – gleiche Semantik wie `session-reset`).

Folge: Persistenz gilt **innerhalb einer Spielsession** – App-Neustart/
-Absturz, während das Spiel läuft. Über Spielneustarts hinweg wird bewusst
nichts übernommen. Ohne aktiviertes Game.log-Tracking wird nichts gespeichert.

### Config-Beispiel
```json
"gamelog": {
  "enabled": true,
  "path": "G:\\Spiele\\...\\LIVE\\Game.log",  // null → Default-Pfad
  "pollMs": 750,
  "playerName": "Handle"   // optional; sonst Auto-Erkennung
}
```
Die ausgelieferte `config.json` ist inzwischen die **echte Nutzer-Config**
(gamelog enabled, reale Binds) – keine Platzhalter mehr.

## 6b. Physische Eingaben mitlesen (NEU v2.15, Phase B – Prototyp)

Ziel (Phase C): Toggle-Zustände auch dann nachführen, wenn der Nutzer die
Aktion **an Tastatur oder Joystick** auslöst statt am Deck. Phase B liefert
nur die Rohdaten + eine Debug-Zeile in der StatusBar.

Config (alles opt-in, Default aus):
```json
"input": { "keyboard": true, "joystick": true, "debug": true }
```

- **Tastatur** (`inputHook.js` + `inputHookWorker.js`, Main-Prozess):
  `WH_KEYBOARD_LL` per koffi in einem **eigenen Worker-Thread**, der in
  `GetMessageW` blockiert. Grund: Windows ruft den Hook für jeden
  Tastendruck systemweit auf dem installierenden Thread auf – ein
  beschäftigter Electron-Main-Thread würde die Tastatur überall verzögern,
  und Windows entfernt den Hook still nach `LowLevelHooksTimeout`.
  Gemessen: Callback ~30 µs, Tastenversand unverändert. Stop per
  `PostThreadMessageW(WM_QUIT)`. Der Hook hört nur zu (`CallNextHookEx`).
- **Eigene Tasten** werden über `dwExtraInfo` = `DECK_EXTRA_INFO`
  ("SDCK", gesetzt in `scancodeSender.js`) erkannt und verworfen – **nicht**
  über `LLKHF_INJECTED`, denn Tasten von Joystick Gremlin/AHK sind ebenfalls
  injiziert und sollen zählen (Debug zeigt sie mit „(INJ)“). Auto-Repeat
  wird verworfen, nur echte Down/Up-Wechsel. Namen = SCANCODES-Schema
  (Aliase → erster Name, z. B. LeftWin).
- **Joystick** (`src/joystick.js`, Renderer): Chromium-Gamepad-API, Polling
  alle 16 ms. Button-Nummer **1-basiert** = SC-Zählung (`js3_button13`).
  Vendor/Product aus der Gamepad-ID passen zur GUID in `actionmaps.xml`
  (`{0200231D-…}` = Product 0200, Vendor 231D) → Zuordnung js1–js3 in
  Phase C darüber.
- **Datenschutz:** technisch ein globaler Key-Listener → opt-in, Events
  gehen nur per IPC `input-event` an den Renderer, nie in Datei/Konsole.
- **Verifiziert (Entwicklungsrechner = Zielsystem):** Hook in Electron,
  Filter eigener Tasten (0 Events), Fremd-Injection sichtbar, Repeat
  verworfen, Worker lädt auch aus `app.asar` (dist:dir).
- **Im Spiel bestätigt (Nutzer, 2026-10-08):** (1) Tasten kommen an,
  während SC im Vordergrund ist. (2) Die Gamepad-API liefert Daten, obwohl
  das Deck-Fenster keinen Fokus hat. (3) Alle VKB-Geräte erscheinen mit
  ihren Buttons, und die Nummern passen zur SC-Zählung (`js3_button13` =
  `B13`). Der Raw-Input-Fallback wird damit nicht gebraucht.

## 6c. Eingaben → Toggle-Zustände (NEU v2.16, Phase C)

Tastatur- und Joystick-Eingaben (Abschnitt 6b) werden über die SC-Belegungen
den Aktionen zugeordnet und führen die Toggles nach – auch wenn der Nutzer
am Stick statt am Deck schaltet.

Config:
```json
{ "type": "toggle", "id": "pwr-wpn", "label": "WPN", "keys": ["P"],
  "action": "v_power_toggle_weapons", "initial": false }
"effects": { "v_flightready": { "pwr-all": true, "pwr-wpn": true, "pwr-thr": true, "pwr-shld": true } }
"input": { "keyboard": true, "joystick": true, "debug": true, "actionmaps": null }
```

- **`action` am Widget** (Nutzerentscheidung statt Ableitung aus `keys` –
  funktioniert auch für Joystick-Belegungen): Ein Druck auf eine Belegung
  der Aktion flippt **alle** Toggles mit dieser Aktion. Ein Deck-Tap auf ein
  Widget mit `action` wirkt genauso (inkl. `effects`). Ausnahme: Halten
  eines `hold`-Buttons wendet nichts an, weil SC dabei eine andere Aktion
  auslöst (MAX statt +1).
- **`effects`**: Aktion → Toggles auf festen Wert. Flight Ready ist laut
  Nutzer ein reiner **Einschalter** → setzt POWER/WPN/THR/SHLD auf an.
- **Power startet aus** (`initial: false`): frisch ausgeparkte Schiffe sind
  aus (Praxistest 2026-10-08).
- **Master-Power (U)** schaltet nur POWER um, die Einzelzustände bleiben
  (laut Nutzer behält SC sie über Aus/Ein: „THR war aus, Rest an“).
- **`requires`** (v2.17, Praxistest 2026-10-10): WPN/THR/SHLD haben
  `"requires": "pwr-all"`. Gespeichert wird ihr eigener Zustand, **angezeigt**
  `eigener && POWER` (`isToggleOn`, `inputActions.js`). Bei POWER aus tut
  ihre Aktion nichts (SC ignoriert P/I/O dann – Nutzer), weder per Taste noch
  per Deck-Tap; die Long-Press-Korrektur ändert den gespeicherten Zustand und
  meldet `(MASTER OFF)`. Frisch ausgeparkt: POWER aus, gespeichert WPN/SHLD
  an, THR aus → alles aus angezeigt, U bringt WPN + SHLD (laut Nutzer).
  Statusmeldungen beschreiben die **angezeigten** Änderungen
  (`INPUT: WPN → ON, SHLD → ON, POWER → ON`). Nur eine Ebene (validiert).
- **`once`** in `effects` (v2.17): allgemeine Option „nur einmal je Schiff“.
  War für Flight Ready gedacht, Praxistest 2026-10-12: am Stick schaltet
  Flight Ready im Spiel jedes Mal alle drei Subsysteme an → seit v2.17.1
  nicht mehr in der Config, Mechanismus bleibt (Unit-Test). Merker als Pseudo-Toggle
  `once:v_flightready` in `toggleStates` → wandert automatisch mit in
  `vehicleMemory` und Snapshot, verschwindet bei jedem Reset auf `initial`
  (frisches Schiff, ⟲). `loadConfig` (Hot-Reload) und `restoreSnapshot`
  behalten `once:`-Schlüssel ausdrücklich (`isFlagKey`).
- **Aufstehen vom Pilotensitz** sperrt Eingaben bewusst **nicht** (seit
  v2.19 mit Telemetrie doch: zu Fuß zählen Eingaben nicht, §6d Phase 2)
  (Nutzerentscheidung 2026-10-10): Hinsetzen steht nicht im Log (nur
  `ClearDriver` beim Aufstehen), und im Schiff drückt man die Power-Tasten
  selten. Reset erst beim Verlassen des Schiffs.
- **Belegungen** (`actionmaps.js`, Main): `actionmaps.xml` enthält nur
  **geänderte** Belegungen. Tastatur-Defaults stehen deshalb in
  `DEFAULT_KEYBOARD_BINDINGS` (U/P/I/O, `RightAlt+R`). Ein `kb1_`-Rebind
  ersetzt den Default, ein leerer (`kb1_ `) entfernt ihn. Joystick nur aus
  der Datei: `jsN_buttonM` → Gerät über `<options instance="N" Product="…
  {PPPPVVVV-…}">` → Product/Vendor, gegen die Gamepad-ID gematcht (robust
  gegen SC-Umnummerierung). Achsen, Hats, Maus und Gamepad werden ignoriert.
  Eine Aktion kann in mehreren Actionmaps stehen (`v_flightready`) → alle
  Belegungen zählen.
- **Pfad**: `input.actionmaps` oder automatisch neben Game.log
  (`LIVE\user\client\0\Profiles\default\actionmaps.xml`, beim Nutzer
  vorhanden). `fs.watchFile` (2 s) lädt bei Änderungen neu – SC schreibt die
  Datei beim Verlassen der Keybindings bzw. Spielende. Fehlt die Datei,
  gelten nur die Defaults (Debug: `MAP: MISSING`).
- **Matching** (`inputActions.js`, Renderer): feuert beim **Drücken**.
  Tastatur-Combos zählen nur mit **genau** ihren Modifiern (LeftAlt+P ≠ P,
  wie in SC). IPC: Bindings kommen als `input-event` vom Typ
  `input-bindings` (Push bei Start/Config-/Dateiänderung) plus
  `getInputBindings()` beim Init, weil der Push vor dem Listener kommen kann.
- **Nur im Schiff:** Ist Game.log-Tracking aktiv, zählen Eingaben nur mit
  `currentVehicleId` – sonst würde P zu Fuß WPN flippen. Ohne Game.log
  zählen sie immer. Status: `INPUT: WPN → ON`; Debug-Zeile hängt `→ <action>`
  an.
- **Bekannte Grenzen:** Liegen auf einem Button eine Tap- und eine
  Hold-Aktion, löst SC die Tap-Aktion erst beim Loslassen aus – für die
  Toggle-Aktionen beim Nutzer nicht der Fall. +1/−1/RESET bleiben ohne
  Zustand. Andere Toggles (Licht, Türen …) sind nicht verdrahtet: `action`
  ergänzen und, falls die Tastatur-Belegung nicht umgelegt ist, den Default
  in `DEFAULT_KEYBOARD_BINDINGS` nachtragen (+ Test).

## 6d. Telemetrie-API (Phase 0: Mitschnitt, 2026-11-26)

SC bringt eine inoffizielle, lokale **gRPC-Telemetrie** mit
(`sc.game.telemetry.v1.GameTelemetryService`, `127.0.0.1:2942`, ~20 Hz,
unverschlüsselt, Frames erst nach dem Spawn). Ziel: echte Schiffszustände statt
Game.log + Eingaben-Mitlesen. Quellen: github.com/SpartanWolf723/sc-telemetry-api,
github.com/Purzifal/sc_make_proto.

- **Einschalten 4.10 LIVE:** `setx GRPC_CLIENT_SERVER_ENABLED true`, RSI
  Launcher komplett beenden (Tray) und neu starten. Kontrolle im Game.log:
  `Service 'sc.game.telemetry.v1.GameTelemetryService' registered`.
  5.0: `server.game.telemetry.enabled = 1` in `USER.cfg`.
  **Nie** `grpc.client.server.external` setzen (keine Authentifizierung).
- **`telemetrySchema.js`** (Electron-frei, getestet): liest das Schema bei jedem
  Start aus `StarCitizen.exe` (eingebettete FileDescriptorProtos
  `sc/game/telemetry/v1/types.proto` + `api.proto`) → protobufjs-Root. Kein
  mitgeliefertes `.proto`, also robust gegen Patch-Drift. Exe-Pfad:
  `Bin64\StarCitizen.exe` neben dem Game.log.
- **`npm run telemetry:record`** (`scripts/telemetry-record.mjs`): nur lesend.
  Druckt jede Änderung diskreter Werte live (Floats nur in der Statistik),
  ★ = Power-bezogen. Notiz + Enter setzt eine Marke. Ausgabe in
  `recordings/<Zeit>/` (gitignored): `schema.txt`, `schema.desc`,
  `frames.bin` (Rohframes, als Test-Fixture nutzbar), `changes.log`,
  `summary.json` (Werte je Pfad + nie gesetzte Felder).
- **Schema 4.10.201.48085:** `VehiclePowerState` = powerplants, engines,
  weapons, coolers, life_support, gravity_generators, **sensors** (Radar?),
  shield_generators, shield_emitters (alles bool, **keine Pip-Stufen**).
  Warnlampen pwr/wpn/thr/shld/cool/qdrv/**radr**/prox/hit/misl. Noch nicht in
  4.10: shields, health, master_mode, TriggerGameAction (erst 5.0).
- **Stand 2026-11-29:** drei Mitschnitte im echten Spiel ausgewertet
  (`recordings/2026-11-29-*`, gitignored): Starlancer TAC (Power-Teil
  unbrauchbar – beim Nutzer waren Tasten vertauscht), ORIG m80, RSI Aurora
  Mk2. Telemetrie lief stabil mit ~15–18 Hz.

### Ergebnis Phase 0 (2026-11-29)

| Widget | Feld (`vehicle.state.…`) | Befund |
|---|---|---|
| POWER (U) | `power.powerplants` | bestätigt; aus = Kühler, Life Support, Radar, Schilde, THR, WPN mit aus |
| WPN / THR / SHLD | `power.weapons` / `power.engines` / `power.shield_generators` (+ `shield_emitters`) | bestätigt; THR kommt nach POWER/Flight Ready ~2 s später (Hochlaufen) |
| Radar / Kühler / Life Support (MFD) | `power.sensors` / `power.coolers` / `power.life_support` | bestätigt – **kein Widget bisher** (keine Keybinds) |
| HEADLIGHTS / LIGHTS | `lights_enabled` | bestätigt |
| LIGHT AMPLIFICATION | `flight.settings.flight_light_amplification` | bestätigt |
| ESP / CPL / G-SF | `flight.settings.ifcs_esp/ifcs_coupled/ifcs_g_safe` **`.enabled`** | bestätigt; `.active` fällt mit THR aus → nicht verwenden |
| GEAR | `flight.state.gear` | bestätigt inkl. DEPLOYING/RETRACTING; VTOL analog `flight.state.vtol` |
| QNTM (Button) | Warnlampe `annunciators.qdrv` = NOMINAL im Quantum-Modus | bestätigt; Schilde gehen dabei automatisch aus (wird gemeldet) |
| DOORS OPENED / LOCKED | `doors.open_state` / `doors.lock_state` | **nie gesetzt** (m80 Rampe/Kofferraum, Aurora) → bleiben vermutet |
| Power-Verteilung (+1/−1, Sensor-Wert) | – | **kein Feld** (nur kurz Warnlampe `wpn`) |
| PROX, HUD | – | nicht getestet, laut Nutzer aktuell nicht relevant |
| PTT, ITCOM, ALARM, SIL | – | kein Feld → bleiben vermutet |

- **Sitz/Schiff:** `actor.state.seat_name` + `locomotion` sofort beim
  Hinsetzen; der `vehicle`-Block (und Event `ACTOR_ENTER_SEAT`) kommt 5–7 s
  später und **nur im Sitz** – stehend im Schiff gibt es keine
  Schiffsdaten (auch keine Türen). Remote-Turret-Sitz: Daten ja, aber
  **kein** `ENTER_SEAT`-Event. `crew_role` PILOT/CREW, flackert beim
  Hinsetzen einmal kurz auf UNSPECIFIED.
- **Wirksam oder gespeichert?** Bei m80/Aurora fallen bei POWER aus alle
  Power-Bools inkl. `weapons` → wirksamer Zustand. (Abweichung bei der
  Starlancer = vertauschte Tasten beim Nutzer.) `requires` bleibt trotzdem
  für den Fallback ohne Telemetrie.
- **Vollständigkeit:** Felder mit Standardwert fehlen im Frame (proto3),
  Blöcke fehlen ganz, wenn sie nicht zutreffen (vehicle/weapons nur im Sitz).
  Einzelne Frames ohne Block kommen vor → erst nach 10 Frames als „weg“
  werten.
- **Vergleich Game.log:** Aufstehen (`ClearDriver`) und `ACTOR_LEAVE_SEAT`
  auf < 0,2 s gleich. Game.log kennt **kein Hinsetzen**, aber dafür das
  Betreten des Schiffs schon beim Öffnen von außen (Comms-Kanal) – die
  Telemetrie erst im Sitz. Game.log hat den Ausstieg aus der m80 zweimal
  **nicht** gemeldet (kein „left the channel“). Keine Power/Gear/Quantum-
  Infos im Log.
- **Schiffsnamen weichen ab:** Telemetrie `RSI_Aurora_Mk2` / `ORIG_m80`,
  Game.log-Kanal `RSI_Aurora_Mk_II` / `ORIG_M80`. Groß/klein fängt
  `resolve.js` ab, **Mk2 vs. Mk_II nicht** → in Phase 2 lösen.
- Boost-Spitzen in den Mitschnitten = Nutzer streift Shift (ignorieren).

### Phase 1 (v2.18, 2026-11-29): Widgets zeigen den echten Zustand

- **`telemetry.js`** (Main, Electron-frei): `createFrameDiffer(root)`
  dekodiert Rohframes, füllt proto3-Standardwerte innerhalb vorhandener
  Blöcke auf und liefert nur Änderungen als flache Pfade
  (`{ "vehicle.state.power.weapons": true }`); `null` = unbekannt (Block
  ≥ 10 Frames weg, Stream weg, 2 s keine Frames). Weitergeleitet werden nur
  diskrete, nicht-wiederholte Felder (bool/enum/string/int) – keine Floats,
  keine Listen (`weapons[]`), kein `force_feedback`, **kein aUEC-Stand**.
  `createTelemetryClient` verbindet neu mit Backoff 1 s → 15 s und lädt vor
  jedem Verbinden das Schema (gecacht nach Größe+mtime der Exe, ~100 ms
  beim ersten Mal, nicht blockierend) → nach einem Patch passt es
  automatisch. Status: `schema` / `connecting` (kein Spiel) / `waiting`
  (verbunden, keine Frames) / `live` / `schema-failed`.
- **`main.js`**: `updateTelemetry()` bei Start und Config-Hot-Reload
  (`config.telemetry.enabled`, optional `address` – **nur Loopback**,
  Validierung erzwingt das – und `exe`, Default `Bin64\StarCitizen.exe`
  neben dem Game.log). Eigener IPC-Kanal **`telemetry-event`** (nicht
  `game-event`: dort würde der Game.log-Cursor zurückgesetzt) +
  `get-telemetry` für eine neu geladene Seite.
- **`src/telemetryBinding.js`** (pure) + Store: Toggle-Option
  `"telemetry": "<pfad>"` oder `{ "path": …, "on": [Enum-Werte] }` (GEAR:
  DEPLOYED/DEPLOYING = an). Regeln:
  - bekannter Wert gewinnt immer (`liveToggles`), unbekannt = vermuteter
    Zustand wie bisher (Game.log + Eingaben);
  - der Live-Wert wird in `toggleStates` zurückgeschrieben (Store-
    Subscription, idempotent), damit Fallback und Per-Schiff-Speicher
    vom echten Zustand weitermachen. Ausnahme: Subsystem „aus“ bei Master
    „aus“ überschreibt den gemerkten Wert nicht (SC bringt WPN mit POWER
    zurück);
  - Deck-Tap zeigt den erwarteten Wert sofort (`pendingToggles`), bis das
    Spiel bestätigt oder **1 s** vergeht (`PENDING_MS`; 500 ms aus dem Plan
    erschien knapp) – dann wieder der Live-Wert;
  - Long-Press auf einen Live-Toggle korrigiert nichts, meldet nur
    `LIVE: <Label> IS ON/OFF (TELEMETRY)`.
- **Statusleiste:** `TELEMETRY: LIVE (n)` (n = Widgets mit Live-Wert) /
  `NO GAME` / `WAITING` / `READING SCHEMA` / `NO SCHEMA`.
- **config.json:** `"telemetry": { "enabled": true }` + Bindungen an 11
  Toggles (POWER, WPN, THR, SHLD, HEADLIGHTS, LIGHTS, LIGHT AMPLIFICATION,
  ESP, CPL, G-SF, GEAR). Ohne Bindung (unverändert vermutet): DOORS ×2,
  PROX, HUD, PTT, ITCOM, ALARM, SIL.
- **Paket:** `@grpc/grpc-js` + `protobufjs` in `dependencies`;
  `telemetry.js`/`telemetrySchema.js` in `electron-builder.yml`, und der
  node_modules-Filter lässt `@grpc`, `@js-sdsl`, `protobufjs`,
  `@protobufjs`, `long` durch. `scripts/build.mjs` prüft jetzt nach dem
  Build, dass alle Main-Module und diese Abhängigkeiten in `app.asar`
  liegen (Lehre aus v2.17.2). Aus der gebauten asar per
  `ELECTRON_RUN_AS_NODE` geladen und gegen die echte Exe getestet.
- **Tests:** `test/telemetry.test.js` (Differ gegen echte, bereinigte
  Aurora-Aufnahme `test/fixtures/telemetry/` – Hinsetzen, Flight Ready,
  POWER aus/an, Aufstehen; Client gegen einen **echten lokalen
  gRPC-Server**: live, Spiel weg → unbekannt + Reconnect, Stillstand →
  waiting, Schema fehlt), `test/telemetryBinding.test.mjs`,
  Config-Validierung, UI: `test/telemetry.render.test.py` (eigene Config).
- **Praxistest im Spiel bestanden** (Nutzer, 2026-11-29).

### Phase 2 (v2.19, 2026-11-29): Schiff, Sitz und Tastatur-Hook

- **`src/telemetryShip.js`** (pure): `seatOf` (actor-Block: sitzend,
  Rolle PILOT/CREW, Sitzname; null = unbekannt), `vehicleOf` (Klasse +
  Instanz-ID aus `vehicle.state.class_name`/`name`, nur im Sitz).
- **Theme:** `themeClassOf` = Dev-Vorschau > **sitzend: Telemetrie-Klasse**
  > Game.log-Schiff > zuletzt gesessenes Schiff (nur ohne Game.log-
  Tracking; gelöscht, wenn das Spiel weg ist). Damit wechselt das Theme
  beim Hinsetzen auch dann, wenn das Game.log den Ausstieg aus dem
  vorigen Schiff verpasst hat.
- **Mk2 vs. Mk_II:** gelöst ohne Alias-Tabelle. Die Telemetrie liefert die
  **Entity-Klasse** – dieselbe wie in den `ClearDriver`-Zeilen des
  Game.log. Neuer Test in `themes.test.mjs`: die Entity-Namen aller 11
  Schiffe aus `session-2026-09-28.log` (`ANVL_Hornet_F7A_Mk2`,
  `CRUS_Spirit_A1`, `KRIG_L22_AlphaWolf`, `ORIG_m80`, …) landen im selben
  Theme wie die Kanal-Namen. **Wichtig für neue Modell-Themes:** Key muss
  zu beiden Schreibweisen passen (Präfix, Groß/klein egal) – sonst greift
  es nur stehend oder nur sitzend.
- **Statusleiste:** sitzend `SHIP: RSI Aurora Mk2 · PILOT` (Klasse mit
  Leerzeichen, die Telemetrie hat keinen Anzeigenamen), sonst wie bisher
  der Game.log-Name.
- **Eingaben:** Weiß die Telemetrie sicher, dass man **nicht sitzt**,
  zählen Tasten/Stick nicht (P zu Fuß ändert nichts). Unbekannt (keine
  Telemetrie) = alte Regel. Ändert die Entscheidung von 2026-10-10
  (§6c „Aufstehen sperrt nicht“), deren Grund – Hinsetzen nicht
  erkennbar – damit entfällt.
- **Tastatur-Hook pausiert** (`main.js`, `updateKeyboardHook`), solange
  die Telemetrie verbunden ist (`live`/`waiting`) **und** jeder per
  Eingabe veränderbare Toggle (`action` oder Ziel eines `effects`-
  Eintrags) eine `telemetry`-Bindung hat (`inputCoveredByTelemetry` in
  `telemetry.js`). Erst wenn das Spiel weg ist (`connecting`/`off`),
  läuft er wieder – `waiting` beendet die Pause nicht (kein Flattern).
  Input-Debug zeigt dann `KB: PAUSED`. Joystick (Gamepad-API im Renderer)
  läuft weiter, er ist kein globaler Hook.
- **Bewusst nicht gebaut:** Schiffswechsel/Per-Schiff-Speicher aus der
  Telemetrie. Der Speicher hängt am Game.log-Schlüssel `<Klasse>:<Besitzer>`
  und an dessen Session/Cursor; die Telemetrie kennt keinen Besitzer, und
  für alle gebundenen Toggles liefert sie im Sitz ohnehin den echten
  Zustand. Ein verpasster Ausstieg im Game.log wirkt sich damit nur noch
  stehend aus (Theme/Name des alten Schiffs).
- **Tests:** `test/telemetryShip.test.mjs` (6), `inputCoveredByTelemetry`
  in `telemetry.test.js`, Theme-Test oben, `telemetry.render.test.py`
  Teil 2 (m80 laut Log → Aurora im Sitz → Theme/Status, gleicher Look mit
  Log-Name, P sitzend zählt, P zu Fuß nicht). **Hook-Pause nur per
  Logik-Test** – Electron-Main läuft nicht in den Tests.

### Deck-Sperre zu Fuß (v2.20, 2026-11-29)

Anlass (Praxistest v2.19): Zu Fuß öffnete ein Deck-Tap auf THR (`I`) das
Inventar – dieselben Tasten machen außerhalb des Sitzes etwas anderes.
**Nutzerentscheidung:** alles sperren, solange man nicht sitzt; Ausnahmen
per Config.

- `isLockedOnFoot(state, widget)` (`src/telemetryShip.js`): gesperrt, wenn
  die Telemetrie **sicher** „nicht sitzend“ meldet (zu Fuß, EVA, Leiter …)
  und das Widget kein `"onFoot": true` hat. Sitz unbekannt (keine
  Telemetrie, Spiel aus, Stillstand) = **nie gesperrt**. Entsperrt sofort
  beim Hinsetzen (`locomotion`), nicht erst mit dem Schiffsblock 5–7 s
  später.
- Gesperrt: `_sendKeys` schickt nichts (auch Halten bei +1/−1), Widget
  blinkt kurz rot, Statusleiste `ON FOOT - SHIP CONTROLS LOCKED`;
  gesperrte Widgets sind abgedunkelt (Opacity 0.35). Long-Press-Korrektur,
  Seiten, ⟲ und Quit bleiben (schicken keine Tasten).
- `onFoot`-Toggle **mit** `telemetry`-Bindung (Lichter): schickt zu Fuß die
  Taste, ändert aber den Schiffszustand nicht – die Taste erreicht das
  Schiff ja nicht. Ohne Bindung (PTT, HUD) flippt er wie gewohnt.
- `config.json`: zuerst `onFoot` an PTT, HAIL, HAIL LS, HUD, HEADLIGHTS,
  LIGHTS; nach dem Praxistest (Nutzer): **keine Ausnahmen** – zu Fuß ergibt
  keine der Tasten Sinn. Die Option `onFoot` bleibt für spätere Widgets.
- **Bett** (Aurora, m80) zählt laut Praxistest **nicht** als „sitzt“ –
  das Deck bleibt dort gesperrt (gewollt). Bänke/Stühle in Stationen
  ungeprüft. Turret-/Copilot-Sitz
  gelten als sitzend. Physische Tastatur/Stick werden nicht blockiert –
  nur das Deck.

### Phase 3 (v2.22, 2026-11-29): Anzeige-Widgets aus der Telemetrie

Nutzerentscheidungen: nicht steuerbare Power-Elemente aussehen **wie die
anderen** (Toggle-Optik), **neben** die anderen im Panel POWER MANAGEMENT;
Warnlampen als **eigene Reihe zwischen App-Leiste und Panels**, alle
zehn, aber konfigurierbar.

- **Indikator** = Toggle mit `telemetry` und **ohne `keys`**
  (`configValidation.js` erlaubt das nur so; `action` dann verboten).
  Tap sendet nichts (`COOLER: DISPLAY ONLY (SET IN THE GAME)`), Halten
  korrigiert nichts, zu Fuß **nicht** abgedunkelt (`isLockedOnFoot`: ohne
  Keys nichts zu sperren). Ohne Daten (stehend, kein Spiel) zeigt er
  `initial`.
- `config.json`: RADAR (`power.sensors`), COOLER (`power.coolers`),
  LIFE SUP (`power.life_support`) als vierte Spalte im Panel POWER
  MANAGEMENT (`rows: 3`).
- **Pips/Slots** (Nutzerwunsch): **nicht möglich** – 4.10 meldet nur
  an/aus je System, keine Verteilung (Phase 0, Powermanagement-Test). Bei
  jedem Patch im neuen `schema.txt` nach Pip-/Slot-Feldern suchen.
  `gravity_generators` war in allen Mitschnitten false → nicht gebaut.
- **Warnlampen-Reihe** (`src/annunciators.js` pure, `AnnunciatorBar.jsx`):
  `"annunciators": { "enabled": true, "lamps": ["pwr", …] }`, Einträge
  auch `{ "key": "qdrv", "label": "QT" }`; ohne `lamps` alle zehn in
  Cockpit-Reihenfolge, `enabled: false` oder fehlender Abschnitt = keine
  Reihe. Zustände: unbekannt (gestrichelt, blass – nicht im Sitz), OFF
  (dunkler Rahmen), NOMINAL (Theme-Farbe `active`), MINOR (gefüllt
  `warn`), MAJOR (gefüllt `danger`, blinkt). Farben folgen dem
  Schiffs-Theme. Gilt auf allen Seiten.
- Tests: `test/annunciators.test.mjs`, Validierung (Indikator, Lampen),
  `telemetry.render.test.py` Teil 4 (Lampen, Indikatoren, Dimmen zu Fuß).

### Phase 3b (v2.23, 2026-12-03): Boost, Gegenmaßnahmen, Layout

Nutzerentscheidungen: HUD-Widget **ganz raus** (Tastatur-Hook pausiert bei
Telemetrie dadurch wieder); Treibstoff **nicht**; Raketen **ganz weg**
(4.10 meldet weder Modus noch Bestand noch gewählten Typ – nur Aktionen);
Boost als Anzeige + Button; Gegenmaßnahmen: Bestand + Buttons FLARE, CHAFF,
BOTH. Tasten = SC-Tastatur-Defaults (Nutzer hat diese Aktionen nur auf dem
Stick): Boost `LeftShift` (`v_afterburner`), Flare `H`
(`v_weapon_countermeasure_decoy_launch`), Chaff `J` (`…_noise_launch`).

- **Telemetrie** (`telemetry.js`): `FLOAT_LEAVES` – ausgewählte Floats
  werden weitergereicht, gerundet auf ihren Schritt
  (`boost.reserves` in 1-%-Schritten). `KEYED_LISTS` – Listen mit einem
  Eintrag je Enum-Wert werden flach: `weapons.countermeasures.decoy.amount`
  (DECOY = Flare), `….noise.amount` (NOISE = Chaff). Fehlt der Eintrag bei
  vorhandenem Block → 0 (kurz nach dem Hinsetzen, dann der echte Wert).
- **Widget `boost`** (`BoostWidget.jsx`): Halten = Taste unten (Pointer
  Capture: Wegrutschen lässt nicht los, nur Abheben). Balken = Reserve,
  leuchtet bei `engaged`, `danger` bei `critical`, gestrichelt ohne Daten.
  Main: IPC `hold-keys`/`release-keys` über dieselbe Tasten-Queue, nur eine
  gehaltene Kombi, **Watchdog 15 s**, Loslassen bei Reload/Absturz/Quit.
  Bekannt: Während Boost gehalten wird, kommt ein Deck-Tap als Shift+Taste
  im Spiel an (wie auf der echten Tastatur).
- **Button-Option `count`** (Pfad oder Liste): Zahl(en) unter dem Label
  (`48 · 5` bei BOTH), alles 0 → gedimmt, Zahl in `danger`; Tap sendet
  trotzdem. BOTH = `["H", "J"]` als Akkord (beide Aktionen feuern).
- **Layout-Optionen**: Panel `stack: true` (unter das vorige Panel, gleiche
  Spalte; Spaltenbreite = breitestes Panel), `weight` (Breitenfaktor statt
  Spaltenzahl, auch < 1), `columnWidth` (max. Spaltenbreite bei `rows`, px).
  Widget `spaceBefore: true` (Abstand oben, 48 px), Button `span: n` (über n
  Spalten). Button mit `accent` zeigt die Farbe jetzt auch in Ruhe (Rahmen +
  Schrift) – betrifft auch SELF DESTRUCT.
- **SHIP-Seite** (nach Nutzer-Feedback): POWER MANAGEMENT (`columnWidth` 130,
  `weight` 2) | SYSTEM (`weight` 0.6 ≈ alte Breite; POWER, RESET, Abstand,
  BOOST) | COUNTERMEASURES (`columns` 2: FLARE + CHAFF nebeneinander, BOTH
  darunter über beide Spalten, rot = „Panik-Knopf“; Panel-Option `gap` 5 =
  40 px Abstand gegen Vertippen, Default 2 = 16 px) | DOORS über LIGHTS
  (`weight` 1.9). Seite FLIGHT: Panel DISPLAY nur noch NAV F.
- Tests: `test/displayValues.test.mjs`, Validierung, Differ (Fixture: 48/5),
  `test/combat.render.test.py` (Layout, Balken, Halten/Loslassen, Zählen,
  Dimmen; optional Screenshot-Ordner als Argument).

### Plan danach (Vorschläge vom 2026-11-26, vom Nutzer noch nicht im Detail abgenommen)

- ~~**Phase 2:**~~ erledigt in v2.19 (oben). Ursprünglich: Schiff/Theme aus `vehicle.state.name/class_name/manufacturer`,
  Sitz aus `ENTER_SEAT`/`LEAVE_SEAT` + `actor.state.crew_role` (schließt
  die Lücke „Hinsetzen steht nicht im Log“). Tastatur-Hook gar nicht erst
  starten, solange Telemetrie verbunden ist; Game.log + Eingaben bleiben
  Fallback und für Toggles ohne Feld.
- **Phase 3:** neue Anzeige-Widgets: Warnlampen, Treibstoff H₂/Quantum,
  Boost, Gegenmaßnahmen, Waffen-Preset (ab 5.0: Schilde, Rumpf, NAV/SCM).
- **Phase 4 (ab 5.0 LIVE):** `TriggerGameAction` mit den vorhandenen
  `action`-Namen statt Scancodes (kein Fensterfokus, keine
  Keybinding-Abhängigkeit), `ListTriggerableActions` zur Config-Prüfung;
  Scancode-Sender bleibt Fallback. Braucht
  `server.game.telemetry.trigger.actions.enabled`, vom Autor ungetestet.
- **Risiken:** API inoffiziell/undokumentiert, kann jeder Patch ändern
  (deshalb Schema aus der Exe + Fallbacks). Lesen unkritisch;
  `TriggerGameAction` ist Eingabe-Injektion über eine Spiel-Schnittstelle.
  Reddit-Post (r/starcitizen „New telemetry feature is insane“) konnte nicht
  gelesen werden (Fetch blockiert), Infos stammen aus den GitHub-Repos.

## 7. Ship-Themes (NEU v2.10)

**Ziel:** Jedes Schiff kann ein eigenes Styling haben (Farben, Formen,
Schrift, Grafik); ohne Schiff gilt der bisherige Default-Look. Themes
liegen **im Code** (bewusste Nutzerentscheidung, nicht in config.json).

### Auflösung: längster Präfix gewinnt
`currentVehicleClass` (aus dem Parser, Abschnitt 6) wird an den
Unterstrichen geschnitten; jeder Präfix mit registriertem Theme wird über
den Default gemergt, kürzester zuerst:
```
RSI_Apollo_Medivac → default ← RSI ← RSI_Apollo (← RSI_Apollo_Medivac, falls vorhanden)
MISC_Starfarer     → default ← MISC
DRAK_Cutlass_Black → default
```
Hersteller-Themes sind damit einfach der kürzeste Präfix – keine
Sonderlogik. Ein Theme listet **nur Abweichungen** (Deep-Merge).
Matching case-insensitive, nur an `_`-Grenzen.

### Aufbau
- `default.js`: alle Slots mit den Werten des v2.9-Looks. Gruppen:
  `colors` (Palette/Rollen), `font` (family/style/stretch), `radius`
  (MUI global), `panel`, `button`, `nav`, `toggle`, `art`
  (Hintergrund-CSS, Logo-Wasserzeichen), `transitionMs`.
- **Farbrollen:** Slots enthalten eine Rolle (`"line"`, `"danger"`,
  `"teal"` …) oder eine CSS-Farbe; `themeColor()` löst auf. Ein Theme,
  das nur `colors.line` ändert, färbt damit alle Slots um, die `"line"`
  nutzen. Themes dürfen eigene Rollen ergänzen (MISC: `teal`, RSI:
  `orange`/`lavender`/`navFill`).
- **Auch `accent` in config.json** akzeptiert Rollen: `"accent": "danger"`
  folgt dem Schiffs-Theme, `"accent": "#ff4d4d"` bleibt fix. Die
  Nutzer-Config nutzt jetzt `"danger"` (SELF DESTRUCT). Validierung prüft
  nur den Typ (Rollen sind Renderer-Wissen).
- **Formen:** `corner: "round" | "chamfer"` für Buttons und Nav-Buttons
  (`shape.js`). Chamfer = `clip-path`-Achteck in zwei Ebenen (Element in
  Rahmenfarbe, `::before` mit Füllung), weil CSS-Rahmen `clip-path` nicht
  folgen. Konsequenzen: **Füllfarbe muss deckend sein**, Glow
  (box-shadow) wird weggeschnitten. `fillSx()` setzt Zustandsfüllungen
  (gedrückt, Long-Press-Aufladen) für beide Formen korrekt.
- **Panel-Titel:** `titleStyle: "notch"` (Default, im Rahmen) oder
  `"header"` (im Panel, `titleAlign`, Trennlinie `divider` mit optionalen
  hellen Endstücken `dividerCaps`, optionaler `titleMarker`-Balken).
- **Toggle:** Schiene (Radius, Rahmen, Füllung wenn an), Knopf aus/an
  (Größe, Radius, Farbe, Rahmen), `glow` abschaltbar.
- **Schrift:** Bahnschrift (Windows-Systemschrift, variable Breite) – MISC
  nutzt `"Bahnschrift SemiBold Condensed"` + `font-stretch: condensed`.
  Keine Schriftdateien nötig; eigene Fonts wären lokal zu bündeln.
- **Technik:** `ShipThemeProvider` baut bei Schiffswechsel das MUI-Theme
  neu und hängt das aufgelöste Ship-Theme als `theme.ship` an. Komponenten
  lesen es per `useShipTheme()`, `styled()`-Komponenten (ToggleSwitch)
  über `({ theme }) => theme.ship`. Farbwechsel blenden über
  `transitionMs` (300 ms) über.

### Weitere Slots (v2.11, alle mit Default = bisheriger Wert, pixelgleich)
- `font.scale` (skaliert alle rem-Größen per `html { font-size }`),
  `font.letterSpacing` (Body + Toggle-Labels), `font.synthesis`
  (`"none"` = kein Fake-Bold bei Ein-Gewicht-Schriften), `font.textShadow`
  (Phosphor-Glow).
- `button.letterSpacing`, `nav.titleSpacing`, `nav.counterColor`
  (Seitenzähler), `nav.titleFill` (CSS-Hintergrund über
  `titleBackground`, z. B. Schraffur), `nav.titleMarker` (Balken links,
  per inset-Shadow → kein Layout-Shift).
- `art.overlay`: CSS-Hintergrund **über** allem (Scanlines),
  `pointer-events: none`.

### Logos (NEU v2.13)
- Dateien: `src/themes/assets/<Präfix>.svg`, Präfix in Parser-Schreibweise
  wie die Theme-Keys (`AEGS`, `CNOU`, `XNAA`, … – nicht `AOPOA`/
  `Consolidated_Outland`). Längster Präfix gewinnt (`logoFor`), also ist
  ein Modell-Logo `ORIG_M80.svg` möglich. Funktioniert **unabhängig von
  den Themes**: ARGO/BANU/… haben ein Logo, aber (noch) kein Theme → Logo
  über dem Default-Look.
- Ordner ist **gitignored** (Nutzerentscheidung). Deshalb kein `import`,
  sondern `import.meta.glob` in `logos.js` – fehlende Dateien = kein Logo,
  Build bricht nicht (verifiziert durch Build ohne Ordner).
- Darstellung: **Silhouette per CSS-Maske** in `art.logoColor` (Rolle,
  Default `"line"`), weil die meisten Quell-Logos schwarz/mehrfarbig sind
  und auf dunklem Grund unsichtbar wären. `logoColor: null` → Originalfarben
  als `<img>`. Weitere Slots: `art.logo` (`null` = automatisch, `false` =
  aus, String = feste URL; `withLogo`), `art.logoHeight` (max. 200 px,
  schrumpft auf ≤ 80 % Panelhöhe / 90 % Breite), `art.logoOpacity` (0.12).
  Position: **zentriert in jedem Panel** (`Panel.jsx`, seit v2.13.1; vorher
  einmal unten rechts in `App.jsx`), hinter den Widgets (Grid + Header-Titel
  sind `position: relative` und malen dadurch darüber). UI-Test prüft ein
  Logo pro Panel und Mittelpunkt = Panel-Mittelpunkt.
- **Falle:** `mask-image` wird im CORS-Modus geladen – `file://`-URLs (so
  lädt die gepackte App!) scheitern daran still. Deshalb werden die SVGs als
  `?raw` geladen und als **Data-URL** (`svgDataUrl`) eingebettet (~100 KB
  im Bundle).
- **Gebündelte Schriften** (OFL, per `@fontsource/*` in `main.jsx`
  importiert, offline): `VT323` (DRAK), `Share Tech Mono` (ANVL). Theme-
  Dateien selbst importieren nichts (Node-Tests laden sie).

### Vorhandene Themes (Referenz: `design-examples/`)
Grundsatz (Nutzerentscheidung v2.11): Themes gelten pro **Hersteller**,
sobald ein Schiff als repräsentativ bestätigt ist; abweichende Cockpits
bekommen ein Modell-Theme obendrauf.

| Key | Datei | Look |
|---|---|---|
| `AEGS` | manufacturers/AEGS.js | Gladius = Sabre: Navy-Glas, Türkis-Linien, grau-türkise Rechteck-Buttons, Gelb = gewählt, schraffierter Titelbalken mit hellem linken Rand, Pillen-Toggles (grün an, blassblauer Punkt aus) |
| `ANVL` | manufacturers/ANVL.js | Hornet Mk II: mintgrüner CRT, Scanlines + Glow, Share Tech Mono, eckige Buttons, Rechteck-Toggles mit quadratischem Knopf |
| `CRUS` | manufacturers/CRUS.js | A1 Spirit: Blau, Navy-Buttons mit blauem Rand/Text, Gelb = gewählt, grauer Titelbalken. **Bewusst nicht kursiv** (Kursiv in den Screenshots ist Perspektive – Nutzer) |
| `DRAK` | manufacturers/DRAK.js | Corsair: Bernstein-CRT, VT323 (scale 1.4), Orange/Gelb auf Oliv-Braun, Titelbalken gelb mit dunkler Schrift, eckige Toggles, Scanlines |
| `KRIG` | manufacturers/KRIG.js | L-21 Wolf (L-22 laut Nutzer gleich; deren Screenshots sind Kopien): Schwarz/Türkis/Beige, runde Buttons mit hellem Rand, kleine Pillen-Toggles |
| `MISC` | manufacturers/MISC.js | warmes Oliv + Punktraster, Gold (Titel/Linien mit hellen Endstücken, zentriert), Türkis (Buttons/Nav, Toggle-an-Schiene), weißer Knopf an / goldener Punkt aus, condensed, rund, kein Glow. Nutzer hat bestätigt: Starfarer sieht wie Starlancer aus → Hersteller-Theme |
| `ORIG` | manufacturers/ORIG.js | 400i: Formen des Default-Looks (der ursprünglich nach der 400i entstand), auf Nutzerwunsch blauer; blauer Titelbalken |
| `ORIG_M80` | ships/ORIG_M80.js | auf ORIG: blassblau/weiß über rotem Cockpit-Schimmer, abgerundete Rechtecke, violetter Titelmarker, Gelb = gewählt, Pillen-Toggles weiß an |
| `RSI` | manufacturers/RSI.js | Apollo = Aurora Mk II → Formen in v2.11 von `RSI_Apollo` hochgezogen (Datei gelöscht, pixelgleich): achteckige Buttons, abgeschrägte Nav, Titel mit orangem Marker, eckige Toggles (weiß an, rot aus) |
| `RSI_Constellation` | ships/RSI_Constellation.js | Andromeda: setzt RSI-Formen zurück auf rund, Lavendel-Rahmen, `notch`-Titel wie das SCREENS/CARGO-BAY-Seitenpanel, blauer Titelbalken, Toggles orange an |

Klassennamen aller Theme-Hersteller (AEGS, ANVL, CRUS, DRAK, KRIG, MISC,
ORIG, RSI) sind seit v2.12 **im echten Log belegt** und per Fixture-Test
gepinnt (`themes.test.mjs`: echte Session → erwartete Theme-Kette). Neue
Hersteller (ARGO, CNOU, …) weiterhin beim ersten Einsteigen über StatusBar
(`SHIP: …`) bzw. `[gamelog]`-Konsolen-Log prüfen.

### Neues Theme anlegen
1. Datei unter `manufacturers/<CODE>.js` bzw. `ships/<Klasse>.js`, nur
   Abweichungen vom Default (Vorlage: bestehende Themes).
2. In `registry.js` eintragen – Key = Präfix in Parser-Schreibweise
   (Hersteller-Code + Anzeigename mit `_`, z. B. `DRAK_Cutlass`).
3. `npm run dev` → **Dev-Theme-Wähler** in der StatusBar (gestrichelt,
   nur im Dev-Build) antippen, um ohne Spiel durch alle Themes zu
   schalten. Oder `npm run build && python test/screenshots.py <dir>
   DRAK_Cutlass_Black` für PNGs.
4. `npm test` – `themes.test.mjs` prüft alle registrierten Themes auf
   unbekannte Farbrollen (Tippfehler).

## 8. Interaktionsmodell der Widgets (Stand v2.9)

- **Momentan-Buttons**: feuern auf **pointerdown** (minimale Latenz).
- **Cycles** (NEU v2.21, `CycleWidget.jsx`): `"states": ["1ST", "3RD"]`
  (2–6 Labels), `"initial"` = Index. Tap (pointerup) = Taste senden + zum
  nächsten Zustand (rundum), Halten = weiterschalten **ohne** Taste
  (Korrektur, Meldung `MANUAL: HUD → 3RD`). Zustand vermutet (kein
  Telemetrie-Feld für die Kamera), liegt als **Index in `toggleStates`**
  → Per-Schiff-Speicher, Snapshot, ⟲-Reset und Hot-Reload gelten
  automatisch; `mergeRemembered` (`gameEvents.js`) verwirft Werte, die
  nicht mehr zum Widget passen (Typ geändert, weniger Zustände). Kein
  `telemetry`/`requires`. Zu Fuß gesperrt wie alle Widgets.
  **HUD (F4):** im Schiff laut Nutzer nur 2 Zustände (1ST/3RD), zu Fuß 3 –
  zu Fuß ist das Deck gesperrt, also `["1ST", "3RD"]`. Das Spiel behält
  die Ansicht beim Aufstehen → kein Reset beim Hinsetzen.
  **Nach dem Praxistest (v2.22):**
  - `"action": "v_view_cycle_fwd"` – F4 auf der Tastatur **und**
    Stick-Button 16 (laut `actionmaps.xml` des Nutzers) schalten das Deck
    mit (`applyActions` steppt Cycles; Tastatur-Default F4 in
    `DEFAULT_KEYBOARD_BINDINGS`). Deck-Tap steppt genau einmal.
    **Folge:** `inputCoveredByTelemetry` ist mit dieser Config `false` →
    der **Tastatur-Hook pausiert nicht mehr** bei Telemetrie (sonst sähe
    das Deck F4 nicht). Zu Fuß zählen Eingaben weiterhin nicht – F4 zu
    Fuß (3 Ansichten) wird also nicht mitgezählt; Abweichung per Halten
    korrigieren.
  - `"global": true` (Toggles/Cycles): Zustand gehört dem Spieler, nicht
    dem Schiff – Schiffswechsel/Aussteigen/Zerstörung lassen ihn stehen
    (`keepGlobal` in `applyGameEvent`); Tod und Spielneustart setzen ihn
    zurück. Grund: Praxistest zeigte nach Schiffswechsel wieder 1ST,
    das Spiel nimmt die Ansicht aber mit.
- **Toggles** (`useTapOrHold`, geändert in v2.9):
  - **Tap** (loslassen vor 600 ms): Keys senden + vermuteten Zustand
    flippen. Feuert jetzt auf **pointerUP** – bewusster Trade-off, ohne
    den Hold nicht erkennbar wäre; Zustand flippt weiterhin nur bei
    erfolgreichem Versand (kein Drift bei Sende-Fehlern).
  - **Hold** (≥ 600 ms): `correctToggle` – vermuteten Zustand flippen
    **ohne Tastenversand** (Drift-Korrektur pro Widget, z. B. nach
    Ship-Power-Off oder Direkteingabe an der Tastatur). Track lädt sich
    dabei amber auf (Theme-Rolle `warn`, gleiche Farbsprache wie Reset), Meldung
    `MANUAL: <Label> → ON/OFF` in der StatusBar. Loslassen nach dem Hold
    ist ein No-op; Wegziehen vor dem Loslassen bricht ab.
- **Buttons mit `hold`** (v2.14, Power-Seite): gleiche Tap-oder-Hold-Logik
  wie Toggles (`useTapOrHold`, 600 ms). **Tap** feuert beim Loslassen und
  sendet die Keys normal (~30 ms). **Halten** sendet `hold.keys` (Default:
  dieselben Keys) **`hold.holdMs` lang gedrückt** (Default 800 ms,
  `DEFAULT_BUTTON_HOLD_MS` in `store.js`) – so löst SC die Hold-Aktion aus
  (+1 = F5 tippen, MAX = F5 halten). Rahmen lädt sich dabei amber auf.
  Buttons **ohne** `hold` feuern unverändert auf pointerdown.
  **Im Spiel bestätigt (2026-10-08):** 800 ms Halten löst MAX/MIN aus.
- **Reset-Button ⟲** (Nav-Leiste): Long-Press setzt **alle** Toggles auf
  `initial` zurück, ohne Tastenversand (Rundumschlag-Variante).
- **Quit-Button ⏻**: Long-Press-gesichert (Touch-Fläche, Handballen).
- Fehler-Feedback am Widget (roter Track) hat Vorrang vor dem
  Holding-Feedback.

## 9. Bekannte Einschränkungen / bewusste Trade-offs

- Toggle-Zustand ist weiterhin **lokal geraten** – Game.log liefert nur
  Trigger. Drift ist jetzt aber pro Widget (Long-Press) oder komplett
  (⟲) manuell korrigierbar.
- Toggle-Tap feuert auf pointerup statt pointerdown (siehe Abschnitt 8).
- Exoten-Keys ohne Scancode-Mapping (Pause, Fn, …) sind nicht mehr
  sendbar – für SC-Binds irrelevant; bei Bedarf Scancode in `SCANCODES`
  nachtragen (+ Test).
- Kein Power-Dreieck/Slider-Widget (weiterhin "Could have").
- Kein visueller Editor – Config per Hand, Hot-Reload macht das komfortabel.
- Per-Schiff-Zustände überleben App-Neustarts nur **innerhalb derselben
  Spielsession** (Abschnitt 6a); Ctrl+Alt+Q kann die letzten ≤ 400 ms
  Änderungen verlieren (Quit-Button nicht).
- Schiffserkennung hängt am **englischen** Kanal-Text und am
  Anzeigenamen; `MANUFACTURER_CODES` ist für Hersteller ohne Theme
  (ARGO, CNOU, …) noch nicht im echten Log belegt.
- Spielende wird nicht erkannt: Wer SC im Schiff sitzend beendet, sieht
  beim nächsten App-Start (ohne laufendes Spiel) weiter dessen Theme, bis
  SC startet und den Log leert. Bewusst so belassen (Nutzer, 2026-10-10).
  Falls nötig: `<SystemQuit> CSystem::Quit` (sauberes Beenden) bzw.
  `[CSessionManager::RequestFrontEnd] Started` (Hauptmenü) stehen im Log;
  Absturz hinterlässt nichts (dann nur Prozess-Check `StarCitizen.exe`).
- Chamfer-Formen: nur deckende Füllungen, kein Glow (siehe Abschnitt 7).
- Logo-Dateien liegen nur lokal beim Nutzer (gitignored) – ein frischer
  Clone baut, zeigt aber keine Logos.

## 10. Testing

```bash
npm test        # 184 Unit-Tests: Config-Validierung (32), Game.log-Parser/
                # Pipeline/Tailer (36), Event→Toggle-Logik + Persistenz (24),
                # Ship-Themes + Logos (16), Scancode (10), Input (9),
                # actionmaps (8), Input-Aktionen (10), Telemetrie-Schema (7),
                # Telemetrie-Client (11, mit lokalem gRPC-Server),
                # Telemetrie-Bindung (10), Telemetrie-Schiff/Sitz (7). Reines Node, plattformunabhängig.
npm run test:ui # Headless-Playwright: Rendering/Toggle (Tap +
                # Long-Press-Korrektur)/Nav/Reset/Quit/Error,
                # Config-Hot-Reload, Game-Event-Pfad + Theme-Wechsel +
                # Persistenz in der echten UI (braucht Python + Playwright
                # + npm run build)
python test/screenshots.py <dir> [Klasse ...]
                # kein Test: PNGs aller Seiten (Default + je Schiff), für
                # Pixelvergleiche vor/nach Refactorings und Theme-Design
```
Alle Suiten liefen beim Stand v2.17 grün (Playwright gegen frischen Build).
**Stand v2.22:** alle Unit-Tests und **alle fünf** Playwright-Suiten grün.
`render`/`hotreload`/`gamelog.render` waren seit dem Config-Update d05c52f
rot (lasen die Nutzer-`config.json`, erwarteten SAFETIES/OVRCLK) und laden
jetzt `test/fixtures/ui-config.json`. Neue Suiten immer mit eigener
Config bauen. Die Reparatur deckte einen echten v2.19-Fehler auf:
`themeClassOf` ignorierte das Game.log-Schiff, solange der Watcher-Status
noch nicht angekommen war (getrennte IPC-Nachrichten) → behoben, Test.
`render.test.py` entfernt `input` aus der geladenen Nutzer-Config – die ist
lokal oft zum Testen aktiv und brach sonst den Opt-in-Check.
**Windows-Konsole:** Die Suiten geben `✓` aus – ohne
`PYTHONIOENCODING=utf-8` (bzw. `chcp 65001`) bricht Python mit
`UnicodeEncodeError` (cp1252) ab, obwohl der Test selbst grün wäre.
Auf der Nutzer-Maschine: `python` (nicht `python3` – unter Windows ein
Store-Alias ohne Python dahinter; `test:ui` ist entsprechend umgestellt),
Playwright via `pip install playwright` + `python -m playwright install
chromium` installiert.

**Pixelgleichheit beim Theme-Umbau:** Vor dem Umbau Referenz-PNGs des
Default-Looks aufgenommen; nach jeder Stufe (Infrastruktur, erweiterte
Slots, Themes) byte-identisch verglichen – der Default-Look ist durch
v2.10 unverändert.

**Gelernte Lektion (v2.4, in v2.9 erneut relevant geworden):** Nach
UI-Verhaltensänderungen `dist/` neu bauen **und** die Playwright-Suiten
anfassen, bevor ein Stand als "grün" gilt. Der Wechsel des Toggle-Taps
auf pointerup hat erwartungsgemäß alle Toggle-Interaktionen in den
UI-Tests gebrochen (dispatchten nur `pointerdown`) – Suiten wurden auf
down+up-Taps umgestellt und um Long-Press-Assertions erweitert
(pointerdown allein sendet nichts; Hold flippt ohne Keys; Release nach
Hold ist kein zweites Toggle).

## 11. Offene/nächste Schritte

0. **Stand 2026-12-03 – hier weitermachen.** v2.23 **committet** (`179140f`), noch
   ungetestet im Spiel (Boost, Gegenmaßnahmen, Layout-Umbau, HUD entfernt – Abschnitt
   6d „Phase 3b“). 187+ Unit-Tests + 6 UI-Suiten grün.

   Praxistest v2.22 (Nutzer, 2026-12-03): F4 synchron ✓, Indikatoren ✓,
   Warnlampen ✓; HUD nach Schiffswechsel wieder zurückgesetzt → erledigt
   durch Entfernen des HUD-Widgets.

   **Aufgaben Nutzer:**
   - [ ] Praxistest v2.23: BOOST halten → Schiff boostet, Balken sinkt,
     Loslassen beendet; FLARE/CHAFF/BOTH lösen aus, Zahlen zählen runter,
     leer = gedimmt; Layout auf dem Edge ok (Gewichte in `config.json`).
   - [ ] Test mit `"telemetry": { "enabled": false }` (weiter offen).

   **Aufgaben Agent:**
   - [x] v2.23 committet (`179140f`).
   - [ ] Später: Raketen, sobald ein Patch Modus/Bestand liefert (bei jedem
     Patch `schema.txt` prüfen); Pips ebenso.
1. ~~Praxistest Default-Patterns~~ → Game.log-Tracking läuft produktiv
   (Config enabled mit echtem Pfad + Handle). Bei Patch-Drift: echte
   Log-Zeilen mit `DEFAULT_PATTERNS` abgleichen, per Config überschreiben.
2. ~~Long-Press-Korrektur~~ → erledigt in v2.9.
3. ~~`vehicleMemory` persistieren~~ → v2.12 (`deck-state.json`, Abschnitt 6a).
   Praxistest: im Schiff Toggles setzen, App beenden/neu starten → Zustand
   und Theme müssen sofort wieder da sein.
4. **Power-Management** – Phase A erledigt (v2.14), Phasen B/C offen.
   **Entscheidung (2026-10-06):** kein Pip-/Balken-Zustand. Grund: Der
   Power-Zustand ist nicht auslesbar, und die Pip-Zahl hängt vom verbauten
   Power Plant ab. Geprüft: Game.log enthält **keine** Schiffskomponenten
   (`AttachmentReceived`/`EquipItem` nur für Spieler-Ausrüstung, 0 Treffer
   für `POWR_`/`hardpoint`); erkul/scunpacked/star-citizen.wiki kennen nur
   Standard-Loadouts. Daher nur zustandslose Aktionen.
   - **Umgesetzt (Seite POWER, letzte Seite):** Panel POWER MANAGEMENT mit
     `rows: 3` – je System eine Spalte +1 (F5/F6/F7, Halten = MAX) / −1
     (LeftAlt+F‹n›, Halten = MIN) / On-Off-Toggle (`v_power_toggle_*`:
     WPN P, THR I, SHLD O). Panel SYSTEM: Toggle POWER (U,
     `v_power_toggle`) + Button RESET (F8, `v_engineering_assignment_reset`).
     Alle Binds = SC-Tastatur-Defaults (Nutzer hat für diese Aktionen nur
     Joystick-Binds umgelegt, siehe `actionmaps.xml`).
   - **Nicht umgesetzt:** Quantum, Radar, Cooler, Life Support – dafür gibt
     es in SC (4.10) keine Keybinds, nur MFD-Bedienung
     (`v_cooler_throttle_up/down` ist Altbestand, Wirkung unklar). Vom
     Nutzer in den Keybindings nachgesehen (2026-10-08): keine vorhanden.
   - **Praxistest (2026-10-08):** Halten 800 ms → MAX/MIN funktioniert.
     Frisch ausgeparkte Schiffe sind **aus** – `initial: true` der
     Power-Toggles ist also falsch. Er stimmt nur zufällig nach Flight Ready
     (Default `RightAlt+R`, `v_flightready`), das alles einschaltet.
     Nutzerwunsch für Phase C: mit Power **aus** starten, Flight Ready
     erkennen und dann die Toggles auf an setzen.
   - **Phase B (v2.15):** siehe Abschnitt 6b, im Spiel bestätigt.
   - **Phase C (v2.16):** siehe Abschnitt 6c. **Praxistest 2026-10-10:**
     Apollo/M80 starten aus ✓, jede Taste/jeder Stick-Button schaltet ✓,
     Flight Ready → alles an ✓, aber U brachte WPN/SHLD nicht mit → v2.17
     (`requires`, `once`). Vom Pilotensitz aufgestanden zählen Tasten weiter
     – bewusst so belassen (Abschnitt 6c).
   - **Praxistest v2.17 (2026-10-12):** frisches Schiff, U → WPN + SHLD an,
     THR aus ✓; U aus/an → vorheriger Stand ✓; P/I/O bei Power aus → nichts
     ✓. Flight Ready am Stick ein zweites Mal → im Spiel wieder alles an,
     Deck blieb aus → v2.17.1: `once` aus der Config entfernt.
   - Offen aus 2026-10-05: Reset-Werte nach F8, Kopplung der Kanäle.
5. Formular-basierter Editier-Modus in der App (schreibt config.json).
6. ~~`electron-builder`-Packaging~~ → erledigt (Commit `bef1fff`, war im
   Handover nicht nachgetragen): `npm run dist` / `dist:portable` /
   `dist:installer` / `dist:dir` → `release/`; koffi per `asarUnpack`,
   nur win32_x64-Prebuild. Details in README und `electron-builder.yml`.
7. ~~Praxistest v2.10 im Spiel~~ → Erkennung mit Log vom 2026-09-28 belegt
   (Abschnitt 6). Offen bleiben die nicht geloggten Fälle: Tod,
   Zerstörung, Spielneustart, Wiedereinstieg nach erneutem Ausparken.
8. ~~Hersteller-Logos~~ → v2.13 (15 Hersteller, Silhouette in Theme-Farbe).
   Offen: Rückmeldung des Nutzers zu Größe/Deckkraft/Position auf dem Edge
   (pro Theme über `art.logo*` einstellbar).
9. ~~Weitere Ship-Themes~~ → v2.11 (AEGS, ANVL, CRUS, DRAK, KRIG, ORIG,
   ORIG_M80, RSI_Constellation). Klassennamen in v2.12 belegt; Rückmeldung
   des Nutzers zur Wirkung auf dem Edge steht noch aus.
10. ~~Eigene Schriften~~ → VT323 + Share Tech Mono gebündelt (v2.11).

## 12. Bisheriger Gesprächsverlauf (Kurzfassung, chronologisch)

1. Ausgangsfrage: eigenes Tastensende-Tool fürs Xeneon Edge, GameGlass-artig.
2. Empfehlung Electron + nut.js statt AutoHotkey/robotjs; Klärung Star
   Citizen + EAC (Keyboard-only ist sicher).
3. Vanilla-JS-Version gebaut, dann auf Wunsch zu React + Zustand + MUI
   migriert.
4. Bug: Tasten kamen nirgends an → Fokus-Diebstahl durchs Electron-Fenster
   → Fix `focusable: false`.
5. Cockpit-Panel-Optik nach Screenshots des Nutzers: Schema
   `pages/panels/widgets`, Toggles, Seitennav; mit Playwright verifiziert.
6. Code-Review (Rolle: kritischer Entwickler) → 14 Punkte, 12 umgesetzt
   inkl. Tests.
7. Bug: Config im Dev-Betrieb nie aktualisiert → Dev/Prod-Pfadtrennung +
   Hot-Reload gebaut und getestet.
8. Gesamter Code auf Englisch übersetzt, alle Tests erneut grün.
9. Separate Recherche: kein API-Zugriff auf SC-Gamestates; Game.log als
   Event-Trigger identifiziert (eigenes Handover-Dokument).
10. **v2.4**: Game.log-Integration für Toggle-Reset/-Restore
    (Instanz-ID-Ansatz, Per-Schiff-Memory, konfigurierbare Patterns).
    Dabei stale `dist/` + gebrochene Alt-Tests gefunden und gefixt.
11. **v2.5–v2.7** (aus dem Code rekonstruiert, Session ohne Handoff-Update):
    Reset-Button ⟲ mit Long-Press-Guard, `useLongPress`-Hook,
    Verzeichnis- statt Datei-Watching für Hot-Reload, Watcher-Neustart
    bei jedem did-finish-load, echte Nutzer-Config statt Platzhalter.
12. **v2.8**: Nutzer meldet: RCtrl/RAlt kommen im Spiel als LCtrl/LAlt an
    → Extended-Flag-Diagnose, `scancodeSender.js` (koffi/SendInput) als
    bevorzugter Pfad mit nut.js-Fallback, 9 neue Unit-Tests,
    Struct-Layout verifiziert. **Vom Nutzer im Spiel bestätigt.**
13. **v2.9**: nut.js komplett entfernt (Validierung gegen
    Scancode-Tabelle, Namensstabilitäts-Test); Long-Press auf Toggles =
    manuelle Zustandskorrektur ohne Tastenversand (`useTapOrHold`,
    `correctToggle`, amber Holding-Feedback, StatusBar-Meldung);
    Toggle-Tap bewusst auf pointerup verlegt; alle drei Playwright-Suiten
    entsprechend angepasst und erweitert. 47 Unit-Tests + 3 UI-Suiten grün.
14. **v2.10**: Nutzerwunsch „Styling je nach aktuellem Schiff“. Erst
    Rückfragen + Vorschläge, dann gemeinsam festgelegt (Themes im Code,
    Modell mit Hersteller-Fallback, Farben + Formen/Schrift + Grafik,
    Default bei allen Verlassen-Events, fremde Schiffe ebenfalls, nur
    englischer Client, Dev-Vorschau). Analyse der echten Game.log ergab:
    `OnEntityEnterZone` fehlt komplett → Schiffserkennung war tot.
    Neue Erkennung über den Schiffs-Chatkanal (Idee aus verselink) +
    Ausparken/Einlagern/ClearDriver für frische Instanzen (Phase 1, mit
    Replay der echten Session getestet). Theme-Infrastruktur ohne
    sichtbare Änderung, pixelgleich verifiziert (Phase 2). Themes MISC
    (Hersteller, Starlancer = Starfarer laut Nutzer), RSI, RSI_Apollo nach
    Referenzbildern + Dev-Theme-Wähler (Phase 3). `accent` in config.json
    akzeptiert Farbrollen. 78 Unit-Tests + 3 UI-Suiten grün.
15. **v2.11**: Nutzer liefert Screenshots weiterer Schiffe. Rückfragen →
    Entscheidungen: Hersteller-Themes ja, CRUS nicht kursiv, 400i blauer,
    L-22 = L-21, Pixel-/Mono-Schriften bündeln. Neue Slots (pixelgleich
    verifiziert), 8 neue Themes, RSI_Apollo in RSI aufgegangen (Aurora
    gleich). 80 Unit-Tests + 3 UI-Suiten grün (UI-Suite prüft zusätzlich
    Modell-Theme RSI_Constellation über RSI).

16. **Packaging** (Commit `bef1fff`, ohne Handoff-Update): electron-builder,
    NSIS-Installer + portable .exe, `scripts/build.mjs`.
17. **v2.12**: Nutzer liefert neue Game.log (Session mit allen Theme-
    Schiffen) → per Replay durch den echten Parser geprüft: alles korrekt,
    als Fixture-Test übernommen. Dann Persistenz der Per-Schiff-Zustände:
    Cursor-Konzept (Session + Zeile je Event), Snapshot in userData,
    Event-Queue beim Start; behebt nebenbei den Hot-Reload-Replay-Bug.
    94 Unit-Tests + 3 UI-Suiten grün.
18. **v2.13**: Nutzer liefert 15 Hersteller-Logos (SVG, teils schwarz,
    teils mehrfarbig) und ignoriert den Ordner in Git. Silhouette per
    CSS-Maske in Theme-Farbe (Vorschau aller Logos vorab geprüft),
    Data-URLs wegen CORS/`file://`, Auswahl per Präfix auch ohne Theme.
    97 Unit-Tests + 3 UI-Suiten grün.
19. **v2.13.1**: Nutzerwunsch: Logos zentriert in jedem Panel statt einmal
    unten rechts. Wasserzeichen von `App.jsx` nach `Panel.jsx` verschoben,
    UI-Test um Zentrierungs-Check erweitert. Alle Suiten grün.
20. **v2.14**: Power-Management. Recherche: Komponenten/Power-Zustand nicht
    auslesbar (Game.log, erkul) → zustandslose Buttons. Für Quantum/Radar/
    Cooler/Life Support keine Keybinds gefunden → vorerst nur WPN/THR/SHD.
    Neu: `hold` für Buttons (Tap = +1, Halten = MAX/MIN per langem
    Tastendruck), Panel-Option `rows` (Spalten wie im MFD), Seite POWER.
    Bestehende Seiten pixelgleich (nur Seitenzähler 1/3 → 1/4).
    101 Unit-Tests + 3 UI-Suiten grün. Nächstes: Phase B (Eingaben mitlesen).
21. **v2.15**: Phase B. Erst Spike auf dem Zielsystem (Hook im Worker,
    Timing, Injected-Flag), dann eingebaut: `inputHook.js`/-Worker,
    `src/joystick.js`, Debug-Zeile, Config `input`. Eigene Tasten per
    `dwExtraInfo` markiert. `scripts/build.mjs` führt jetzt auch
    `themes.test.mjs` aus (fehlte). 111 Unit-Tests + 3 UI-Suiten grün,
    Hook auch aus asar geprüft. Nutzer-Config: `input` aktiviert für Test.

22. **v2.16**: Praxistest v2.14/v2.15 bestanden (MAX/MIN per Halten,
    Tasten + Joystick kommen bei SC im Vordergrund an, Button-Nummern = SC).
    Erkenntnisse: Schiffe starten aus, Flight Ready = `RightAlt+R` und nur
    Einschalter, Master-Power behält Einzelzustände. Phase C gebaut:
    `actionmaps.js`, `src/inputActions.js`, `action`/`effects` in der
    Config, Power-Toggles `initial: false`. 128 Unit-Tests + 3 UI-Suiten
    grün, Electron-Smoke-Test mit echter actionmaps.xml ohne Warnungen.

23. **v2.17**: Praxistest Phase C (siehe §11.4). Rückfragen → Entscheidungen:
    frisches Schiff zeigt alles aus, U bringt WPN + SHLD (THR nicht), P bei
    Power aus wirkt nicht, Flight Ready nur einmal je Schiff, Aufstehen sperrt
    nichts. Spielende-Erkennung (`SystemQuit`) bewusst nicht gebaut (§9).
    Neu: `requires` an Toggles, `once` in `effects`. 133 Unit-Tests + 3
    UI-Suiten grün.

24. **v2.17.1**: Praxistest v2.17 bestanden bis auf Flight Ready: SC lässt
    es (am Stick) beliebig oft zu. `"once"` aus `effects.v_flightready`
    entfernt, Tests angepasst (Flight Ready wirkt jedes Mal; `once` per
    synthetischer Config weiter getestet).

25. **v2.17.2**: Portable-Build startete nicht ("Cannot find module
    './actionmaps'"): `actionmaps.js` stand nicht in der `files`-Liste von
    `electron-builder.yml`, im Dev-Modus fiel das nicht auf. Eingetragen.
    Neue Main-Process-Module müssen immer dort ergänzt werden.

26. **Telemetrie Phase 0 → 1 (2026-11-26/29)**: Schema aus der Exe +
    Recorder (Phase 0, Commit ae1486e). Nutzer hat die Telemetrie
    eingeschaltet und drei Mitschnitte mit Marken gemacht (Starlancer mit
    vertauschten Tasten, m80, Aurora Mk2); Auswertung + Game.log-Vergleich
    in §6d. Türen und Power-Verteilung liefert 4.10 nicht, PROX/HUD laut
    Nutzer nicht relevant. **v2.18** = Phase 1: `telemetry.js`,
    `src/telemetryBinding.js`, `telemetry`-Bindung an 11 Toggles,
    Statusleiste, Paket-Prüfung in `build.mjs`. 163 Unit-Tests +
    Telemetrie-UI-Suite grün, `dist:dir`-Build verifiziert.

27. **v2.19 = Telemetrie Phase 2** (2026-11-29): Praxistest v2.18 vom
    Nutzer bestanden. Theme/Statusleiste aus dem Sitz, Mk2/Mk_II über die
    Entity-Klasse gelöst (Test mit allen 11 Schiffen), Eingaben zu Fuß
    gesperrt, Tastatur-Hook pausiert bei verbundener Telemetrie.
    Per-Schiff-Speicher bleibt beim Game.log. 171 Unit-Tests +
    Telemetrie-UI-Suite grün, `dist:dir` verifiziert.

28. **v2.20 = Deck-Sperre zu Fuß** (2026-11-29): Praxistest v2.19
    bestanden; dabei THR-Tap zu Fuß → Inventar. Konsequenzen besprochen
    (sperrt nur bei sicherem „steht“, Hinsetzen entsperrt sofort, Bänke
    ungeprüft, nur das Deck), Nutzer: alles sperren, Ausnahmen PTT, HAIL,
    HUD, Lichter. `onFoot` an Widgets. 173 Unit-Tests + Telemetrie-UI-Suite
    grün.

29. **v2.21 = Cycle-Widget + UI-Tests repariert** (2026-11-29): Praxistest
    v2.20 bestanden; Nutzer: zu Fuß ergibt keine Taste Sinn → alle
    `onFoot`-Ausnahmen entfernt (v2.20 so committet). HUD wird Cycle
    (Nutzer: 1ST/3RD, im Schiff nur 2 Zustände, Ansicht bleibt beim
    Aufstehen). Alte Playwright-Suiten auf `test/fixtures/ui-config.json`
    umgestellt, dabei Theme-Fallback-Fehler aus v2.19 gefunden und
    behoben. 176 Unit-Tests + 5 UI-Suiten grün.

30. **v2.22 = Praxistest-Fixes + Phase 3** (2026-11-29): HUD-Cycle synchron
    mit F4/Stick (`action`), Ansicht spielerweit (`global`); Indikatoren
    RADAR/COOLER/LIFE SUP (Toggle ohne Keys) im Powermanagement; Pips
    nicht verfügbar (kein Feld); Warnlampen-Reihe, konfigurierbar. v2.21
    ging nie als eigener Commit raus. 184 Unit-Tests + 5 UI-Suiten grün.

## 13. Hinweise für den nächsten Agenten

- Nutzer ist **fit in JavaScript**, etwas Erfahrung mit AutoHotkey. Mag
  kurze, klare Erklärungen, testet aktiv selbst (Notepad++, echtes Spiel)
  – der RCtrl→LCtrl-Bug wurde vom Nutzer im Spiel gefunden, der Fix von
  ihm dort verifiziert.
- Nutzer reagiert gut auf **proaktive Vorschläge mit Begründung** ("ich
  würde X tun, weil Y") statt nur Rückfragen; begrüßt Rückfragen aber
  explizit bei mehrdeutigen Architekturentscheidungen.
- Code wurde bei jeder Iteration **tatsächlich gebaut und getestet**
  (npm run build, Node-Unit-Tests, Playwright headless mit gemockter
  `window.scDeck`-Bridge) – dieses Verifikationsniveau beibehalten.
  Grenze des Sandboxings: Electron-Runtime und der koffi/user32-Teil
  laufen nur auf dem Windows-Zielsystem; hier verifizierbar per
  Syntax-Check, Logik-Tests und Struct-Layout-Test.
- Beim Weiterarbeiten das **gesamte Projekt** übernehmen: main.js,
  scancodeSender.js, gamelog.js, store.js, gameEvents.js und
  configValidation.js sind eng verzahnt (Key-Namensschema, Event-Typen,
  Config-Schema, IPC-Kanäle `config-changed` / `game-event`).
- **Jedes Event trägt `{ session, line }`**, und der Renderer überspringt
  Bekanntes. Wer neue Event-Quellen baut (nicht aus einer Log-Zeile), muss
  sie entweder ohne `session` schicken (gilt immer) oder eine eindeutige
  Position vergeben – sonst werden sie fälschlich übersprungen.
- Der Parser darf **pro Zeile höchstens ein Event** erzeugen (sonst ist die
  Zeilennummer keine eindeutige Position mehr → der Cursor-Skip verschluckt
  das zweite).
- Bei Änderungen am Event-Schema beide Seiten + beide Testebenen anfassen:
  `gamelog.js`/`gamelog.test.js` (Main) und
  `gameEvents.js`/`gameEvents.test.mjs`/`gamelog.render.test.py` (Renderer).
- Bei neuen Keys/Widgets: `SCANCODES` in `scancodeSender.js` ist die
  einzige Quelle gültiger Key-Namen; Ergänzungen immer mit Test in
  `test/scancode.test.js` (und daran denken: nut-js-Namensschema
  beibehalten, `Return` vs. `Enter` beachten).
- Nach UI-Verhaltensänderungen: `dist/` neu bauen und **alle fünf**
  Playwright-Suiten laufen lassen – die interagieren mit echten
  Pointer-Events und brechen (gewollt) bei Interaktionsänderungen.
- Nutzer arbeitet gern **in Phasen mit Abstimmung vorher** („erst Fragen,
  dann Vorschläge, dann gemeinsam festlegen“) und will, dass dieses
  Handover nach jeder abgeschlossenen Änderung aktuell ist.
- **Styling nie mehr hart codieren:** Farben/Formen gehören in
  `src/themes/default.js` (als Slot) und werden in Komponenten über
  `useShipTheme()` + `themeColor()` gelesen; `src/theme.js`/`hud` gibt es
  nicht mehr. Neue Slots immer mit Default = bisheriger Wert (Pixelgleichheit
  per `test/screenshots.py` prüfen) und bei Farbslots in
  `COLOR_SLOTS`/`NULLABLE_SLOTS` von `test/themes.test.mjs` eintragen.
- MUI-Falle: in `sx` bedeuten Zahlen ≤ 1 bei width/height **Prozent**
  (`height: 1` = 100 %) – Pixel explizit als String (`"1px"`) angeben.
- **Telemetrie hat einen eigenen IPC-Kanal** (`telemetry-event`), weil
  Events ohne `session` im `game-event`-Pfad den Game.log-Cursor
  zurücksetzen würden. Neue Main-Module **und deren node_modules** in
  `electron-builder.yml` eintragen; `scripts/build.mjs` prüft die Liste
  `required` – dort mitpflegen.
- Telemetrie-Mitschnitte (`recordings/`) enthalten den aUEC-Stand; vor
  einer Übernahme als Fixture `actor.state.uec_balance` entfernen (siehe
  `test/fixtures/telemetry/`). Bei Patch-Drift: `npm run
  telemetry:record`, dann `schema.txt` mit der alten Fassung vergleichen.
- Game.log-Patterns sind datengetrieben (`DEFAULT_PATTERNS`); bei neuem
  Patch zuerst eine echte Log-Datei auf die Signale aus Abschnitt 6
  prüfen (grep nach `joined channel`, `ClearDriver`,
  `SetVehicleSpawningInformations`), bevor Code geändert wird.
