# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-23)

- App: v2.23.0 plus Umbau auf Branch `feat/sc5-hardening` (Basis `chore/agent-setup`), alles lokal
  committet, nicht gepusht. Version 2.24.0 ist vorgeschlagen, noch nicht angehoben.
- **Neu (2026-12-23), im Spieltest:** Fallback ohne Telemetrie entfernt (docs/adr/0022): keine Ersatztasten, Schiff nur
  aus dem Sitz, ohne Telemetrie gesperrt, Warnbalken. Security-Review: drei niedrige Funde, als Grenzen in
  `docs/known-limitations.md`.
- Am 2026-12-22 gebaut, im Spiel nur teilweise geprüft:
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
- Zuletzt grün: 664 Unit-Tests, 11 UI-Suiten (2026-12-23).
- Gepusht ist nur `chore/agent-setup` bis Phase 8 (`6c9595f`). Das Repo bleibt vorerst öffentlich.

## 1. ToDos des Nutzers

Vorbereitung: „Game Telemetry“ und „Game Telemetry Actions“ in den Spieloptionen an, `npm run dev` **neu starten**
(Hot-Reload erneuert den Hauptprozess nicht, sonst läuft dort noch der Stand vor docs/adr/0022).

Spieltest (läuft gerade, Ergebnisse an den Agenten):
- [ ] Sitz: hinsetzen (Theme sofort, nach ~7 s „SHIP: … · PILOT“), aufstehen (sofort Default, Sperre, Toggles
  `initial`, kein Schiffsname), wieder hinsetzen (Toggles zurück), anderes Schiff betreten.
- [ ] Schild-Widget: Kreis statt Oval, Farben 40/20 %, getroffene Seite leuchtet, HIT-Lampe blinkt, Bogen wächst
  beim Nachladen; Rumpf-Füllstand und Farbe wie im MFD; Fahrwerk beim Landen; Lichtkegel; Lesbarkeit auf dem Xeneon.
- [ ] Ohne Telemetrie (docs/adr/0022): Spiel beenden, falsche Passphrase, Hauptmenü und Ladebildschirm. Balken mit
  passendem Grund (Aussehen schon gesehen und für gut befunden), alles gedimmt und gesperrt. Im Flug: Blitzt der Balken nie grundlos auf?
- [x] 2026-12-22: ESP schaltet mit `Ctrl+E`, seit die Taste im Spiel belegt ist.
- [ ] Optional: Schaltet die Aktion `v_ifcs_toggle_esp` mit Belegung? Dann Aktion statt Taste.
- [x] 2026-12-23: ESP, CPL, G-SF, GEAR, VTOL, LIGHTS, FLARE/CHAFF/BOTH mit Bestand, Treibstoff, +1/−1, BOOST und
  Joystick passen. GRAV COMP bleibt nach dem Tippen stehen, eine Wirkung im Schiff ist nicht erkennbar.
- [ ] Nicht ausdrücklich bestätigt: SCM/NAV (MASTER MODE), SPD LIMIT, GIMBAL LOCK, REQUEST LANDING, PROX.
- Mining und Salvage bleiben im Spiel ungeprüft (kein passendes Schiff). Scan geht; Modus- und Aktionsnamen
  stehen in Schema und Aktionsliste von SC 5.0.

Später:
- [ ] Mitschnitt mit einem großen Schiff (z. B. Constellation): Treffer von vorne, hinten, links, rechts, je eine
  Marke (Notiz + Enter). Klärt Anzahl und Reihenfolge der Schildseiten. Dabei Lichter schalten.
- [ ] Ein Schiff mit StarBreaker extrahieren und exportieren (`npm run ship:svg`, docs/ship-themes.md).
- [ ] `npm run dist` und die gepackte App: Die alte Config wird als `config.json.backup-…` gesichert.
- [ ] Scratchpad aufräumen (Guard blockiert den Agenten), in Claude Code eingeben:
  `! cmd /c rmdir "C:\Users\x\AppData\Local\Temp\claude\s\902612731524\scratchpad\head\node_modules" && cmd /c rmdir /s /q "C:\Users\x\AppData\Local\Temp\claude\s\902612731524\scratchpad\head"`

Offene Fragen:
- [ ] Was tun HAIL LS (`Shift+F11`) und SEN (`V`) im Spiel?
- [ ] Version 2.24.0 freigeben (Skill `release`, `CHANGELOG.md` hat noch keinen Eintrag).

## 2. Nächste Aufgaben für den Agenten

- [ ] **Einstieg:** Nutzer nach dem Ergebnis des Spieltests und den offenen Fragen (Abschnitt 1) fragen, einarbeiten.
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
