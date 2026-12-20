# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-20)

- App: v2.23.0 plus Umbau auf Branch `feat/sc5-hardening` (Basis `chore/agent-setup`), im Spiel ungetestet.
  Version 2.24.0 ist vorgeschlagen, noch nicht angehoben.
- Umbau: Sicherheitsfunde (Stand je Fund in `docs/security-review-2026-12.md`), Einstellungsfenster (⚙ halten),
  Telemetrie 5.0 mit Passphrase, Tastatur-Hook entfernt (docs/adr/0013 bis 0015).
- Gepusht ist `chore/agent-setup` bis Phase 8. Das Repo bleibt vorerst öffentlich.

## Offene Punkte für den Nutzer

- [ ] Im Spiel: Optionen „Game Telemetry“ und „Game Telemetry Actions“ an, im Pilotensitz
  `npm run telemetry:actions` starten. Die Liste entscheidet, welche Widgets Aktionen statt Tasten nutzen.
- [ ] Einstellungsfenster: Game.log-Pfad und Passphrase eintragen, Statusleiste zeigt `TELEMETRY: LIVE`.
- [ ] Praxistest: Tasten, Halten (+1/−1), BOOST, FLARE/CHAFF/BOTH mit Bestand, Joystick schaltet Toggles mit.
- [ ] Test mit `"telemetry": { "enabled": false }`.
- [ ] `npm run dist` und die gepackte App: alte Config wird als `config.json.backup-…` gesichert und ersetzt.
- [ ] Git-History von Spielername und Pfad bereinigen (Force-Push, nur der Nutzer), **bevor** der neue Stand gepusht wird.
- [ ] Branch-Schutz für `main` mit Pflicht-Checks `unit`, `ui`, `windows-build` einrichten.

## Nächste Aufgaben für den Agenten

- [ ] Aktionsliste auswerten, `TriggerGameAction` einbauen (Tasten bleiben Rückfallebene), danach den ungenutzten
  Tastatur-Zweig in `src/inputActions.js` und `actionmaps.js` entfernen.
- [ ] Nach dem Push: CI mit allen vier Jobs prüfen, dann Pull Request nach `main` vorbereiten.

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
