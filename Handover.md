# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-27)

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
- 2026-12-27, im Spiel bestätigt: REQUEST LANDING, SPD LIMIT, SCM/NAV, ESP, Schildanzeige bei Treffern,
  kein grundloser Warnbalken. Mitschnitt `recordings/2026-12-27-16-51-43` ausgewertet (`docs/telemetry.md`).
- 2026-12-27: ALARM und SIL aus Config und Vorlage entfernt, PROX an die Telemetrie gebunden (`1924f16`).
- 2026-12-27, zweiter Mitschnitt `recordings/2026-12-27-17-43-31` (Deck nur per Hot-Reload aktualisiert): GIMBAL LOCK
  schaltet messbar. PROX änderte kein Feld. Zu REQUEST CARGO LANDING hat die Telemetrie kein Feld.
- 2026-12-27, dritter Mitschnitt `recordings/2026-12-27-22-11-18`: REQUEST CARGO LANDING und ESP (Taste) vom Nutzer
  bestätigt. PROX sprang zurück, Feld unverändert; Umschalt-Aktion ebenso wirkungslos (vierter
  Mitschnitt `2026-12-27-22-50-24`: kein Feld ändert sich zwischen den Marken).
- 2026-12-28: PROX-Button entfernt, auch `Ctrl+P` im Spiel wirkte nicht messbar. Die Warnlampe PROX bleibt.
  WIND COMP und STABILITY ergänzt: WIND COMP im Spiel bestätigt, STABILITY sprang zurück, jetzt Umschalt-Aktion.
- Zuletzt grün: 664 Unit-Tests, 11 UI-Suiten (2026-12-23). Volle Prüfung ab jetzt nur vor Releases (`CLAUDE.md`,
  Definition of Done).
- Gepusht ist nur `chore/agent-setup` bis Phase 8 (`6c9595f`). Das Repo bleibt vorerst öffentlich.

## 1. ToDos des Nutzers

- [ ] Vor dem nächsten Test `npm run dev` neu starten.
- [ ] STABILITY im Flug tippen (jetzt `v_ifcs_stability_toggle`), Mitschnitt mit Marke: Bleibt der Button umgeschaltet?
- [ ] `npm run telemetry:actions` bei laufendem Spiel: Gibt es jetzt eine Aktion für Precision Mode?
- Mining und Salvage bleiben im Spiel ungeprüft (kein passendes Schiff).

Später:
- [ ] Mitschnitt mit der Constellation: Treffer von hinten, links und rechts, je eine Marke (Notiz + Enter). Vier Seiten und
  „erste Seite = vorne“ sind belegt (`docs/telemetry.md`), die Reihenfolge der übrigen drei nicht.
- [ ] Schiffsumrisse im Deck ansehen: 178 lokale SVGs (gitignoriert, Renderer 5,5 MB). Startet es langsamer?
- [ ] `npm run dist` und die gepackte App: Die alte Config wird als `config.json.backup-…` gesichert.

Offene Fragen:
- [ ] Version 2.24.0 freigeben (Skill `release`, `CHANGELOG.md` hat noch keinen Eintrag).

## 2. Nächste Aufgaben für den Agenten

- [ ] **Einstieg:** Mitschnitt zu STABILITY auswerten. Springt der Button wieder zurück: Taste direkt im Spiel testen,
  sonst entfernen (wie PROX). Precision Mode nur bauen, wenn die neue Aktionsliste eine Aktion enthält.
- [ ] Türen: Im Mitschnitt `2026-12-27-22-11-18` meldet die Telemetrie erstmals OPENED→CLOSED (23:34:24). Prüfen, ob
  sich DOORS binden lässt (`docs/telemetry.md` sagt noch „nie gesetzt“).
- [ ] Vorschlag für die Seite COMMS / SENSORS: Sie hat nur noch HAIL und SEN. Verschieben und Seite streichen?
  (Nutzer entscheidet)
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
