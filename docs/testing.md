# Testing

```bash
npm test        # Unit-Tests mit node --test (Node >= 22), plattformunabhängig
npm run test:ui # scripts/test-ui.mjs: baut einmal, startet alle test/*.test.py
                # nacheinander gegen dist/ mit gemockter window.scDeck-Bridge,
                # meldet Fehlschläge gesammelt (braucht Python + Playwright;
                # anderer Interpreter per PYTHON)
python test/screenshots.py <dir> [Klasse ...]
                # kein Test: PNGs aller Seiten (Default + je Schiff), für
                # Pixelvergleiche vor/nach Refactorings und Theme-Design
```

## CI

`.github/workflows/ci.yml` läuft bei jedem Push und Pull Request: `unit` und `ui` unter
Linux, `windows-build` unter Windows mit `npm run dist:dir`. `audit` (`scripts/audit.mjs`)
wird rot bei schweren bekannten Lücken in Laufzeit-Abhängigkeiten oder Electron. `release.yml` baut bei einem Tag den
Download (`docs/development.md`). Electron startet dort nicht;
das Verhalten im Spiel prüft weiterhin der Nutzer.

## Claude-Code-Hooks

Eingerichtet in `.claude/settings.json`, Skripte in `.claude/hooks/`:

- `check-tests.mjs` (Stop): Sind Code-, Config- oder Fixture-Dateien uncommittet geändert, läuft
  `npm test`. Bei Rot arbeitet der Agent weiter. Beim zweiten Versuch darf er aufhören,
  sonst gäbe es eine Schleife.
- `git-guard.mjs` (vor jedem Bash- und PowerShell-Befehl): blockiert Push und destruktive
  Befehle. Er verhindert Versehen und ist keine Sandbox; was ein aufgerufenes Skript tut,
  sieht er nicht. Tests: `node --test .claude/hooks/git-guard.test.mjs` (nicht in `npm test`).

## Dateien

