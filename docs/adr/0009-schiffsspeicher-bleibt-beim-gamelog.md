# Schiffswechsel und Per-Schiff-Speicher bleiben beim Game.log

**Abgelöst durch docs/adr/0021** (2026-12-22): Mit Telemetrie bestimmt der Sitz das Schiff.

**Bewusst nicht gebaut:** Schiffswechsel/Per-Schiff-Speicher aus der
Telemetrie. Der Speicher hängt am Game.log-Schlüssel `<Klasse>:<Besitzer>`
und an dessen Session/Cursor; die Telemetrie kennt keinen Besitzer, und
für alle gebundenen Toggles liefert sie im Sitz ohnehin den echten
Zustand. Ein verpasster Ausstieg im Game.log wirkt sich damit nur noch
stehend aus (Theme/Name des alten Schiffs).
