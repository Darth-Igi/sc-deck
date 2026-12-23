# Widgets ohne Tastenfallback

Ergänzt docs/adr/0016: Widgets mit `actionOnly: true` und der Typ `quantum` haben keine `keys`. Sie
lösen nur ihre Spielaktion aus und melden ohne Telemetrie einen Fehler.

Grund: Für viele Aktionen aus SC 5.0 (VTOL, Gimbal, Betriebsmodi, Quantumsprung) ist die Taste nicht
belegt oder unbekannt. Eine geratene Taste würde im Fehlerfall eine andere Funktion treffen.

Der Quantumsprung startet nur durch Antippen und nur, wenn er in der aktuellen Phase etwas bewirkt. Das
Deck springt nie von selbst: Die Entwicklerbedingungen von CIG verbieten, dass ein Telemetrie-Wert eine
Spielaktion auslöst. Der automatische Seitenwechsel (`autoPage`) ändert nur die Anzeige.

Alternativen: `keys` überall als Pflicht (geratene Tasten); Widgets ohne Telemetrie ausblenden (Layout
springt).

Nachtrag 2026-12-23 (docs/adr/0022): Einen Tastenfallback gibt es auch für Widgets mit `keys` nicht mehr.
