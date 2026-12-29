# Telemetrie-API

SC bringt eine lokale **gRPC-Telemetrie** mit
(`sc.game.telemetry.v1.GameTelemetryService`, `127.0.0.1:2942`, ~20 Hz,
unverschlüsselt, Frames erst nach dem Spawn). Ziel: echte Schiffszustände statt
Game.log + Eingaben-Mitlesen. Quellen: github.com/SpartanWolf723/sc-telemetry-api,
github.com/Purzifal/sc_make_proto.

- **Einschalten 4.10 LIVE:** `setx GRPC_CLIENT_SERVER_ENABLED true`, RSI
  Launcher komplett beenden (Tray) und neu starten. Kontrolle im Game.log:
  `Service 'sc.game.telemetry.v1.GameTelemetryService' registered`.
- **Einschalten ab 5.0:** Spieloptionen „Comms, FOIP, VR & Head Tracking“ → „Game Telemetry“ auf Yes,
  für Aktionen auch „Game Telemetry Actions“. „Local Services Access“ auf „Local Only“ lassen, die
  Verbindung ist unverschlüsselt. Die Passphrase von dort kommt ins Einstellungsfenster (⚙ halten).
- **Passphrase:** Metadaten `authorization: Bearer <Passphrase>` bei jedem Aufruf. Falsch oder fehlend
  = `UNAUTHENTICATED` → Status `unauthorized`, neuer Versuch erst nach 30 s, weil das Spiel nach
  mehreren Fehlversuchen kurz alle Aufrufe sperrt.
- **`npm run telemetry:actions`** (`scripts/telemetry-actions.mjs`): listet die auslösbaren Aktionen
  (`ListTriggerableActions`), löst nichts aus. Passphrase (für beide Skripte, `scripts/telemetry-cli.mjs`;
  Strg+C oder Eingabeende brechen mit Meldung ab) per unsichtbarer Eingabe oder
  `SC_TELEMETRY_PASSPHRASE`. Ausgabe in `recordings/`.
- **Persönliche Felder** (Spielername, aUEC, CrimeStat, Standort, Auftrag, Debug-Block mit Shard) gehen
  nie an den Renderer (`leafPathsOf`) und werden vor dem Speichern aus Mitschnitten entfernt
  (`createFrameSanitizer`). Vom Quantum-Ziel bekommt der Renderer nur den Anzeigenamen
  (Nutzerentscheidung 2026-12-20); gespeichert wird er nicht, aus Mitschnitten fliegt das Ziel ganz.
- **Schema 5.0.205.33738:** nur Ergänzungen gegenüber 4.10, alle Bindungen bleiben gültig. Neu:
  `shields`, `health`, `master_mode`, `quantum_travel`, `operator_mode`, `game`, `TriggerGameAction`.
  Offizielle Doku: developers.robertsspaceindustries.com/sc/sdk/5.0.0/. Keine Pip-Stufen.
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

## Ergebnis Phase 0 (2026-11-29)

| Widget | Feld (`vehicle.state.…`) | Befund |
|---|---|---|
| POWER (U) | `power.powerplants` | bestätigt; aus = Kühler, Life Support, Radar, Schilde, THR, WPN mit aus |
| WPN / THR / SHLD | `power.weapons` / `power.engines` / `power.shield_generators` (+ `shield_emitters`) | bestätigt; THR kommt nach POWER/Flight Ready ~2 s später (Hochlaufen) |
| Radar / Kühler / Life Support (MFD) | `power.sensors` / `power.coolers` / `power.life_support` | bestätigt – keine Keybinds; seit v2.22 Indikatoren |
| HEADLIGHTS | `lights_enabled` | bestätigt |
| LIGHT AMPLIFICATION | `flight.settings.flight_light_amplification` | bestätigt |
| ESP / CPL / G-SF | `flight.settings.ifcs_esp/ifcs_coupled/ifcs_g_safe` **`.enabled`** | bestätigt; `.active` fällt mit THR aus → nicht verwenden |
| GEAR | `flight.state.gear` | bestätigt inkl. DEPLOYING/RETRACTING; VTOL analog `flight.state.vtol` |
| QNTM (Button) | Warnlampe `annunciators.qdrv` = NOMINAL im Quantum-Modus | bestätigt; Schilde gehen dabei automatisch aus (wird gemeldet) |
| DOORS OPENED / LOCKED | `doors.open_state` / `doors.lock_state` | in 4.10 nie gesetzt; seit 5.0 im Sitz immer da; nur OPENED ist gebunden, siehe „Türen“ |
| Power-Verteilung (+1/−1, Sensor-Wert) | – | **kein Feld** (nur kurz Warnlampe `wpn`) |
| PROX | `flight.settings.ifcs_proximity_assist.enabled` | bleibt immer true, auch bei `Ctrl+P` im Spiel; Button entfernt (2026-12-28) |
| HUD | – | nicht getestet, laut Nutzer aktuell nicht relevant |

