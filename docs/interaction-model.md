# Interaktionsmodell der Widgets

- **Momentan-Buttons**: feuern auf **pointerdown** (minimale Latenz).
- **Auslöser** (`trigger`): „Taste senden“ heißt unten Spielaktion (Widgets mit `trigger`) oder Taste (alle anderen), nie beides
  (docs/adr/0016, 0022).
- **Cycles** (NEU v2.21, `CycleWidget.jsx`): `"states": ["1ST", "3RD"]`
  (2–6 Labels), `"initial"` = Index. Tap (pointerup) = Taste senden + zum
  nächsten Zustand (rundum), Halten = weiterschalten **ohne** Taste
  (Korrektur, Meldung `MANUAL: HUD → 3RD`). Zustand vermutet (kein
  Telemetrie-Feld für die Kamera), liegt als **Index in `toggleStates`**
  → Per-Schiff-Speicher, Snapshot, ⟲-Reset und Hot-Reload gelten
  automatisch; `mergeRemembered` (`gameEvents.js`) verwirft Werte, die
  nicht mehr zum Widget passen (Typ geändert, weniger Zustände). Kein
  `telemetry`/`requires`. Zu Fuß gesperrt wie alle Widgets.
  **Beispiel HUD (F4)** – das Widget gab es in v2.21/v2.22, seit v2.23 ist
  es entfernt, `action` und `global` gelten für Cycles weiter. Im Schiff laut Nutzer nur 2 Zustände (1ST/3RD), zu Fuß 3 –
  zu Fuß ist das Deck gesperrt, also `["1ST", "3RD"]`. Das Spiel behält
  die Ansicht beim Aufstehen → kein Reset beim Hinsetzen.
  **Nach dem Praxistest (v2.22):**
  - `"action": "v_view_cycle_fwd"` – F4 auf der Tastatur **und**
    Stick-Button 16 (laut `actionmaps.xml` des Nutzers) schalten das Deck
    mit (`applyActions` steppt Cycles; Tastatur-Default F4 in
    `DEFAULT_KEYBOARD_BINDINGS`). Deck-Tap steppt genau einmal.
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
- **Segment-Toggle** (`segments`, `SegmentToggle.jsx`): verhält sich wie jeder Toggle, zeigt aber beide
  Zustände nebeneinander (SCM | NAV). Meldet `readyWhen` false, pulsiert die gewählte Hälfte.
- **Anzeigen** (`gauge`, `shield`): reagieren nicht auf Tippen und werden nur ohne Telemetrie abgedunkelt, nicht zu Fuß.
- **Quantum** (`QuantumWidget.jsx`): feuert auf pointerdown, aber nur in den Phasen READY (Sprung),
  ALIGNING und Flug (Abbruch). Sonst blinkt es rot und die Statusleiste nennt die Phase.
- **Automatischer Seitenwechsel** (`autoPage`): Blättern von Hand hebt die Rückkehr zur alten Seite auf.
  Nach dem Wechsel sind die Panels 400 ms gesperrt; eine gehaltene BOOST-Taste wird losgelassen.
- **Reset-Button ⟲** (Nav-Leiste): Long-Press setzt **alle** Toggles auf
  `initial` zurück, ohne Tastenversand (Rundumschlag-Variante).
- **Quit-Button ⏻**: Long-Press-gesichert (Touch-Fläche, Handballen).
- Fehler-Feedback am Widget (roter Track) hat Vorrang vor dem
  Holding-Feedback.
