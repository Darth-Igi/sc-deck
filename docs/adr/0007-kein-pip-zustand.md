# Das Deck zeigt keine Power-Verteilung

**Entscheidung (2026-10-06):** kein Pip-/Balken-Zustand. Grund: Der
Power-Zustand ist nicht auslesbar, und die Pip-Zahl hängt vom verbauten
Power Plant ab. Geprüft: Game.log enthält **keine** Schiffskomponenten
(`AttachmentReceived`/`EquipItem` nur für Spieler-Ausrüstung, 0 Treffer
für `POWR_`/`hardpoint`); erkul/scunpacked/star-citizen.wiki kennen nur
Standard-Loadouts. Daher nur zustandslose Aktionen.

Nachtrag: Seit v2.18 meldet die Telemetrie an/aus je System, aber weiterhin keine
Verteilung (docs/telemetry.md). Die Entscheidung gilt, bis ein Patch solche Felder liefert.