- **Sitz/Schiff:** `actor.state.seat_name` + `locomotion` sofort beim
  Hinsetzen; der `vehicle`-Block (und Event `ACTOR_ENTER_SEAT`) kommt 5–7 s
  später und **nur im Sitz** – stehend im Schiff gibt es keine
  Schiffsdaten (auch keine Türen). Remote-Turret-Sitz: Daten ja, aber
  **kein** `ENTER_SEAT`-Event. `crew_role` PILOT/CREW, flackert beim
  Hinsetzen einmal kurz auf UNSPECIFIED.
- **5.0 (Mitschnitt 2026-12-22):** `vehicle.state.name` ist der Anzeigename („RSI Constellation Mk IV
  Andromeda“, gleich dem Game.log-Kanal), `class_name` kann vom Log abweichen (`RSI_Constellation_Andromeda_GS`),
  `seat_name` ist ein Item (`RSI_Constellation_GS_Pilot_SCItem_…`). Aufstehen: `ACTOR_LEAVE_SEAT` sofort,
  Fahrzeugblock ~0,5 s später weg, `locomotion` meldet erst ~6 s später ON_FOOT.
- **Sitz bestimmt das Schiff** (docs/adr/0021, `nextSeatState`/`seatShipOf` in `src/telemetryShip.js`,
  `seatUpdate` in `src/store/telemetry.js`): Phasen `unknown`, `none`, `boarding`, `seated`, `leaving`. Theme im Sitz
  aus der Klasse, beim Hinsetzen schon aus dem Sitznamen, ab `ACTOR_LEAVE_SEAT` Default und Sperre.
  Hinsetzen tauscht die Toggles auf das Schiff (Schlüssel über den Anzeigenamen zum Game.log-Schiff, sonst
  `seat:<class_name>`), Aufstehen merkt sie und zeigt `initial`. Game.log-Ein-/Ausstiege benennen dann nur
  noch das Schiff; die Statusleiste zeigt den Schiffsnamen nur im Sitz, nie den des Game.log.
- **Ohne Telemetrie** (docs/adr/0022): `telemetryProblemOf` in `src/telemetryNotice.js` nennt den Grund, auch
  „live, aber kein Actor-Block“ (`no-player`). Jeder Status außer `live` leert im Store alle Live-Werte;
  Toggles behalten ihren letzten Stand, reine Anzeigen gehen auf `initial`. Sperre und Dimmen gelten sofort,
  der Warnbalken (`TelemetryNotice.jsx`, im Platz der Lampenreihe) nach `NOTICE_DELAY_MS`.
- **Wirksam oder gespeichert?** Bei m80/Aurora fallen bei POWER aus alle
  Power-Bools inkl. `weapons` → wirksamer Zustand. (Abweichung bei der
  Starlancer = vertauschte Tasten beim Nutzer.) `requires` bleibt trotzdem
  für Toggles ohne bekannten Live-Wert.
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

## Phase 1 (v2.18, 2026-11-29): Widgets zeigen den echten Zustand

