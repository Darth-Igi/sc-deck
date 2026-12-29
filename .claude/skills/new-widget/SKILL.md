---
name: new-widget
description: Checkliste für neue Widgets im SC Deck. Nutzen, wenn ein neuer Widget-Typ, eine neue Option an Button, Toggle, Cycle, Boost oder Panel oder ein anderes neues Config-Feld gebaut werden soll.
---

# Neues Widget oder Widget-Feld

Zuerst mit dem Nutzer klären: Wie sieht es aus, wo steht es, was passiert bei Tap und Halten, woher
kommt der Zustand (vermutet oder Telemetrie)? Begriffe aus `CONTEXT.md` verwenden.

Aus den Antworten eine kurze Spec schreiben und sie mit Modulnamen, Exporten und Signaturen dem
Subagenten `test-author` geben. Er schreibt die Tests zu Schritt 1 und 2, sie müssen rot sein. Erst
dann implementieren; seine Tests nur nach Rückfrage beim Nutzer ändern.

1. **Config:** Feld in `configValidation.js` prüfen, gute und schlechte Werte in
   `test/configValidation.test.js` testen. Das Feld ist optional, bestehende Configs bleiben gültig.
2. **Logik:** als reines Modul in `src/` mit eigener `test/<modul>.test.mjs`; `src/store/` bindet
   es nur an.
3. **Komponente:** in `src/component/`, verteilt in `Panel.jsx`. Farben und Formen nur über
   Theme-Slots (`docs/ship-themes.md`).
4. **Interaktion** nach `docs/interaction-model.md`: Buttons ohne `hold` feuern auf pointerdown.
   Hat das Widget Tap und Halten, `useTapOrHold` verwenden, der Tap feuert dann auf pointerup.
5. **Zustand:** Liegt er in `toggleStates`, gelten Per-Schiff-Speicher, Snapshot und Reset
   automatisch; `mergeRemembered` in `src/gameEvents.js` muss ungültige alte Werte verwerfen.
   Festlegen, was zu Fuß (`isLockedOnFoot`) und ohne Telemetrie passiert.
6. **Neue Taste:** nur mit Eintrag in `SCANCODES` und Test in `test/scancode.test.js`.
7. **UI-Test:** `test/fixtures/ui-config.json` erweitern oder eine eigene Fixture anlegen, dann eine
   Playwright-Suite anpassen oder als `test/<name>.render.test.py` neu anlegen.
8. **Doku:** „Pages, panels, widgets“ in `docs/config.md`, Verhalten in `docs/interaction-model.md`.

Die `config.json` des Nutzers bleibt unverändert; den passenden Ausschnitt als Vorschlag zeigen.

Fertig, wenn jeder Punkt erledigt oder als nicht zutreffend benannt ist und die Tests der
geänderten Module grün sind. Die volle Prüfung folgt vor dem Release (Skill `release`).
