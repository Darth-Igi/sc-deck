# Mit Telemetrie bestimmt der Sitz das Schiff

Löst docs/adr/0009 ab.

Solange die Telemetrie den Sitz kennt (`actor.state.locomotion` gemeldet), folgen Schiff, Theme,
Statusleiste und der Toggle-Speicher je Schiff dem Sitz, nicht mehr dem Game.log:

- **Phasen** (`nextSeatState` in `src/telemetryShip.js`): `unknown` (kein Sitz bekannt), `none` (zu Fuß),
  `boarding` (sitzt, Schiffsdaten fehlen noch, ~7 s), `seated` (sitzt, Fahrzeugblock da), `leaving` (nach
  `ACTOR_LEAVE_SEAT`, `locomotion` meldet noch ~6 s SEATED).
- **Theme:** `seated` → Klasse aus der Telemetrie; `boarding` → Präfix des Sitznamens
  (`RSI_Constellation_GS_Pilot_…` → Constellation-Theme); `leaving` und `none` → sofort Default.
- **Sperre zu Fuß** (docs/adr/0010) gilt schon ab `leaving`.
- **Schiffs-Schlüssel:** Stimmt der Anzeigename `vehicle.state.name` mit dem Schiffsnamen des Game.log-Kanals
  überein, gilt dessen Schlüssel `<Klasse>:<Besitzer>` (damit bleiben Besitzer, „frisch ausgeparkt“ und
  Zerstörung wirksam), sonst `seat:<class_name>`.
- **Toggles:** Hinsetzen merkt die Toggles des vorigen Schiffs und stellt die gemerkten des neuen wieder her
  (ohne gemerkte: aktuelle behalten, wenn vorher kein Schiff, sonst `initial`). Aufstehen merkt sie und
  zeigt `initial`. `global`-Widgets bleiben in beiden Fällen.
- **Game.log im Sitz-Modus:** `vehicle-changed` und `vehicle-left` setzen nur noch das Game.log-Schiff
  (Name, Klasse, Schlüssel; „frisch“ verwirft den Speicher), Tod, Zerstörung und Neustart wirken wie bisher.
- Ohne Telemetrie gilt die Game.log-Logik unverändert. Fällt die Telemetrie aus, bleibt das Sitz-Schiff
  stehen, bis sie zurückkommt.

Grund: Unter SC 5.0 fehlt die Game.log-Zeile „You have left the channel“ (Game.log 2026-12-22: 1 Einstieg,
0 Ausstiege), das Deck erkannte das Verlassen nicht mehr. Die Telemetrie meldet Hinsetzen sofort und
Aufstehen über `ACTOR_LEAVE_SEAT` sofort. Nutzerentscheidungen 2026-12-22: Sitz statt Game.log, beim Aufstehen
sofort Default, Theme schon aus dem Sitznamen, Sperre ab dem Aufstehen, Schiff über den Namen erkennen.

Alternativen: weiter Game.log (Ausstieg fehlt); Schiff bleibt bis zum nächsten Hinsetzen (Nutzer: nein);
Schlüssel nur `class_name` (zwei Schiffe einer Klasse teilen einen Speicher, kein „frisch“); synthetisches
`vehicle-left` an den Game.log-Pfad (setzt den Cursor zurück, docs/adr/0004).

Nachtrag 2026-12-23 (docs/adr/0022): Die Game.log-Logik ohne Telemetrie entfällt. Fällt die Telemetrie aus, bleibt das
Sitz-Schiff als Schlüssel der Toggles erhalten; das Theme wechselt mit dem Warnbalken auf Default.