- **`telemetry.js`** (Main, Electron-frei): `createFrameDiffer(root)`
  dekodiert Rohframes, füllt proto3-Standardwerte innerhalb vorhandener
  Blöcke auf und liefert nur Änderungen als flache Pfade
  (`{ "vehicle.state.power.weapons": true }`); `null` = unbekannt (Block
  ≥ 10 Frames weg, Stream weg, 2 s keine Frames). Weitergeleitet werden nur
  diskrete, nicht-wiederholte Felder (bool/enum/string/int) – keine Floats,
  keine Listen (`weapons[]`; Ausnahmen seit v2.23: siehe Phase 3b), kein `force_feedback`, **kein aUEC-Stand**.
  `createTelemetryClient` verbindet neu mit Backoff 1 s → 15 s und lädt vor
  jedem Verbinden das Schema (gecacht nach Größe+mtime der Exe, ~100 ms
  beim ersten Mal, nicht blockierend) → nach einem Patch passt es
  automatisch. Status: `schema` / `connecting` (kein Spiel) / `waiting`
  (verbunden, keine Frames) / `live` / `schema-failed`.
- **`main/sources.js`**: `updateTelemetry()` bei Start und Config-Hot-Reload
  (`config.telemetry.enabled`, optional `address` – **nur Loopback**,
  Validierung erzwingt das – und `exe`, Default `Bin64\StarCitizen.exe`
  neben dem Game.log). Eigener IPC-Kanal **`telemetry-event`** (nicht
  `game-event`: dort würde der Game.log-Cursor zurückgesetzt) +
  `get-telemetry` für eine neu geladene Seite.
- **`src/telemetryBinding.js`** (pure) + Store: Toggle-Option
  `"telemetry": "<pfad>"` oder `{ "path": …, "on": [Enum-Werte] }` (GEAR:
  DEPLOYED/DEPLOYING = an). Regeln:
  - bekannter Wert gewinnt immer (`liveToggles`), unbekannt = vermuteter
    Zustand;
  - der Live-Wert wird in `toggleStates` zurückgeschrieben (Store-
    Subscription, idempotent), damit vermuteter Zustand und Per-Schiff-Speicher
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
  HUD.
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

## Phase 2 (v2.19, 2026-11-29): Schiff, Sitz und Tastatur-Hook

- **`src/telemetryShip.js`** (pure): `seatOf` (actor-Block: sitzend,
  Rolle PILOT/CREW, Sitzname; null = unbekannt), `vehicleOf` (Klasse +
  Instanz-ID aus `vehicle.state.class_name`/`name`, nur im Sitz).
- **Theme:** `themeClassOf` = Dev-Vorschau > **sitzend: Telemetrie-Klasse**
  > bei unbekanntem Sitz das letzte Sitz-Schiff, bis der Warnbalken erscheint
  > Default. Das Game.log-Schiff zählt nie (docs/adr/0022).
- **Mk2 vs. Mk_II:** gelöst ohne Alias-Tabelle. Die Telemetrie liefert die
  **Entity-Klasse** – dieselbe wie in den `ClearDriver`-Zeilen des
  Game.log. Neuer Test in `themes.test.mjs`: die Entity-Namen aller 11
  Schiffe aus `session-2026-09-28.log` (`ANVL_Hornet_F7A_Mk2`,
  `CRUS_Spirit_A1`, `KRIG_L22_AlphaWolf`, `ORIG_m80`, …) landen im selben
  Theme wie die Kanal-Namen. **Wichtig für neue Modell-Themes:** Key muss
  zu beiden Schreibweisen passen (Präfix, Groß/klein egal) – sonst greift
  es nur stehend oder nur sitzend.
- **Statusleiste:** sitzend `SHIP: RSI Aurora Mk2 · PILOT` (Klasse mit
  Leerzeichen, falls die Telemetrie keinen Anzeigenamen meldet), sonst die
  letzte Meldung.
