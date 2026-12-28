# Power-Management

Phasen A (v2.14), B (v2.15) und C (v2.16) sind umgesetzt.
Kein Pip-/Balken-Zustand: docs/adr/0007.

- **Umgesetzt (v2.14 als Seite POWER, seit v2.23 auf der Seite SHIP):** Panel POWER MANAGEMENT mit
  `rows: 3` – je System eine Spalte +1 (F5/F6/F7, Halten = MAX) / −1
  (LeftAlt+F‹n›, Halten = MIN) / On-Off-Toggle (`v_power_toggle_*`:
  WPN P, THR I, SHLD O). Panel SYSTEM: Toggle POWER (U,
  `v_power_toggle`) + Button RESET (F8, `v_engineering_assignment_reset`).
  Alle Binds = SC-Tastatur-Defaults (Nutzer hat für diese Aktionen nur
  Joystick-Binds umgelegt, siehe `actionmaps.xml`).
- **Nicht steuerbar:** Quantum, Radar, Cooler, Life Support (die letzten drei
  zeigt das Deck seit v2.22 als Indikatoren an) – dafür gibt
  es in SC (4.10) keine Keybinds, nur MFD-Bedienung
  (`v_cooler_throttle_up/down` ist Altbestand, Wirkung unklar). Vom
  Nutzer in den Keybindings nachgesehen (2026-10-08): keine vorhanden.
- **Praxistest (2026-10-08):** Halten 800 ms → MAX/MIN funktioniert.
  Frisch ausgeparkte Schiffe sind **aus** – `initial: true` der
  Power-Toggles ist also falsch. Er stimmt nur zufällig nach Flight Ready
  (Default `RightAlt+R`, `v_flightready`), das alles einschaltet.
  Nutzerwunsch für Phase C: mit Power **aus** starten, Flight Ready
  erkennen und dann die Toggles auf an setzen.
- **Phase B (v2.15):** siehe docs/inputs.md, im Spiel bestätigt.
- **Phase C (v2.16):** siehe docs/inputs.md. **Praxistest 2026-10-10:**
  Apollo/M80 starten aus ✓, jede Taste/jeder Stick-Button schaltet ✓,
  Flight Ready → alles an ✓, aber U brachte WPN/SHLD nicht mit → v2.17
  (`requires`, `once`). Vom Pilotensitz aufgestanden zählen Tasten weiter
  – bewusst so belassen (docs/inputs.md).
- **Praxistest v2.17 (2026-10-12):** frisches Schiff, U → WPN + SHLD an,
  THR aus ✓; U aus/an → vorheriger Stand ✓; P/I/O bei Power aus → nichts
  ✓. Flight Ready am Stick ein zweites Mal → im Spiel wieder alles an,
  Deck blieb aus → v2.17.1: `once` aus der Config entfernt.
