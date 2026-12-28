# Das Deck ist zu Fuß gesperrt

Anlass (Praxistest v2.19): Zu Fuß öffnete ein Deck-Tap auf THR (`I`) das
Inventar – dieselben Tasten machen außerhalb des Sitzes etwas anderes.
**Nutzerentscheidung:** alles sperren, solange man nicht sitzt; Ausnahmen
per Config.

Nachtrag 2026-12-22 (docs/adr/0021): Die Sperre gilt schon ab `ACTOR_LEAVE_SEAT`, nicht erst, wenn
`locomotion` ~6 s später ON_FOOT meldet.

Nachtrag 2026-12-23 (docs/adr/0022): Die Sperre gilt auch, wenn der Sitz unbekannt ist (keine Telemetrie).