- **Eingaben:** Der Stick zählt nur, wenn die Telemetrie einen Sitz meldet
  (zu Fuß oder ohne Telemetrie ändert er nichts). Ändert die Entscheidung von 2026-10-10
  (docs/inputs.md „Aufstehen sperrt nicht“), deren Grund – Hinsetzen nicht
  erkennbar – damit entfällt.
- **Tests:** `test/telemetryShip.test.mjs` (7), Theme-Test oben, `telemetry.render.test.py`
  Teil 2 (m80 laut Log → Aurora im Sitz → Theme/Status, gleicher Look mit
  Log-Name, P sitzend zählt, P zu Fuß nicht).

## Deck-Sperre zu Fuß (v2.20, 2026-11-29)

Warum: docs/adr/0010, ohne Telemetrie: docs/adr/0022.

- `isLockedOnFoot(state, widget)` (`src/telemetryShip.js`): gesperrt,
  solange die Telemetrie nicht **sicher** „sitzend“ meldet (zu Fuß, EVA,
  Leiter, Spiel aus, Stillstand, Hauptmenü …) und das Widget kein
  `"onFoot": true` hat. Entsperrt sofort
  beim Hinsetzen (`locomotion`), nicht erst mit dem Schiffsblock 5–7 s
  später.
- Gesperrt: `_sendKeys` schickt nichts (auch Halten bei +1/−1), Widget
  blinkt kurz rot, Statusleiste `ON FOOT - SHIP CONTROLS LOCKED` bzw.
  `NO TELEMETRY - …`; gesperrte Widgets sind abgedunkelt (`isDimmed`,
  Opacity 0.35), bei unbekanntem Sitz auch reine Anzeigen. Long-Press-Korrektur,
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

## Phase 3 (v2.22, 2026-11-29): Anzeige-Widgets aus der Telemetrie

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

## Phase 3b (v2.23, 2026-12-03): Boost, Gegenmaßnahmen, Layout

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

## Spielaktionen statt Tasten (2026-12-20)

Widgets mit `trigger` rufen `TriggerGameAction` auf (`triggerAction` in `telemetry.js`, IPC `trigger-action`,
Auswahl an/aus in `src/gameActions.js`). Tasten springen nie ein (docs/adr/0022). Das Spiel bietet in
5.0.205.33738 191 Aktionen an, keine für den Kampf.

| Widgets | Weg |
| --- | --- |
| POWER, WPN, THR, SHLD, DOORS OPENED, HEADLIGHTS, LIGHT AMP, G-SF, GEAR | Aktion je Zustand (an/aus) |
| CPL | Umschalt-Aktion `v_ifcs_vector_decoupling_toggle` (wie das StarDeck-Plugin von CIG), im Spiel ungetestet |
| ESP | wieder Taste: `v_ifcs_toggle_esp` meldet OK, schaltet aber nicht. Die Taste wirkt nur, wenn sie im Spiel belegt ist |
| VTOL, GRAV COMP, WIND COMP, SPD LIMIT, GIMBAL LOCK, MASTER MODE, QUANTUM, REQUEST LANDING, REQUEST CARGO LANDING, Seite MINING / SALVAGE / SCAN | nur Aktion, ohne `keys` (docs/adr/0017) |
| +1/−1, RESET, BOOST, FLARE, CHAFF, BOTH | Taste, keine Aktion in der Liste |
| SELF DESTRUCT | Taste mit Absicht: `v_self_destruct` könnte schon beim Antippen auslösen |
| NAV F, HAIL | Taste: öffnen das mobiGlas mit der Kartenansicht bzw. der Chat-Ansicht (Nutzer, 2026-12-23) |
| SEN | Taste `V`: wechselt in den Sensor-Modus (Nutzer, 2026-12-25) |

Geprüft für den Download (2026-12-29): Keine dieser Tasten ist in der `actionmaps.xml` des Nutzers umgelegt (Stand der Datei
2026-10-02), sie bleiben in der Standard-Config. ESP braucht im Spiel eine Belegung, das steht in der README.

