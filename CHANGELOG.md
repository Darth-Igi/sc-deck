# Changelog

Eine Zeile pro Version, neueste zuerst. Hintergründe: `docs/history.md`.

| Version | Datum | Inhalt |
| --- | --- | --- |
| 2.25.1 | 2026-12-29 | Fertiger Download über GitHub Releases, MIT-Lizenz und Lizenztexte der Bibliotheken, README für Spieler; `tar` 8 beim Paketbau |
| 2.25.0 | 2026-12-29 | Editor fürs Deck: Widgets, Panels und Seiten anlegen, ändern, verschieben (auch mit der Maus) und löschen, mit Undo, Backup und Zurücksetzen; abhängige Toggles sind gesperrt, solange der Master aus ist; hängender BOOST behoben; Panel-Linien der Schiffsansicht bei Rumpfschaden; Main-Prozess und Store in Module geteilt, Vite 8 |
| 2.24.0 | 2026-12-28 | SC 5.0: Telemetrie mit Passphrase, Spielaktionen statt Tasten, Sperre ohne Telemetrie; Schiffsansicht mit Schilden und Rumpf, Quantum-Ablauf, automatischer Seitenwechsel, Einstellungsfenster; SHIP und FLIGHT auf einer Seite, DOORS OPENED live; Electron 45, Sicherheitsfixes |
| 2.23.0 | 2026-12-03 | Boost-Widget, Gegenmaßnahmen mit Bestand, Panel-Stapeln und Gewichte; HUD-Widget entfernt |
| 2.22 | 2026-11-29 | Warnlampen-Reihe, Indikatoren RADAR/COOLER/LIFE SUP, HUD-Cycle synchron mit F4/Stick |
| 2.21 | 2026-11-29 | Cycle-Widget, UI-Suiten auf feste Fixture-Config umgestellt (kein eigener Commit, in 2.22 enthalten) |
| 2.20 | 2026-11-29 | Deck-Sperre zu Fuß |
| 2.19 | 2026-11-29 | Telemetrie Phase 2: Schiff, Sitz und Theme; Tastatur-Hook pausiert bei Telemetrie |
| 2.18 | 2026-11-29 | Telemetrie Phase 1: Toggles zeigen den echten Zustand |
| 2.17.2 | 2026-10-12 | Build-Fix: `actionmaps.js` fehlte im Paket |
| 2.17.1 | 2026-10-12 | Flight Ready wirkt jedes Mal, `once` aus der Config entfernt |
| 2.17 | 2026-10-10 | Master-Power: WPN/THR/SHLD hängen per `requires` an POWER |
| 2.16 | 2026-10-09 | Tastatur- und Joystick-Eingaben schalten Toggles über `actionmaps.xml`, Flight Ready schaltet alles ein, Power startet aus |
| 2.15 | 2026-10-06 | Physische Eingaben mitlesen (Prototyp) |
| 2.14 | 2026-10-06 | Power-Seite: je System +1/−1/On-Off, Halten = MAX/MIN |
| 2.13.1 | 2026-10-05 | Logos zentriert in jedem Panel |
| 2.13 | 2026-10-05 | Hersteller-Logos als Wasserzeichen in Theme-Farbe |
| 2.12 | 2026-10-05 | Per-Schiff-Zustände überleben einen App-Neustart; Klassennamen mit echter Game.log belegt |
| 2.11 | 2026-10-04 | Themes für Aegis, Anvil, Crusader, Drake, Kruger, Origin 400i/M80, RSI Aurora/Constellation |
| 2.10 | 2026-09-27 | Schiffserkennung über den Schiffs-Chatkanal, Ship-Themes mit Hersteller-Fallback |
| – | 2026-09-27 | Packaging mit electron-builder |
| 2.9 | 2026-07-26 | nut.js entfernt, Long-Press-Korrektur an Toggles |
| 2.8 | 2026-07-26 | Eigener Scancode-Sender: RCtrl/RAlt kommen korrekt an (kein eigener Commit, in 2.9 enthalten) |
| 2.5–2.7 | Juli 2026 | Reset-Button mit Long-Press, robusterer Config-Hot-Reload |
| 2.4 | Juli 2026 | Game.log-Integration: Toggles je Schiff zurücksetzen und wiederherstellen |
