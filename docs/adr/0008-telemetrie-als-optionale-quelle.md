# Telemetrie ist eine optionale Quelle mit eigenem Kanal

Die gRPC-Telemetrie ist inoffiziell und kann sich mit jedem Patch ändern. Deshalb
wird das Schema aus der installierten `StarCitizen.exe` gelesen statt als `.proto`
mitgeliefert, und Game.log plus Eingaben bleiben der Fallback: Ein bekannter
Telemetrie-Wert gewinnt, ein unbekannter lässt den vermuteten Zustand stehen.

Telemetrie läuft über den eigenen IPC-Kanal `telemetry-event`. Ihre Events haben
keine `session` und würden im Kanal `game-event` den Cursor (docs/adr/0004) zurücksetzen.

Nachtrag 2026-12-23 (docs/adr/0022): Die Telemetrie ist nicht mehr optional. Fehlt sie, ist das Deck gesperrt und warnt.