Entfernt (Nutzer, 2026-12-25): HAIL LS und ITCOM lösten im Spiel dasselbe aus wie HAIL (`F11`), PTT (`LeftAlt+P`)
schaltete die Waffen an und aus statt zu funken. ALARM (`LeftAlt+A`) und SIL (`LeftAlt+S`)
am 2026-12-27 entfernt: keine Wirkung im Spiel, weder Aktion noch Text im Keybinding-Menü (`global.ini`).
Im Spiel bestätigt (Nutzer, 2026-12-27): REQUEST LANDING, SPD LIMIT, SCM/NAV (MASTER MODE), ESP (Taste),
REQUEST CARGO LANDING.
Im Mitschnitt 2026-12-27 (Build 5.0.205.51942, Schema unverändert, Constellation Andromeda) wechselten
`ifcs_speed_limiter.enabled`, `master_mode.mode` und `ifcs_esp.enabled`. `weapons.settings.gimbals_locked` und
`ifcs_proximity_assist.enabled` blieben dagegen durchgehend true, obwohl der Nutzer GIMBAL LOCK und PROX
geschaltet hat. Im zweiten Mitschnitt des Tages (`2026-12-27-17-43-31`) wechselte `gimbals_locked` viermal und
hielt den Wert jeweils: GIMBAL LOCK wirkt. Die Proximity-Felder änderten sich wieder nicht, für PROX ist keine
Wirkung belegt. PROX-Button entfernt (Nutzer, 2026-12-28): Weder `v_ifcs_proximity_assist_on`/`_off`/`_toggle` noch die
Taste `Ctrl+P` direkt im Spiel änderten das Feld (Mitschnitte `2026-12-27-22-11-18`, `-22-50-24`, `-22-57-18`).
Die Warnlampe `prox` ist nicht diese Einstellung: Sie leuchtete beim
Abheben, Manövrieren und Landen, im letzten Mitschnitt zweimal genau beim Sinken mit etwa 6 bis 8 m/s in 8 bis
24 m Radarhöhe. Ein Feld für ATC- oder Landeanfragen hat das Schema nicht.

Weitere IFCS-Funktionen (2026-12-28): WIND COMP ist gebaut, STABILITY wieder entfernt, Precision Mode ist zurückgestellt.

| Funktion | Aktion (Listen 5.0.205.33738 und .51942, gleicher Inhalt) | Feld (`flight.settings.…`) |
| --- | --- | --- |
| Wind Compensation | `v_ifcs_wind_compensation_on`/`_off`/`_toggle` | `ifcs_wind_compensation.enabled` |
| Stability | `v_ifcs_stability_on`/`_off`/`_toggle` | `ifcs_stability.enabled` |
| Precision Mode | keine; nur als Tastenbelegung `v_auto_precision_mode_on`/`_off`/`_toggle` (`actionmaps.xml`) | keins (`weapons.settings.precision_lines` ist eine Waffeneinstellung) |

Beide Felder stehen im Sitz auf true. Mitschnitt `2026-12-27-23-24-47` (im Flug, SCM): WIND COMP schaltet, das Feld
wechselte aus und wieder an. STABILITY mit `_on`/`_off` änderte kein Feld und sprang zurück. Auch
`v_ifcs_stability_toggle` springt zurück: Im Mitschnitt `2026-12-28-19-51-36` (M80, schwebend, SCM) blieb das Feld
zwischen den Marken durchgehend true. Button am 2026-12-28 entfernt
(Nutzer); ob eine direkt belegte Taste wirkt, ist ungetestet.

CPL: `v_ifcs_vector_decoupling_on`/`_off` melden OK, schalten im Spiel aber nicht (Praxistest 2026-12-20).
Die Tabelle beschreibt die Config-Vorlage `test/fixtures/status-config.json`.

## Türen (2026-12-28)

