# Projektverlauf

Kurzfassung der Arbeitssitzungen, chronologisch. Versionen im Überblick: `CHANGELOG.md`.

1. Ausgangsfrage: eigenes Tastensende-Tool fürs Xeneon Edge, GameGlass-artig.
2. Empfehlung Electron + nut.js statt AutoHotkey/robotjs; Klärung Star
   Citizen + EAC (Keyboard-only ist sicher).
3. Vanilla-JS-Version gebaut, dann auf Wunsch zu React + Zustand + MUI
   migriert.
4. Bug: Tasten kamen nirgends an → Fokus-Diebstahl durchs Electron-Fenster
   → Fix `focusable: false`.
5. Cockpit-Panel-Optik nach Screenshots des Nutzers: Schema
   `pages/panels/widgets`, Toggles, Seitennav; mit Playwright verifiziert.
6. Code-Review (Rolle: kritischer Entwickler) → 14 Punkte, 12 umgesetzt
   inkl. Tests.
7. Bug: Config im Dev-Betrieb nie aktualisiert → Dev/Prod-Pfadtrennung +
   Hot-Reload gebaut und getestet.
8. Gesamter Code auf Englisch übersetzt, alle Tests erneut grün.
9. Separate Recherche: kein API-Zugriff auf SC-Gamestates; Game.log als
   Event-Trigger identifiziert (eigenes Handover-Dokument).
10. **v2.4**: Game.log-Integration für Toggle-Reset/-Restore
    (Instanz-ID-Ansatz, Per-Schiff-Memory, konfigurierbare Patterns).
    Dabei stale `dist/` + gebrochene Alt-Tests gefunden und gefixt.
11. **v2.5–v2.7** (aus dem Code rekonstruiert, Session ohne Handoff-Update):
    Reset-Button ⟲ mit Long-Press-Guard, `useLongPress`-Hook,
    Verzeichnis- statt Datei-Watching für Hot-Reload, Watcher-Neustart
    bei jedem did-finish-load, echte Nutzer-Config statt Platzhalter.
12. **v2.8**: Nutzer meldet: RCtrl/RAlt kommen im Spiel als LCtrl/LAlt an
    → Extended-Flag-Diagnose, `scancodeSender.js` (koffi/SendInput) als
    bevorzugter Pfad mit nut.js-Fallback, 9 neue Unit-Tests,
    Struct-Layout verifiziert. **Vom Nutzer im Spiel bestätigt.**
13. **v2.9**: nut.js komplett entfernt (Validierung gegen
    Scancode-Tabelle, Namensstabilitäts-Test); Long-Press auf Toggles =
    manuelle Zustandskorrektur ohne Tastenversand (`useTapOrHold`,
    `correctToggle`, amber Holding-Feedback, StatusBar-Meldung);
    Toggle-Tap bewusst auf pointerup verlegt; alle drei Playwright-Suiten
    entsprechend angepasst und erweitert. 47 Unit-Tests + 3 UI-Suiten grün.
14. **v2.10**: Nutzerwunsch „Styling je nach aktuellem Schiff“. Erst
    Rückfragen + Vorschläge, dann gemeinsam festgelegt (Themes im Code,
    Modell mit Hersteller-Fallback, Farben + Formen/Schrift + Grafik,
    Default bei allen Verlassen-Events, fremde Schiffe ebenfalls, nur
    englischer Client, Dev-Vorschau). Analyse der echten Game.log ergab:
    `OnEntityEnterZone` fehlt komplett → Schiffserkennung war tot.
    Neue Erkennung über den Schiffs-Chatkanal (Idee aus verselink) +
    Ausparken/Einlagern/ClearDriver für frische Instanzen (Phase 1, mit
    Replay der echten Session getestet). Theme-Infrastruktur ohne
    sichtbare Änderung, pixelgleich verifiziert (Phase 2). Themes MISC
    (Hersteller, Starlancer = Starfarer laut Nutzer), RSI, RSI_Apollo nach
    Referenzbildern + Dev-Theme-Wähler (Phase 3). `accent` in config.json
    akzeptiert Farbrollen. 78 Unit-Tests + 3 UI-Suiten grün.
15. **v2.11**: Nutzer liefert Screenshots weiterer Schiffe. Rückfragen →
    Entscheidungen: Hersteller-Themes ja, CRUS nicht kursiv, 400i blauer,
    L-22 = L-21, Pixel-/Mono-Schriften bündeln. Neue Slots (pixelgleich
    verifiziert), 8 neue Themes, RSI_Apollo in RSI aufgegangen (Aurora
    gleich). 80 Unit-Tests + 3 UI-Suiten grün (UI-Suite prüft zusätzlich
    Modell-Theme RSI_Constellation über RSI).

