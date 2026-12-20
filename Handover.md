# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-20)

- App: v2.23.0, committet (`179140f`), im Spiel noch ungetestet.
- Agenten-Setup nach `docs/agent-setup.md` auf Branch `chore/agent-setup`:
  Phase 1 (`CLAUDE.md`), Phase 2 (Doku aufgeteilt), Phase 3 (`node --test`,
  `scripts/test-ui.mjs`), Phase 4 (CI, alle drei Jobs grün) und
  Phase 5 (Hooks) erledigt. Gepusht bis Phase 4.
- Merge nach `main`: Vorschlag des Agenten, nach Phase 9 per Pull Request, wenn Abnahmekriterien, Windows-Prüfungen
  und CI erfüllt sind.

## Offene Punkte für den Nutzer

- [ ] Praxistest v2.23: BOOST halten → Schiff boostet, Balken sinkt, Loslassen beendet;
  FLARE/CHAFF/BOTH lösen aus, Zahlen zählen runter, leer = gedimmt;
  Layout auf dem Edge ok (Gewichte in `config.json`).
- [ ] Test mit `"telemetry": { "enabled": false }`.
- [ ] Beim nächsten `npm run dist`: Der Testschritt ruft jetzt `npm test` auf; ungeprüft.
- [ ] Branch-Schutz für `main` mit Pflicht-Checks `unit`, `ui`, `windows-build` einrichten.
- [ ] Branch pushen (`! git push`); der Agent kann das seit Phase 5 nicht mehr.
- [ ] Hooks prüfen: den Agenten um `git push --dry-run` bitten, das muss blockiert werden.
- [ ] Repo auf privat stellen (geplant).

## Nächste Aufgaben für den Agenten

- [ ] Agenten-Setup Phase 6: vier Projekt-Skills.

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