`doors` ist ein Einzelfeld je Schiff: `open_state` OPENED/CLOSED, `lock_state` LOCKED/UNLOCKED, keine Zwischenwerte.
In allen 5.0-Mitschnitten sind beide im Sitz gesetzt und flackern nicht. Fehlt der Block, sind sie unbekannt
(`OPTIONAL_PATHS`), DOORS OPENED ist dann vermutet.

- Belegt: `open_state` wechselt (Wolf, A1 Spirit, Constellation, M80, Sabre), oft OPENED→CLOSED kurz nach dem Hinsetzen.
- DOORS OPENED ist gebunden. Spieltest 2026-12-28 (Starlancer TAC, Mitschnitt `2026-12-28-19-51-36`, ab 23:05): Das Feld
  wechselte dreimal und hielt den Wert.
- DOORS LOCKED ist entfernt (2026-12-28): `lock_state` blieb auch bei geschlossenen Türen auf UNLOCKED (Mitschnitt
  `2026-12-28-22-10-20`), die Türen gingen trotz `v_lock_all_doors` auf, auch über das Stream Deck. LOCKED kam bisher
  nur einmal vor (Sabre, beim Hinsetzen). Wiederaufnahme: `docs/backlog.md`.
- Offen: ob OPENED eine, alle oder eine bestimmte Tür meint.

## Schiffsstatus und Quantum (2026-12-20)

- **Optionale Felder** (`OPTIONAL_PATHS`): Fehlen Schilde, Rumpf, QT-Fuel, Master Mode oder Quantum-Daten im
  Frame, ist der Wert sofort unbekannt statt 0. Sonst zeigte ein Schiff ohne Quantum-Tank 0 %.
- **Rundung:** Spool und Kalibrierung werden abgerundet, READY erscheint also nie zu früh.
- **Schildseiten:** `shields.faces` wird zu `.0` bis `.3` (vorne, hinten, links, rechts); 1 Eintrag = Blase.
  Belegt mit der Constellation Andromeda (Mitschnitt 2026-12-22): vier Einträge, `.0` = vorne. Die Reihenfolge
  von `.1` bis `.3` ist angenommen.
- **Schiffsdarstellung** im Schild-Widget (`src/shipStatus.js`, docs/adr/0018 bis 0020):
  - Je Schildseite ein Bogen auf einem Kreis um das Schiff (`arcPath`), der mit dem Wert zur Mitte der
    Seite schrumpft und beim Nachladen wächst (Übergang 150 ms). Bis 40 % gelb, bis 20 % rot
    (`shieldTierOf`); eine solche Seite behält ihre ganze Spanne als dünne Linie. Generatoren aus → Kreis
    gestrichelt, „OFF“. Schild- und Rumpfwert stehen unten links und rechts.
  - Rumpf: Die Silhouette füllt sich vom Heck aus mit `health`; unter 50 % `warn`, unter 25 % `danger`
    mit pulsierender Kontur. Unter 90 % werden die Panel-Linien lückenhaft (`hullDash`). Kein Zustand „zerstört“, keine Färbung einzelner Teile.
  - Treffer erkennt der Store (`trackHits`, Schwellen in docs/adr/0019): Seite bzw. Silhouette blitzen
    600 ms, der verlorene Rumpfanteil bleibt 1 s hell stehen und läuft dann in 0,5 s ab. Ein Timer plant das
    jeweils nächste Ende. Zurückgesetzt bei `full: true` und bei Status off, connecting, schema-failed.
  - Fahrwerk-Symbol bei `gear` down (blinkt bei moving), Lichtkegel vor dem Bug bei `lights_enabled`.
  - Ohne Schild- und Rumpfwert bleibt der alte Rahmen mit „--“.
- **Phasen** (`src/quantum.js`): Aus `IDLE` werden anhand von Master Mode, Spool und Kalibrierung `standby`,
  `spooling`, `spooled` (kein Ziel), `calibrating` und `ready`. Antippen wirkt nur bei `ready`, `aligning`
  und `traveling`. `aligning` zählt mit, weil das Schema das Feld als „Spooling and calibrating“ beschreibt,
  das StarDeck-Plugin es aber als gestarteten Sprung deutet; im Spiel zu prüfen.
