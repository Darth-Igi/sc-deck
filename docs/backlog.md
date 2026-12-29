# Backlog

Offene Aufgaben ohne festen Termin. Was als Nächstes ansteht, steht in `Handover.md`.

## Warten auf einen SC-Patch

- **Raketen:** sobald ein Patch Modus oder Bestand liefert. Bei jedem Patch `schema.txt` prüfen.
- **DOORS LOCKED:** Button am 2026-12-28 entfernt. `v_lock_all_doors`/`v_unlock_all_doors` wirken im Spiel nicht, auch nicht
  über das Stream Deck, und `doors.lock_state` ändert sich nicht. Bei jedem Patch neu prüfen; wirkt die Aktion, den
  Toggle wieder ins Panel SHIP aufnehmen (Aktion je Zustand, Bindung an `doors.lock_state`, siehe `docs/telemetry.md`).
- **Precision Mode:** keine Aktion in der Liste, auch nicht im Build 5.0.205.51942 (2026-12-29). Bei jedem Patch
  `npm run telemetry:actions` laufen lassen und nach `precision` suchen (`docs/telemetry.md`).
- **Pips/Slots:** ebenso, nach Pip-/Slot-Feldern suchen (docs/adr/0007). Erst dann das Power Management ausbauen;
  ein Power-Dreieck mit geschätzten Werten kommt nicht (Nutzer, 2026-12-29).

## Sicherheit

Stand je Fund: `docs/security-review-2026-12.md`.

- **S13, Rest:** `tar`, `minimatch` und `semver` unter `electron-builder` (1 hoch, 7 mittel). Nur beim Paketbau aktiv. Für `tar`
  meldet npm seit 2026-12-29 einen Fix ohne Major-Sprung: einzeln anheben, danach `npm run dist` prüfen. Die anderen beiden
  brauchen eine neue Version von electron-builder. Kein `npm audit fix --force`: Das stuft electron-builder auf 24 zurück.
- **`safeStorage`:** Die synchronen Funktionen sind in Electron 45 veraltet, auf die `…Async`-Varianten umstellen.

## Features

- **Editor nach Stufe 2:** `autoPage` an der Seite einstellen („öffnet sich bei Mining“), Warnlampen auswählen, ganze
  Stapel verschieben. `effects` bleibt JSON (docs/adr/0026).
- Waffen-Preset anzeigen (Felder `preset_name`/`preset_index` gibt es schon in 4.10). Vorschlag vom 2026-11-26, nicht abgenommen.
- Schiffsdarstellung: Trefferrichtung als Näherung (Seite auf 0, kurz danach fällt `health` → Rumpfkante
  dieser Seite leuchtet kurz). Erst wenn die Reihenfolge der Schildseiten gemessen ist.
- Passphrase aus `GameTelemetryPassphrase` in `attributes.xml` (neben `actionmaps.xml`) übernehmen, per
  Knopf im Einstellungsfenster. Main/IPC, also mit Sicherheitsprüfung; vorher klären, ob das Spiel sie ändert.

## Offene Prüfungen im Spiel

- Schiffserkennung: im Log nicht belegt sind Tod, Zerstörung, Spielneustart und Wiedereinstieg nach erneutem Ausparken.
- Persistenz: im Schiff Toggles setzen, App beenden und neu starten; der Zustand muss sofort wieder da sein, das Theme, sobald die Telemetrie den Sitz meldet.
- Power: Reset-Werte nach F8, Kopplung der Kanäle (offen seit 2026-10-05).
- Deck-Sperre: Bänke/Stühle in Stationen.

## Rückmeldung des Nutzers

- Logos: Größe, Deckkraft und Position auf dem Edge (pro Theme über `art.logo*` einstellbar).
- Wirkung der Ship-Themes aus v2.11 auf dem Edge.
