# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-20)

- App: v2.23.0, committet (`179140f`), im Spiel noch ungetestet.
- Agenten-Setup nach `docs/agent-setup.md` auf Branch `chore/agent-setup`:
  Phase 1 (`CLAUDE.md`), Phase 2 (Doku aufgeteilt), Phase 3 (`node --test`,
  `scripts/test-ui.mjs`) und Phase 4 (CI, alle drei Jobs grün) erledigt. Branch ist gepusht.

## Offene Punkte für den Nutzer

- [ ] Praxistest v2.23: BOOST halten → Schiff boostet, Balken sinkt, Loslassen beendet;
  FLARE/CHAFF/BOTH lösen aus, Zahlen zählen runter, leer = gedimmt;
  Layout auf dem Edge ok (Gewichte in `config.json`).
- [ ] Test mit `"telemetry": { "enabled": false }`.
- [ ] Beim nächsten `npm run dist`: Der Testschritt ruft jetzt `npm test` auf; ungeprüft.
- [ ] Branch-Schutz für `main` mit Pflicht-Checks `unit`, `ui`, `windows-build` einrichten.
- [ ] Repo auf privat stellen (geplant).

## Nächste Aufgaben für den Agenten

- [ ] Agenten-Setup Phase 5: Hooks. Git-Guard auch für das PowerShell-Tool, nicht nur für Bash.

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