```
test/
├── configValidation.test.js  32 Unit-Tests (inkl. gamelog, accent,
│                             hold, rows/columns, input, action, effects)
├── gamelog.test.js           36 Unit-Tests: Parser (Kanal-Pfad mit
│                             echten Log-Zeilen, Session-Replays,
│                             Legacy-Zonenpfad), Pipeline, Tailer
├── gameEvents.test.mjs       24 Unit-Tests: Reset-/Restore-/Leave-Logik,
│                             Cursor, Snapshot
├── themes.test.mjs           16 Unit-Tests (Präfix-Kette, Merge,
│                             Farbrollen, Slot-Tippfehler-Check, echte
│                             Session → Theme-Kette, Logo-Auswahl)
├── fixtures/
│   ├── session-2026-09-28.log  NEU v2.12: schiffsrelevante Zeilen einer
│   │                         echten Session (Handle → TestPilot), alle
│   │                         Theme-Hersteller
│   └── actionmaps-2026-10.xml  NEU v2.16: echte actionmaps.xml des
│                             Nutzers (3 VKB-Geräte, keine Personendaten)
├── actionmaps.test.js        6 Unit-Tests (v2.16): Parser, Geräte-GUID,
│                             Joystick-Buttons, Tastatur ignoriert
├── inputActions.test.mjs     9 Unit-Tests (v2.16): Matcher
│                             (Joystick per GUID), Flight Ready,
│                             Master-Power
├── input.test.mjs            3 Unit-Tests: Gamepad-ID, Button-Diff
├── telemetryAuth.test.js     20 Unit-Tests: Passphrase, Aktionsliste, Proxy,
│                             persönliche Felder (Schema 5.0, echter gRPC-Server)
├── settings.test.js          22 Unit-Tests: Pfad- und Namensprüfung, Überlagern
├── configUpdate.test.js      16 Unit-Tests: Update der deployten Config
├── triggerAction.test.js   51 Unit-Tests: Auslöser in Config, Freigabe und Telemetrie-Client
├── gameActions.test.mjs      4 Unit-Tests: Auslöser je Toggle-Zustand
├── trigger.render.test.py   UI: Aktion statt Taste, Halten, Ablehnung
├── comboPolicy.test.js       8 Unit-Tests: erlaubte Tastenkombinationen
├── mainWiring.test.js        12 Tests: main.js mit nachgebautem Electron (IPC, Config, Quellen, Beenden)
├── keyDispatch.test.js       50 Unit-Tests: Warteschlangen, Halten, Watchdog; keyDispatchRelease.test.js: 2 zum
│                             schnellen Loslassen und Drücken
├── keySender.test.js         19 Unit-Tests: Versand, Fehler, releaseAll
├── securityFixes.test.js     6 Unit-Tests: Regressionen aus der Sicherheitsprüfung
├── hardening.test.js         18 Unit-Tests: Config-Pfade, Patterns, Tailer
├── settings.render.test.py   Einstellungsfenster mit gemockter Bridge
├── configEdit.test.js        55 Unit-Tests: Änderungen des Editors, Felder je Typ, Dateistil
├── configEditDelete.test.js  27 Unit-Tests: Löschen mit Verweisen, leeren Panels und Seiten
├── configStoreEditor.test.js 50 Unit-Tests: Speichern, Konflikt, Backup, Undo, Zurücksetzen
├── keyCapture.test.mjs       26 Unit-Tests: Tastendruck → Key-Name; gameActionList.test.mjs: 2
├── configEditStructure.test.js 68 Unit-Tests: Widgets, Panels und Seiten verschieben und löschen, IDs, Folgen
├── deckPages.test.mjs        10 Unit-Tests: Spalten, Seite nach dem Neuladen; editorStructure.test.mjs: 14 zu
│                             Klick → Änderung
├── configEditAdd.test.js     27 Unit-Tests: Widgets, Panels und Seiten anlegen; editorAdd.test.mjs: 27 zu Formular → Änderung
├── configEditOptions.test.js  Unit-Tests: weitere Felder eines Widgets; editorOptions.test.mjs: Formular → Änderung,
│                             Live-Werte gegen das Schema
├── editor.options.render.test.py  „More options“ im Editorfenster, spaceBefore im Deck
├── configEditorWrite.test.js 3 Unit-Tests: Der Editor schreibt nichts, was die App nicht wieder lesen kann
├── releaseScripts.test.mjs  15 Unit-Tests: Tag, Changelog, Release-Text, Lizenzliste
├── requires.render.test.py   Toggles mit `requires`: gesperrt, solange der Master aus ist
├── editorDrag.test.mjs       Unit-Tests: Ablegen in der Liste → Änderung; editor.drag.render.test.py: Ziehen mit der Maus
├── editor.add.render.test.py Anlegen im Editorfenster mit gemockter Bridge, 23 Prüfungen
├── editor.structure.render.test.py  Umbau im Editorfenster mit gemockter Bridge, 59 Prüfungen
├── editor.render.test.py     Editorfenster mit gemockter Bridge, 74 Prüfungen;
│                             einzeln: python test/editor.render.test.py <prüfung ...>
├── scancode.test.js          10 Unit-Tests (Mapping, Flags,
│                             Sequenz + Timing, Namensstabilität,
│                             Struct-Layout)
├── render.test.py            Playwright headless: Rendering, Toggle
│                             (Tap + Long-Press-Korrektur), Nav,
│                             Reset, Power-Seite (Spalten, Tap/Hold),
│                             Input-Debug-Zeile, Eingaben → Power-
│                             Toggles (v2.16), Quit, Error-Screen
├── telemetrySchema.test.js   7 Unit-Tests: Descriptor finden/schneiden
├── telemetry.test.js         NEU v2.18: 12 Tests, Differ gegen echte
│                             Aufnahme, Client gegen echten gRPC-Server
├── telemetryBinding.test.mjs NEU v2.18: 10 Unit-Tests live/pending/Sync
├── telemetryShip.test.mjs    NEU v2.19: 7 Unit-Tests Sitz/Schiff/Theme
├── telemetryCli.test.mjs     Passphrase-Abfrage der Telemetrie-Skripte
│                             (Antwort, Umgebung, Abbruch)
├── annunciators.test.mjs     NEU v2.22: 3 Unit-Tests Lampenliste/-zustände
├── displayValues.test.mjs    NEU v2.23: 3 Unit-Tests Boost + Bestände
├── fixtures/telemetry/       NEU v2.18: Aurora-Mitschnitt (543 Frames,
│                             ohne aUEC) + schema-4.10.201.48085.desc
├── fixtures/ui-config.json   NEU v2.21: feste Config (Stand v2.17.2,
│                             Handle → TestPilot) für render/hotreload/
│                             gamelog.render – unabhängig von config.json
├── cycle.render.test.py      NEU v2.21: Playwright, Cycle-Widget
├── combat.render.test.py     NEU v2.23: Playwright, Boost, Gegenmaßnahmen,
│                             Layout
├── fixtures/combat-config.json  Stand v2.23 der config.json ohne gamelog,
│                             für combat.render
├── telemetry.render.test.py  NEU v2.18: Playwright, eigene Config:
│                             Live-Werte, Tap bestätigt/zurück, Sperre
├── telemetryGauges.test.js   Status- und Quantum-Felder, optionale Felder
├── statusWidgets.test.js     Config und Freigabe: gauge, shield, quantum, actionOnly, autoPage
├── quantum/gauges/autoPage/actionOnly.test.mjs  reine Logik dazu
├── statusReview.test.mjs     Regressionen aus der Sicherheitsprüfung dazu
├── status.render.test.py     Playwright: Anzeigen, Sprungablauf, Seitenwechsel,
│                             Schiffsdarstellung, Passform in jedem Ship-Theme
├── shipStatus/silhouettes.test.mjs  reine Logik der Schiffsdarstellung
├── shipOutline.render.test.py  Playwright: lokale Umrisse; baut selbst mit
│                             SCDECK_SHIP_ASSETS=test/fixtures/ships in ein Temp-Verzeichnis
├── spread.render.test.py     Playwright: Panel-Option `spread`, eigene Config
├── fixtures/ships/           eigene Test-SVGs (gültig und bösartig), kein Spielmodell
├── fixtures/status-config.json  Config-Vorlage v2.24 ohne gamelog/input
├── telemetryNotice.test.mjs  reine Logik des Warnbalkens (Grund, Wartezeit, Texte)
├── notice.render.test.py     Playwright: Warnbalken, Sperre und Dimmen ohne Telemetrie, BOOST beim
│                             Abriss; einzelne Prüfung: Name als Argument
├── telemetry_bridge.py       Helfer für die Suiten: simulierte Telemetrie (live, sitzend, zu Fuß)
├── fixtures/notice-config.json  Config für notice.render
├── hotreload.test.py         Playwright: Hot-Reload behält Seite/Toggle
├── gamelog.render.test.py    Game-Events + Theme-Wechsel in der UI,
│                             Persistenz (Queue, Restore, Cursor, Save)
└── screenshots.py            NEU v2.10: Helfer (nicht in test:ui),
                              PNGs aller Seiten, optional je Schiff;
                              SCDECK_CONFIG = andere Config
```

