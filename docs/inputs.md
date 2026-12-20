# Physische Eingaben

## Physische Eingaben mitlesen (NEU v2.15, Phase B – Prototyp)

Ziel (Phase C): Toggle-Zustände auch dann nachführen, wenn der Nutzer die
Aktion **an Tastatur oder Joystick** auslöst statt am Deck. Phase B liefert
nur die Rohdaten + eine Debug-Zeile in der StatusBar.

Config (alles opt-in, Default aus):
```json
"input": { "keyboard": true, "joystick": true, "debug": true }
```

- **Tastatur** (`inputHook.js` + `inputHookWorker.js`, Main-Prozess):
  `WH_KEYBOARD_LL` per koffi in einem **eigenen Worker-Thread**, der in
  `GetMessageW` blockiert. Grund: docs/adr/0005.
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

## Eingaben → Toggle-Zustände (NEU v2.16, Phase C)

Tastatur- und Joystick-Eingaben (voriger Abschnitt) werden über die SC-Belegungen
den Aktionen zugeordnet und führen die Toggles nach – auch wenn der Nutzer
am Stick statt am Deck schaltet.

Config:
```json
{ "type": "toggle", "id": "pwr-wpn", "label": "WPN", "keys": ["P"],
  "action": "v_power_toggle_weapons", "initial": false }
"effects": { "v_flightready": { "pwr-all": true, "pwr-wpn": true, "pwr-thr": true, "pwr-shld": true } }
"input": { "keyboard": true, "joystick": true, "debug": true, "actionmaps": null }
```

- **`action` am Widget** (docs/adr/0006): Ein Druck auf eine Belegung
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
  v2.19 mit Telemetrie doch: zu Fuß zählen Eingaben nicht, docs/telemetry.md Phase 2)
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
