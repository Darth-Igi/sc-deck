---
name: new-ship-theme
description: Ship-Theme anlegen oder anpassen. Nutzen, wenn ein Schiff oder Hersteller einen eigenen Look bekommen, ein bestehendes Theme geändert oder ein Hersteller-Logo ergänzt werden soll.
---

# Ship-Theme

Aufbau, Slots und vorhandene Themes: `docs/ship-themes.md`, zuerst lesen.

1. **Klassennamen belegen.** Den Präfix aus einer echten Game.log (Kanalname) oder der Telemetrie
   (`vehicle.state.class_name`) nehmen, nicht raten. Der Key muss zu beiden Schreibweisen passen,
   etwa `RSI_Aurora_Mk_II` und `RSI_Aurora_Mk2`.
2. **Referenzbilder ansehen:** `design-examples/` nach dem Schiff durchsuchen; die Dateinamen
   nutzen teils den Anzeigenamen (`Drake_Corsair_01.jpg`). Fehlen Bilder, den Nutzer darum bitten.
3. **Ebene mit dem Nutzer festlegen:** Hersteller-Theme, wenn das Schiff für die Marke
   repräsentativ ist, sonst Modell-Theme. Den geplanten Look kurz beschreiben und bestätigen lassen.
4. **Vorher-Bilder:** `npm run build`, dann `python test/screenshots.py <scratchpad>/vorher <Klasse>`.
5. **Theme schreiben:** `src/themes/manufacturers/<CODE>.js` oder `src/themes/ships/<Klasse>.js`,
   nur Abweichungen vom Default, und in `src/themes/registry.js` eintragen. Der längste Präfix gewinnt.
6. **Bestehende Slots nutzen.** Ist ein neuer nötig, bekommt er in `default.js` den bisherigen Wert
   als Default; Farbslots kommen in `COLOR_SLOTS` bzw. `NULLABLE_SLOTS` in `test/themes.test.mjs`.
7. **Logo (optional):** `src/themes/assets/<Präfix>.svg` legt der Nutzer ab. Der Ordner bleibt
   gitignoriert, die Logos sind Marken von CIG.
8. **Nachher-Bilder** in einen zweiten Ordner aufnehmen und ansehen. Die Bilder des Default-Looks
   müssen byte-identisch zu vorher sein.

Fertig, wenn `node --test test/themes.test.mjs` grün ist (volle Prüfung erst vor dem Release), der Default-Look pixelgleich ist, die Tabelle
in `docs/ship-themes.md` das Theme nennt und der Nutzer die Bilder gesehen hat.