16. **Packaging** (Commit `86bb8c0`, ohne Handoff-Update): electron-builder,
    NSIS-Installer + portable .exe, `scripts/build.mjs`.
17. **v2.12**: Nutzer liefert neue Game.log (Session mit allen Theme-
    Schiffen) → per Replay durch den echten Parser geprüft: alles korrekt,
    als Fixture-Test übernommen. Dann Persistenz der Per-Schiff-Zustände:
    Cursor-Konzept (Session + Zeile je Event), Snapshot in userData,
    Event-Queue beim Start; behebt nebenbei den Hot-Reload-Replay-Bug.
    94 Unit-Tests + 3 UI-Suiten grün.
18. **v2.13**: Nutzer liefert 15 Hersteller-Logos (SVG, teils schwarz,
    teils mehrfarbig) und ignoriert den Ordner in Git. Silhouette per
    CSS-Maske in Theme-Farbe (Vorschau aller Logos vorab geprüft),
    Data-URLs wegen CORS/`file://`, Auswahl per Präfix auch ohne Theme.
    97 Unit-Tests + 3 UI-Suiten grün.
19. **v2.13.1**: Nutzerwunsch: Logos zentriert in jedem Panel statt einmal
    unten rechts. Wasserzeichen von `App.jsx` nach `Panel.jsx` verschoben,
    UI-Test um Zentrierungs-Check erweitert. Alle Suiten grün.
20. **v2.14**: Power-Management. Recherche: Komponenten/Power-Zustand nicht
    auslesbar (Game.log, erkul) → zustandslose Buttons. Für Quantum/Radar/
    Cooler/Life Support keine Keybinds gefunden → vorerst nur WPN/THR/SHD.
    Neu: `hold` für Buttons (Tap = +1, Halten = MAX/MIN per langem
    Tastendruck), Panel-Option `rows` (Spalten wie im MFD), Seite POWER.
    Bestehende Seiten pixelgleich (nur Seitenzähler 1/3 → 1/4).
    101 Unit-Tests + 3 UI-Suiten grün. Nächstes: Phase B (Eingaben mitlesen).
21. **v2.15**: Phase B. Erst Spike auf dem Zielsystem (Hook im Worker,
    Timing, Injected-Flag), dann eingebaut: `inputHook.js`/-Worker,
    `src/joystick.js`, Debug-Zeile, Config `input`. Eigene Tasten per
    `dwExtraInfo` markiert. `scripts/build.mjs` führt jetzt auch
    `themes.test.mjs` aus (fehlte). 111 Unit-Tests + 3 UI-Suiten grün,
    Hook auch aus asar geprüft. Nutzer-Config: `input` aktiviert für Test.

22. **v2.16**: Praxistest v2.14/v2.15 bestanden (MAX/MIN per Halten,
    Tasten + Joystick kommen bei SC im Vordergrund an, Button-Nummern = SC).
    Erkenntnisse: Schiffe starten aus, Flight Ready = `RightAlt+R` und nur
    Einschalter, Master-Power behält Einzelzustände. Phase C gebaut:
    `actionmaps.js`, `src/inputActions.js`, `action`/`effects` in der
    Config, Power-Toggles `initial: false`. 128 Unit-Tests + 3 UI-Suiten
    grün, Electron-Smoke-Test mit echter actionmaps.xml ohne Warnungen.

23. **v2.17**: Praxistest Phase C (siehe docs/power-management.md). Rückfragen → Entscheidungen:
    frisches Schiff zeigt alles aus, U bringt WPN + SHLD (THR nicht), P bei
    Power aus wirkt nicht, Flight Ready nur einmal je Schiff, Aufstehen sperrt
    nichts. Spielende-Erkennung (`SystemQuit`) bewusst nicht gebaut (docs/known-limitations.md).
    Neu: `requires` an Toggles, `once` in `effects`. 133 Unit-Tests + 3
    UI-Suiten grün.

24. **v2.17.1**: Praxistest v2.17 bestanden bis auf Flight Ready: SC lässt
    es (am Stick) beliebig oft zu. `"once"` aus `effects.v_flightready`
    entfernt, Tests angepasst (Flight Ready wirkt jedes Mal; `once` per
    synthetischer Config weiter getestet).