- **Seitenwechsel** (`src/autoPage.js`): folgt `actor.state.operator_mode`, sendet nichts.
- Quelle: github.com/cig-oss/sc-stardeck-plugin. Nur Feldbedeutung übernommen, kein Code und keine Icons.

## Mitschnitt Kampf 5.0 (2026-12-21)

`recordings/2026-12-21-21-37-43` (gitignored), 5.0.205.33738, Kruger L-21 Wolf und Crusader Spirit, ~19 Hz.
Grundlage für die Schiffsdarstellung (docs/adr/0018 bis 0020).

- **Schilde:** `level` und `faces[]` in 0..1, kein Rauschen. Beide Schiffe melden **eine** Fläche
  (`level == faces[0]`). Größere Schiffe: siehe „Schildseiten“ oben. Leeres Schild fehlt
  im Frame (proto3), der Differ liefert trotzdem 0.
- **Treffer:** Sprung im nächsten Frame, kleinster −0,031. Nachladen linear, ~4 s von 0 auf 1 nach ~10 s
  Pause, kalt 7–13 s, nach Quantum 1,3–1,6 s. `annunciators.shld` meldet NOMINAL schon bei 26 %;
  `annunciators.hit` blinkt auch ohne Abfall. Die SHLD-Lampe zeigt trotzdem den Wert des Spiels und wird nicht
  aus 40/20 % berechnet, sonst wäre die Lampenreihe nicht einheitlich (Nutzer, 2026-12-23).
- **Mitschnitt 2026-12-22** (Constellation Andromeda, 4 Schildseiten): Unter Dauerbeschuss fällt eine Seite
  um höchstens 0,003 je Frame (Trefferschwelle deshalb 0,01, docs/adr/0019). Das Geschütz war absichtlich schwach gewählt, um
  das Schild langsam auf 0 % zu bringen (Nutzer, 2026-12-27); die 0,003 sind also eher ein unterer Wert. `annunciators.*` kennt in 5.0
  auch `MINOR_FLASHING`/`MAJOR_FLASHING`; `hit` meldet nur `MAJOR_FLASHING` (das Deck zeigte die Lampe bis
  zur Korrektur dunkel). `ifcs_esp.enabled` änderte sich nicht, weil ESP im Spiel nicht auf Ctrl+E lag.
  „You have left the channel“ fehlt in der Game.log.
- **NAV-Modus:** `power.shield_generators`/`shield_emitters` gehen auf false, das Schild sinkt mit höchstens
  −0,021 je Frame in ~6 s auf 0 und bleibt dort bis zurück in SCM.
- **Rumpf:** `vehicle.state.health` 0..1, ein Gesamtwert, Treffer −0,011 bis −0,109, keine Reparatur
  gesehen. Ein Crash durch Frame-Drops: 1,0 → 0,099 in einem Frame, danach kein Fahrzeugblock mehr.
- **Fahrwerk** wie 4.10. **Lichter** im Mitschnitt nicht geschaltet, für 5.0 ungeprüft.
- **Kein Feld für Schiffsgröße oder Rolle**, nur `type` (SPACESHIP, GROUND, GRAVLEV, BOAT) und `class_name`.

## Risiken

API seit 5.0 dokumentiert, aber ohne Zusage zur Abwärtskompatibilität; jeder Patch kann sie ändern
(deshalb Schema aus der Exe). Bricht sie, ist das Deck gesperrt; Notausgang: `"onFoot": true` an wichtigen
Widgets, gilt dann aber auch zu Fuß. Lesen unkritisch;
`TriggerGameAction` ist Eingabe-Injektion über eine Spiel-Schnittstelle.
Reddit-Post (r/starcitizen „New telemetry feature is insane“) konnte nicht
gelesen werden (Fetch blockiert), Infos stammen aus den GitHub-Repos.
