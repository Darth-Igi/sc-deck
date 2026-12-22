# SC Deck: Status

Hier stehen der aktuelle Stand, offene Punkte und die nächsten Aufgaben, höchstens 80 Zeilen.
Am Ende jeder Sitzung aktualisieren, Erledigtes entfernen.

## Stand (2026-12-22)

- App: v2.23.0 plus Umbau auf Branch `feat/sc5-hardening` (Basis `chore/agent-setup`), lokal committet,
  **im Spiel nur teilweise getestet**. Version 2.24.0 ist vorgeschlagen, noch nicht angehoben.
- 2026-12-22: Schiffsdarstellung im Schild-Widget gebaut (docs/adr/0018 bis 0020, Verhalten in
  `docs/telemetry.md`, Silhouetten und Konverter `npm run ship:svg` in `docs/ship-themes.md`). Kommt in
  2.24.0. Spieltest 2026-12-22 eingearbeitet: Kreis, Schildstufen 40/20 %, Treffer unter Dauerbeschuss,
  blinkende Warnlampen (HIT), mit Telemetrie bestimmt der Sitz das Schiff (docs/adr/0021, 5.0 loggt keinen
  Ausstieg mehr).
- Inhalt des Umbaus:
  - Sicherheitsfunde, Stand je Fund in `docs/security-review-2026-12.md`; Electron 45
  - Einstellungsfenster (⚙ halten) für Game.log-Pfad, Spielername, Passphrase (docs/adr/0014)
  - Telemetrie 5.0 mit Passphrase; Tastatur-Hook entfernt (docs/adr/0013)
  - 14 Toggles nutzen Spielaktionen statt Tasten (docs/adr/0016, Zuordnung in `docs/telemetry.md`)
  - Vollbild-Fix, neue Widgets Gauge, Schild, Quantum, Segment-Toggle, automatischer Seitenwechsel
    (docs/adr/0017). Die `config.json` ist darauf umgestellt, die alte liegt lokal als
    `config.json.backup-2026-12-20`.
- Zuletzt grün: 630 Unit-Tests, 10 UI-Suiten (2026-12-22). Der Main-Prozess lief gegen einen nachgebauten Spielserver.
- Gepusht ist nur `chore/agent-setup` bis Phase 8 (`6c9595f`). Das Repo bleibt vorerst öffentlich.

## 1. Zuerst: Test im Spiel (Nutzer)

Vorbereitung: in den Spieloptionen „Game Telemetry“ und „Game Telemetry Actions“ an, Deck mit `npm run dev`
starten, Pfad und Passphrase eintragen. Die Statusleiste zeigt dann `TELEMETRY: LIVE`.

- [x] 2026-12-22: CPL schaltet, Quantum-Phasen passen, Scan wechselt die Seite.
- [ ] ESP: im Spiel „Toggle ESP“ auf `Ctrl+E` legen, dann prüfen (ESP war nicht belegt). Danach testen, ob die
  Aktion `v_ifcs_toggle_esp` mit Belegung schaltet (dann Aktion statt Taste).
- [ ] Sitz bestimmt das Schiff: hinsetzen (Theme sofort), aufstehen (sofort Default + Sperre, Toggles
  `initial`), wieder hinsetzen (Toggles zurück), anderes Schiff, Theme-Wechsel ohne Game.log-Ausstieg.
- [ ] Schild-Kreis, Farben 40/20 %, getroffene Seite leuchtet unter Dauerbeschuss, HIT-Lampe blinkt.
- [ ] SCM/NAV, VTOL, GRAV COMP, SPD LIMIT, GIMBAL LOCK, REQUEST LANDING; Schilde, Rumpf, Treibstoff stimmen mit dem MFD überein.
- [ ] Mining, Salvage oder Scan aktivieren: Das Deck wechselt die Seite und danach zurück.
- [ ] Tasten, Halten (+1/−1), BOOST, FLARE/CHAFF/BOTH mit Bestand, Joystick schaltet Toggles mit.
- [ ] Einmal mit `"telemetry": { "enabled": false }`: Alles läuft über Tasten.
- [ ] Schiffsdarstellung: Schildtreffer blitzen, NAV/Quantum zeigt „OFF“ ohne Blitz, Bogen wächst beim
  Nachladen bis 100 %; Rumpf-Füllstand und Farbe passen zum MFD, Verlust läuft sichtbar ab; Fahrwerk beim
  Landen; Lichtkegel (in 5.0 ungeprüft); Lesbarkeit auf dem Xeneon.
- [ ] Ein Schiff exportieren (`npm run ship:svg`, docs/ship-themes.md) und Linienfilter einstellen.
- [ ] `npm run dist` und die gepackte App: Die alte Config wird als `config.json.backup-…` gesichert und ersetzt.

Die Aktionsliste in `recordings/` entstand im Hauptmenü. Ob die Aktionen im Schiff wirken, ist offen.

## 2. Entscheidungen des Nutzers

- [ ] Was tun NAV F (`F2`), HAIL (`F11`), HAIL LS (`Shift+F11`) und SEN (`V`) im Spiel? Erst dann
  lassen sie sich einer Aktion zuordnen.
- [ ] Reißt die Verbindung mitten in einer Aktion ab (gRPC `UNAVAILABLE`), sendet das Deck heute die Taste.
  Empfehlung: nur einen Fehler zeigen, die Aktion könnte schon gelaufen sein.
- [ ] Sperrt das Spiel Aufrufe vorübergehend (`RESOURCE_EXHAUSTED`), sendet das Deck ebenfalls die Taste.
  Empfehlung: so lassen. Änderungen an beiden Punkten betreffen `test/triggerAction.test.js`.
- [ ] Version 2.24.0 freigeben (Skill `release`, `CHANGELOG.md` hat noch keinen Eintrag).

- [ ] Mitschnitt mit einem großen Schiff (z. B. Constellation): Treffer von vorne, hinten, links, rechts,
  je eine Marke (Notiz + Enter). Klärt Anzahl und Reihenfolge der Schildseiten. Dabei Lichter schalten.

## 3. Nächste Aufgaben für den Agenten

- [ ] Fehler aus dem Spieltest beheben, Entscheidungen aus Abschnitt 2 umsetzen.
- [ ] Ungenutzten Tastatur-Zweig in `src/inputActions.js` und `actionmaps.js` entfernen.
- [ ] Bereinigung der Git-History vorbereiten: Spielername, Installationspfad und „client node“-ID stehen in
  alten, öffentlichen Commits. Vorher ein Backup anlegen; die Ersetzungsliste bleibt außerhalb des Repos.

## 4. Veröffentlichen, in dieser Reihenfolge

1. Bereinigte History per Force-Push (nur der Nutzer), **bevor** der neue Stand gepusht wird.
2. Neuen Stand pushen (Nutzer), dann alle vier CI-Jobs prüfen (Agent). Der Job `audit` lief noch nie in der CI.
3. Pull Request nach `main`, Merge nur nach ausdrücklichem OK.
4. Branch-Schutz für `main` mit den Pflicht-Checks `unit`, `ui`, `windows-build` (Nutzer).

## Wo was steht

- `CLAUDE.md`: Regeln, Befehle, Modulkarte, Verweise auf alle Themen-Dokumente
- `docs/backlog.md`: spätere Aufgaben
- `CHANGELOG.md`, `docs/history.md`: was bisher geschah