25. **v2.17.2**: Portable-Build startete nicht ("Cannot find module
    './actionmaps'"): `actionmaps.js` stand nicht in der `files`-Liste von
    `electron-builder.yml`, im Dev-Modus fiel das nicht auf. Eingetragen.
    Neue Main-Process-Module müssen immer dort ergänzt werden.

26. **Telemetrie Phase 0 → 1 (2026-11-26/29)**: Schema aus der Exe +
    Recorder (Phase 0, Commit ae1486e). Nutzer hat die Telemetrie
    eingeschaltet und drei Mitschnitte mit Marken gemacht (Starlancer mit
    vertauschten Tasten, m80, Aurora Mk2); Auswertung + Game.log-Vergleich
    in docs/telemetry.md. Türen und Power-Verteilung liefert 4.10 nicht, PROX/HUD laut
    Nutzer nicht relevant. **v2.18** = Phase 1: `telemetry.js`,
    `src/telemetryBinding.js`, `telemetry`-Bindung an 11 Toggles,
    Statusleiste, Paket-Prüfung in `build.mjs`. 163 Unit-Tests +
    Telemetrie-UI-Suite grün, `dist:dir`-Build verifiziert.

27. **v2.19 = Telemetrie Phase 2** (2026-11-29): Praxistest v2.18 vom
    Nutzer bestanden. Theme/Statusleiste aus dem Sitz, Mk2/Mk_II über die
    Entity-Klasse gelöst (Test mit allen 11 Schiffen), Eingaben zu Fuß
    gesperrt, Tastatur-Hook pausiert bei verbundener Telemetrie.
    Per-Schiff-Speicher bleibt beim Game.log. 171 Unit-Tests +
    Telemetrie-UI-Suite grün, `dist:dir` verifiziert.

28. **v2.20 = Deck-Sperre zu Fuß** (2026-11-29): Praxistest v2.19
    bestanden; dabei THR-Tap zu Fuß → Inventar. Konsequenzen besprochen
    (sperrt nur bei sicherem „steht“, Hinsetzen entsperrt sofort, Bänke
    ungeprüft, nur das Deck), Nutzer: alles sperren, Ausnahmen PTT, HAIL,
    HUD, Lichter. `onFoot` an Widgets. 173 Unit-Tests + Telemetrie-UI-Suite
    grün.

29. **v2.21 = Cycle-Widget + UI-Tests repariert** (2026-11-29): Praxistest
    v2.20 bestanden; Nutzer: zu Fuß ergibt keine Taste Sinn → alle
    `onFoot`-Ausnahmen entfernt (v2.20 so committet). HUD wird Cycle
    (Nutzer: 1ST/3RD, im Schiff nur 2 Zustände, Ansicht bleibt beim
    Aufstehen). Alte Playwright-Suiten auf `test/fixtures/ui-config.json`
    umgestellt, dabei Theme-Fallback-Fehler aus v2.19 gefunden und
    behoben. 176 Unit-Tests + 5 UI-Suiten grün.

30. **v2.22 = Praxistest-Fixes + Phase 3** (2026-11-29): HUD-Cycle synchron
    mit F4/Stick (`action`), Ansicht spielerweit (`global`); Indikatoren
    RADAR/COOLER/LIFE SUP (Toggle ohne Keys) im Powermanagement; Pips
    nicht verfügbar (kein Feld); Warnlampen-Reihe, konfigurierbar. v2.21
    ging nie als eigener Commit raus. 184 Unit-Tests + 5 UI-Suiten grün.

31. **v2.23** (2026-12-03): Boost-Widget, Gegenmaßnahmen, Layout-Optionen, HUD-Widget
    entfernt (Details: docs/telemetry.md, „Phase 3b“). 188 Unit-Tests + 6 UI-Suiten grün.

32. **Agenten-Setup** (2026-12-20, ohne neue Version): `CLAUDE.md`, Handover in `docs/` aufgeteilt,
    Tests auf `node --test`, CI, Hooks, vier Skills, vier Subagenten, Security-Baseline.
    Auftrag: `docs/agent-setup.md`.

33. **Sicherheit und SC 5.0** (2026-12-20): Funde der Baseline behoben, Tastatur-Hook entfernt,
    Einstellungsfenster, Passphrase und Aktionsliste der Telemetrie 5.0, persönliche Daten aus dem Repo.

34. **v2.24.0** (2026-12-28): Schiffsansicht, Sperre ohne Telemetrie, Seite SHIP / FLIGHT, Panel-Option `spread`,
    DOORS OPENED live. Nach Spieltests entfernt: ALARM, SIL, PROX, STABILITY, DOORS LOCKED.
    669 Unit-Tests + 12 UI-Suiten grün.

## Praxistests ohne eigenen Eintrag

- Praxistest v2.22 (Nutzer, 2026-12-03): F4 synchron ✓, Indikatoren ✓,
  Warnlampen ✓; HUD nach Schiffswechsel wieder zurückgesetzt → erledigt
  durch Entfernen des HUD-Widgets.
- Game.log-Tracking läuft produktiv (Config enabled mit echtem Pfad + Handle).
- Schiffserkennung v2.10 mit dem Log vom 2026-09-28 belegt (docs/gamelog.md).
