# Backlog

Offene Aufgaben ohne festen Termin. Was als Nächstes ansteht, steht in `Handover.md`.

## Warten auf einen SC-Patch

- **Raketen:** sobald ein Patch Modus oder Bestand liefert. Bei jedem Patch `schema.txt` prüfen.
- **Pips/Slots:** ebenso, nach Pip-/Slot-Feldern suchen (docs/adr/0007).
- **Schilde, Rumpf, NAV/SCM:** Anzeige-Widgets ab 5.0 LIVE. Vorschlag vom 2026-11-26, im Detail nicht abgenommen.
- **`TriggerGameAction` (Telemetrie Phase 4, ab 5.0 LIVE):** vorhandene `action`-Namen statt
  Scancodes (kein Fensterfokus, keine Keybinding-Abhängigkeit), `ListTriggerableActions` zur
  Config-Prüfung; der Scancode-Sender bleibt Fallback. Braucht
  `server.game.telemetry.trigger.actions.enabled`, vom Autor ungetestet. Nicht abgenommen.

## Sicherheit

Funde und Nachweise: `docs/security-review-2026-12.md`. Reihenfolge = Vorschlag.

- **S1 Tastatur-Hook:** Im Main-Prozess nur Tasten aus den bekannten Belegungen samt Modifiern weiterreichen,
  `lastInputs` nur bei `debug` füllen, neutrale Startconfig ohne `keyboard`/`debug` ausliefern.
- **S3 Electron-Härtung:** Navigation und neue Fenster ablehnen, CSP in den Build, `senderFrame` prüfen,
  `ELECTRON_START_URL` nur ungepackt auswerten.
- **S2 Tastenversand:** nur Kombinationen zulassen, die in der geladenen Config stehen; Windows-Tasten sperren.
- **S6 Electron-Upgrade:** auf eine unterstützte Version heben; Hook, koffi, Gamepad-API und Packaging unter
  Windows testen. Danach Electron im CI-Audit mitprüfen und `continue-on-error` entfernen.
- **S10 Persönliche Daten:** Spielername im Kommentar und „client node“-IDs in Fixtures ersetzen, Startconfig
  von der Nutzer-Config trennen. Ob die Historie bereinigt wird, entscheidet der Nutzer.
- **S4/S5 Config-Prüfung:** nur bekannte Pattern-Namen, Zeilenlänge begrenzen, Regex mit Zeitlimit (Worker);
  Netzwerkpfade ablehnen.
- **S7 Gehaltene Tasten:** gedrückte Tasten im Sender mitführen und in jedem Fall lösen, Watchdog an der Queue vorbei.
- **S8 Sonderfälle:** `Object.hasOwn` bzw. `Map`, `onLine` absichern, Gruppen in Patterns prüfen.
- **S9, S11, S12, S13:** Größengrenzen, Loopback-Prüfung im Client ohne Proxy, aUEC-Stand im Mitschnitt
  ausfiltern, Actions und `playwright` auf feste Versionen setzen.

## Features

- Formular-basierter Editier-Modus in der App (schreibt `config.json`).
- Waffen-Preset anzeigen (Felder `preset_name`/`preset_index` gibt es schon in 4.10). Vorschlag vom 2026-11-26, nicht abgenommen.
- Power-Dreieck/Slider-Widget („Could have“).

## Offene Prüfungen im Spiel

- Schiffserkennung: im Log nicht belegt sind Tod, Zerstörung, Spielneustart und Wiedereinstieg nach erneutem Ausparken.
- Persistenz: im Schiff Toggles setzen, App beenden und neu starten; Zustand und Theme müssen sofort wieder da sein.
- Power: Reset-Werte nach F8, Kopplung der Kanäle (offen seit 2026-10-05).
- Deck-Sperre: Bänke/Stühle in Stationen.

## Rückmeldung des Nutzers

- Logos: Größe, Deckkraft und Position auf dem Edge (pro Theme über `art.logo*` einstellbar).
- Wirkung der Ship-Themes aus v2.11 auf dem Edge.
