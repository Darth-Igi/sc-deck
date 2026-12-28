# Tastenversand per Scancode

Warum ein eigener Sender statt nut.js: docs/adr/0002.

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
