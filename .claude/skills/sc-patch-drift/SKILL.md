---
name: sc-patch-drift
description: Patch-Drift in Star Citizen untersuchen und beheben. Nutzen bei einem neuen SC-Patch oder wenn Schiffserkennung, Telemetrie oder Tastatur-/Joystick-Eingaben plötzlich nicht mehr funktionieren.
---

# Patch-Drift

Das Spiel ändert Logzeilen, Telemetrie-Schema und Belegungen ohne Ankündigung. Arbeite nur
mit echten Daten aus dem neuen Patch und untersuche zuerst die Quelle, die ausgefallen ist.
Nach einem Patch ohne konkreten Ausfall alle drei prüfen.

`Game.log`, `actionmaps.xml` und `recordings/` gehören dem Nutzer: nur lesen. Die Dateien sind
groß, deshalb gezielt suchen statt ganz lesen.

## Game.log (Schiffserkennung, Reset, Restore)

1. Den Nutzer um eine aktuelle `Game.log` bitten, in der er in ein Schiff ein- und ausgestiegen ist.
   Das Datum der ersten Zeile prüfen: Eine Datei von vor dem Patch beweist nichts.
2. Nach `joined channel`, `ClearDriver` und `SetVehicleSpawningInformations` suchen und jede
   Fundstelle mit `DEFAULT_PATTERNS` in `gamelog.js` vergleichen. Bedeutung der Zeilen: `docs/gamelog.md`.
3. Fehlt ein Signal ganz, in der Umgebung des Einstiegs nach einem Ersatz suchen.
4. Passt nur der Wortlaut nicht, einen Override über `gamelog.patterns` vorschlagen; den trägt
   der Nutzer in seine `config.json` ein. Den Code ändern, wenn sich die Struktur der Zeile
   geändert hat oder der neue Wortlaut für alle gilt.
5. Neue echte Zeilen kommen als Testfall in `test/gamelog.test.js`, Spielername → `TestPilot`.

## Telemetrie (Live-Werte, Sitz, Warnlampen)

1. Den Nutzer bitten, mit laufendem Spiel `npm run telemetry:record` auszuführen.
2. `schema.txt` des neuen Mitschnitts mit dem des vorigen in `recordings/` vergleichen. Referenz
   im Repo ist `test/fixtures/telemetry/schema-*.desc` (binär; der Mitschnitt enthält dazu `schema.desc`).
3. Umbenannte oder entfernte Felder gegen die Pfade in `telemetry.js`, `src/telemetryShip.js`,
   `src/annunciators.js`, `src/displayValues.js` und die `telemetry`-Bindungen der Config prüfen.
4. Neue Felder mit „Warten auf einen SC-Patch“ in `docs/backlog.md` abgleichen und dem Nutzer melden.
5. Neue Fixtures nur ohne `actor.state.uec_balance`.

## Belegungen (Tastatur und Joystick)

Die neue `actionmaps.xml` mit `test/fixtures/actionmaps-*.xml` vergleichen: Aktionsnamen,
`<options>`-Aufbau, Geräte. Geänderte Standardtasten betreffen `DEFAULT_KEYBOARD_BINDINGS` in
`actionmaps.js`, denn die Datei enthält nur umgelegte Belegungen. Details: `docs/inputs.md`.

## Abschluss

Fertig, wenn jede untersuchte Quelle mit einer Beispielzeile als „passt“ oder „behoben“ belegt ist,
`npm test` grün ist und `docs/gamelog.md`, `docs/telemetry.md` bzw. `docs/inputs.md` den neuen
Stand nennen. Wird daraus eine Version, weiter mit dem Skill `release`.
