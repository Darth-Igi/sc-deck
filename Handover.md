# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-20)

- App: v2.23.0 plus Umbau auf Branch `feat/sc5-hardening` (Basis `chore/agent-setup`), im Spiel ungetestet.
  Version 2.24.0 ist vorgeschlagen, noch nicht angehoben.
- Umbau: Sicherheitsfunde (Stand je Fund in `docs/security-review-2026-12.md`), Einstellungsfenster (⚙ halten),
  Telemetrie 5.0 mit Passphrase, Tastatur-Hook entfernt (docs/adr/0013 bis 0015),
  14 Toggles nutzen Spielaktionen statt Tasten (docs/adr/0016, Zuordnung in `docs/telemetry.md`).
- Gepusht ist `chore/agent-setup` bis Phase 8. Das Repo bleibt vorerst öffentlich.

## Offene Punkte für den Nutzer

- [ ] Im Schiff: alle 14 Toggles mit `trigger` antippen, je an und aus. Besonders CPL (umgekehrt belegt), DOORS, PROX.
- [ ] Nennen, was QNTM (`B`), NAV F (`F2`), HAIL (`F11`), HAIL LS und SEN (`V`) im Spiel tun, dann lassen sie sich zuordnen.
- [ ] Entscheiden: Bei gRPC `UNAVAILABLE` (Verbindung reißt mitten im Aufruf ab) Taste senden wie jetzt oder Fehler zeigen?
- [ ] Einstellungsfenster: Game.log-Pfad und Passphrase eintragen, Statusleiste zeigt `TELEMETRY: LIVE`.
- [ ] Praxistest: Tasten, Halten (+1/−1), BOOST, FLARE/CHAFF/BOTH mit Bestand, Joystick schaltet Toggles mit.
- [ ] Test mit `"telemetry": { "enabled": false }`.
- [ ] `npm run dist` und die gepackte App: alte Config wird als `config.json.backup-…` gesichert und ersetzt.
- [ ] Git-History von Spielername und Pfad bereinigen (Force-Push, nur der Nutzer), **bevor** der neue Stand gepusht wird.
- [ ] Branch-Schutz für `main` mit Pflicht-Checks `unit`, `ui`, `windows-build` einrichten.

## Nächste Aufgaben für den Agenten

- [ ] Ungenutzten Tastatur-Zweig in `src/inputActions.js` und `actionmaps.js` entfernen.
- [ ] Schiffserkennung mit der ersten 5.0-`Game.log` prüfen, in der geflogen wurde (bisher nur Hauptmenü).
- [ ] Nach dem Push: CI mit allen vier Jobs prüfen, dann Pull Request nach `main` vorbereiten.

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
