# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-28)

- App: v2.24.0 auf Branch `feat/sc5-hardening` (Basis `chore/agent-setup`), alles lokal, nicht gepusht.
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
  Spiel-Logs sind abgedeckt. Der Renderer wächst damit von 0,4 auf 5,5 MB.
- 2026-12-28: SHIP und FLIGHT / IFCS zu einer Seite SHIP / FLIGHT vereint, doppelte Headlights (LIGHTS) entfernt, SELF DESTRUCT
  auf COMMS / SYSTEM. Größe, Startzeit und die getesteten Schiffsumrisse auf dem Deck vom Nutzer bestätigt.
- 2026-12-28: Panel-Option `spread` (mehr Abstand bei COUNTERMEASURES und LANDING), DOORS OPENED an die Telemetrie
  gebunden, im Spiel bestätigt. DOORS LOCKED entfernt: ohne Wirkung, wartet auf einen SC-Patch (`docs/backlog.md`).
- Zuletzt grün: volle Prüfung am 2026-12-28 mit 669 Unit-Tests und 12 UI-Suiten; Security-Review ohne Release-Blocker.
  Danach nur DOORS LOCKED entfernt, betroffene Tests wiederholt.
- Gepusht ist nur `chore/agent-setup` bis Phase 8 (`6c9595f`). Das Repo bleibt vorerst öffentlich.

## 1. ToDos des Nutzers

- [ ] `npm run telemetry:actions` bei laufendem Spiel: Gibt es jetzt eine Aktion für Precision Mode?
- [ ] v2.24.0 veröffentlichen, Schritt für Schritt nach der Anleitung außerhalb des Repos (`sc-deck-github/ANLEITUNG.md`).
- Mining und Salvage bleiben im Spiel ungeprüft (kein passendes Schiff).

Später:
- [ ] Mitschnitt mit der Constellation: Treffer von hinten, links und rechts, je eine Marke (Notiz + Enter). Vier Seiten und
  „erste Seite = vorne“ sind belegt (`docs/telemetry.md`), die Reihenfolge der übrigen drei nicht.
- [ ] `npm run dist` und die gepackte App: Die alte Config wird als `config.json.backup-…` gesichert.

## 2. Nächste Aufgaben für den Agenten

- [ ] **Einstieg:** Nutzer nach den Ergebnissen aus Abschnitt 1 fragen, dann:
  - Precision Mode: nur bauen, wenn die neue Aktionsliste in `recordings/` eine Aktion enthält (`docs/telemetry.md`).
- [ ] Ungenutzten Tastatur-Zweig in `src/inputActions.js` und `actionmaps.js` entfernen.
- [ ] Dev-Pakete aktualisieren: Vite (Major-Sprung, Dev-Server-Lücken), dazu `shell-quote` und `cross-spawn`; Stand S13 in
  `docs/security-review-2026-12.md`.

## 3. Veröffentlichen, in dieser Reihenfolge

1. History bereinigen, GitHub-Repo löschen und neu anlegen (nur der Nutzer, Anleitung siehe Abschnitt 1), **bevor** der neue
   Stand gepusht wird. Ein Force-Push reicht nicht, weil Pull Request #1 die alten Commits festhält.
2. Neuen Stand pushen (Nutzer), dann alle vier CI-Jobs prüfen (Agent). Der Job `audit` lief noch nie in der CI.
3. Pull Request nach `main`, Merge nur nach ausdrücklichem OK.
4. Branch-Schutz für `main` mit den Pflicht-Checks `unit`, `ui`, `windows-build` (Nutzer).

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