## Regeln und Lehren

Ohne simulierte Telemetrie ist das Deck in jeder UI-Suite gesperrt (docs/adr/0022): `telemetry_bridge.py` nutzen.

Neue Testdateien `*.test.js`/`*.test.mjs`/`*.test.py` in `test/` laufen automatisch
mit. `npm run test:ui` baut ohne die lokalen Umrisse des Nutzers (`SCDECK_SHIP_ASSETS` auf ein leeres
Temp-Verzeichnis); einzeln gestartete Suiten nehmen das vorhandene `dist/`. Unit-Testdateien laufen parallel in eigenen Prozessen. Wer Server oder Clients
öffnet, schließt sie in einem `after`-Hook, sonst hängt der Lauf nach einem Fehlschlag.

`render`/`hotreload`/`gamelog.render` waren seit dem Config-Update d05c52f
rot (lasen die Nutzer-`config.json`, erwarteten SAFETIES/OVRCLK) und laden
seit v2.22 `test/fixtures/ui-config.json`. Neue Suiten immer mit eigener
Config bauen. Die Reparatur deckte einen echten v2.19-Fehler auf:
`themeClassOf` ignorierte das Game.log-Schiff, solange der Watcher-Status
noch nicht angekommen war (getrennte IPC-Nachrichten) → behoben, Test.
`render.test.py` entfernt `input` aus der geladenen Config, sonst bräche der
Opt-in-Check.
**Windows-Konsole:** Die Suiten geben `✓` aus – direkt gestartet und
ohne `PYTHONIOENCODING=utf-8` (bzw. `chcp 65001`; `test:ui` setzt es selbst) bricht Python mit
`UnicodeEncodeError` (cp1252) ab, obwohl der Test selbst grün wäre.
Auf der Nutzer-Maschine: `python` (nicht `python3` – unter Windows ein
Store-Alias ohne Python dahinter; `test:ui` ist entsprechend umgestellt),
Playwright via `pip install playwright` + `python -m playwright install
chromium` installiert.

**Pixelgleichheit beim Theme-Umbau:** Vor dem Umbau Referenz-PNGs des
Default-Looks aufgenommen; nach jeder Stufe (Infrastruktur, erweiterte
Slots, Themes) byte-identisch verglichen – der Default-Look ist durch
v2.10 unverändert.

Die Suiten interagieren mit echten Pointer-Events und brechen (gewollt) bei
Interaktionsänderungen.

**Gelernte Lektion (v2.4, in v2.9 erneut relevant geworden):** Nach
UI-Verhaltensänderungen `dist/` neu bauen **und** die Playwright-Suiten
anfassen, bevor ein Stand als "grün" gilt. Der Wechsel des Toggle-Taps
auf pointerup hat erwartungsgemäß alle Toggle-Interaktionen in den
UI-Tests gebrochen (dispatchten nur `pointerdown`) – Suiten wurden auf
down+up-Taps umgestellt und um Long-Press-Assertions erweitert
(pointerdown allein sendet nichts; Hold flippt ohne Keys; Release nach
Hold ist kein zweites Toggle).
