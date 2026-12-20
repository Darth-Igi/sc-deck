# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-20)

- App: v2.23.0, committet (`179140f`), im Spiel noch ungetestet.
- Agenten-Setup nach `docs/agent-setup.md` auf Branch `chore/agent-setup`: alle neun Phasen umgesetzt.
  Gepusht bis Phase 8; der CI-Job `audit` ist noch nicht gelaufen.
- Security-Baseline: 13 Funde, davon einer hoch (`docs/security-review-2026-12.md`), noch keiner behoben.
- Merge nach `main`: Vorschlag des Agenten, nach Phase 9 per Pull Request, wenn Abnahmekriterien, Windows-Prüfungen
  und CI erfüllt sind.

## Offene Punkte für den Nutzer

- [ ] Praxistest v2.23: BOOST halten → Schiff boostet, Balken sinkt, Loslassen beendet;
  FLARE/CHAFF/BOTH lösen aus, Zahlen zählen runter, leer = gedimmt;
  Layout auf dem Edge ok (Gewichte in `config.json`).
- [ ] Test mit `"telemetry": { "enabled": false }`.
- [ ] Beim nächsten `npm run dist`: Der Testschritt ruft jetzt `npm test` auf; ungeprüft.
- [ ] Branch-Schutz für `main` mit Pflicht-Checks `unit`, `ui`, `windows-build` einrichten.
- [ ] Repo auf privat stellen, **erst danach** Phase 9 pushen (`! git push`): Der Security-Bericht nennt offene Schwachstellen.
- [ ] Bis S1 behoben ist: `input.debug` in der `config.json` auf `false`, wenn die Anzeige nicht gebraucht wird.

## Nächste Aufgaben für den Agenten

- [ ] Nach dem Push: CI mit allen vier Jobs prüfen, dann Pull Request nach `main` vorbereiten.
- [ ] Danach Vorschlag: Sicherheitsfunde S1 bis S3 als eigene Aufgabe (Verhalten der App ändert sich).

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
