# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-28)

- App: v2.23.0 plus Umbau auf Branch `feat/sc5-hardening` (Basis `chore/agent-setup`), alles lokal
  committet, nicht gepusht. Version 2.24.0 ist vorgeschlagen, noch nicht angehoben.
- **2026-12-23, im Spiel bestätigt:** Fallback ohne Telemetrie entfernt (docs/adr/0022): keine Ersatztasten, Schiff nur
  aus dem Sitz, ohne Telemetrie gesperrt, Warnbalken. Security-Review: drei niedrige Funde, als Grenzen in
  `docs/known-limitations.md`.
- Am 2026-12-22 gebaut, im Spiel bestätigt (2026-12-25):
  - Schiffsdarstellung im Schild-Widget: Schildbögen auf einem Kreis, Rumpf-Füllstand mit Pulsieren, Silhouetten,
    Konverter `npm run ship:svg` (docs/adr/0018 bis 0020, `docs/telemetry.md`, `docs/ship-themes.md`)
  - Aus dem Spieltest: Schildstufen gelb ≤ 40 %, rot ≤ 20 %; Treffer blitzen auch unter Dauerbeschuss;
    blinkende Warnlampen (HIT) leuchten
  - Mit Telemetrie bestimmt der Sitz das Schiff (docs/adr/0021): Theme schon beim Hinsetzen, beim Aufstehen
    sofort Default, Sperre und Toggles `initial`; Schiffsname in der Statusleiste nur im Sitz
- Früher im Umbau: Sicherheitsfunde (`docs/security-review-2026-12.md`), Electron 45, Einstellungsfenster
  (docs/adr/0014), Telemetrie 5.0 mit Passphrase (docs/adr/0013), Spielaktionen statt Tasten (docs/adr/0016),
  neue Widgets und automatischer Seitenwechsel (docs/adr/0017). Die alte `config.json` liegt lokal als
  `config.json.backup-2026-12-20` (nie committen).
- 2026-12-25: HAIL LS, ITCOM und PTT aus Config und Vorlage entfernt, REQUEST CARGO LANDING ergänzt. Geprüft: Config-Tests,
  die zwei UI-Suiten mit dieser Vorlage und das Layout im Bild.
- 2026-12-27/28, Buttons im Spiel getestet (Details und Mitschnitte: `docs/telemetry.md`):
  - bestätigt: REQUEST LANDING, REQUEST CARGO LANDING, SPD LIMIT, SCM/NAV, ESP (Taste `Ctrl+E`), GIMBAL LOCK, WIND COMP,
    Schildanzeige bei Treffern, kein grundloser Warnbalken
  - entfernt: ALARM, SIL, PROX-Button, STABILITY (ohne Wirkung; die Warnlampe PROX bleibt)
- 2026-12-28: 178 Schiffsumrisse aus vorhandenen GLB-Modellen erzeugt, nur lokal in `src/ships/assets/`. Alle Schiffe aus den
  Spiel-Logs sind abgedeckt, in Übersichtsbildern geprüft, im Deck noch nicht. Der Renderer wächst damit von 0,4 auf 5,5 MB.
- 2026-12-28: SHIP und FLIGHT / IFCS zu einer Seite SHIP / FLIGHT vereint, doppelte Headlights (LIGHTS) entfernt, SELF DESTRUCT
  auf COMMS / SYSTEM. Passt in allen Looks der Suite `status`, im Drake-Look mit 3 px Luft; auf dem Deck ungetestet.
- 2026-12-28: Panel-Option `spread` (mehr Abstand bei COUNTERMEASURES und LANDING), beide DOORS-Toggles an die Telemetrie
  gebunden (`docs/telemetry.md`, Türen). Geprüft: Tests der geänderten Module, im Spiel ungetestet.
- Zuletzt grün: 664 Unit-Tests, 11 UI-Suiten (2026-12-23). Volle Prüfung ab jetzt nur vor Releases (`CLAUDE.md`,
  Definition of Done). Seitdem nur Config-Tests und die UI-Suiten `status`, `shipOutline`, `combat` (grün, 2026-12-28).
- Gepusht ist nur `chore/agent-setup` bis Phase 8 (`6c9595f`). Das Repo bleibt vorerst öffentlich.

## 1. ToDos des Nutzers

- [ ] `npm run dev` neu starten und die Seite SHIP / FLIGHT ausprobieren: Alles gut zu treffen?
- [ ] Schiffsumrisse im Schild-Widget (M80 bisher sehr gut, 2026-12-28), weitere Schiffe: Linien lesbar oder zu
  unruhig? Startet das Deck langsamer?
- [ ] `npm run telemetry:actions` bei laufendem Spiel: Gibt es jetzt eine Aktion für Precision Mode?
- [ ] DOORS OPENED und DOORS LOCKED im Sitz je zweimal schalten, Mitschnitt mit den Marken `doors open` und `doors lock`:
  Bleiben die Schalter umgeschaltet? Springt LOCKED zurück → Bindung von LOCKED wieder entfernen.
- Mining und Salvage bleiben im Spiel ungeprüft (kein passendes Schiff).

Später:
- [ ] Mitschnitt mit der Constellation: Treffer von hinten, links und rechts, je eine Marke (Notiz + Enter). Vier Seiten und
  „erste Seite = vorne“ sind belegt (`docs/telemetry.md`), die Reihenfolge der übrigen drei nicht.
- [ ] `npm run dist` und die gepackte App: Die alte Config wird als `config.json.backup-…` gesichert.

Offene Fragen:
- [ ] Version 2.24.0 freigeben (Skill `release`, `CHANGELOG.md` hat noch keinen Eintrag).

## 2. Nächste Aufgaben für den Agenten

- [ ] **Einstieg:** Nutzer nach den Ergebnissen aus Abschnitt 1 fragen, dann:
  - Precision Mode: nur bauen, wenn die neue Aktionsliste in `recordings/` eine Aktion enthält (`docs/telemetry.md`).
  - Umrisse zu unruhig oder Start zu langsam → alle mit weniger Linien neu erzeugen (`--lines`, `docs/ship-themes.md`).
- [ ] Danach Version 2.24.0 vorbereiten, sobald der Nutzer sie freigibt.
- [ ] Ungenutzten Tastatur-Zweig in `src/inputActions.js` und `actionmaps.js` entfernen.
- [ ] Bereinigung der Git-History vorbereiten: Spielername, Installationspfad und „client node“-ID stehen in
  alten, öffentlichen Commits. Vorher ein Backup anlegen; die Ersetzungsliste bleibt außerhalb des Repos.

## 3. Veröffentlichen, in dieser Reihenfolge

1. Bereinigte History per Force-Push (nur der Nutzer), **bevor** der neue Stand gepusht wird.
2. Neuen Stand pushen (Nutzer), dann alle vier CI-Jobs prüfen (Agent). Der Job `audit` lief noch nie in der CI.
3. Pull Request nach `main`, Merge nur nach ausdrücklichem OK.
4. Branch-Schutz für `main` mit den Pflicht-Checks `unit`, `ui`, `windows-build` (Nutzer).

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
