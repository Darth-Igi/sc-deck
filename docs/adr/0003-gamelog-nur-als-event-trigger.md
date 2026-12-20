# Game.log dient nur als Event-Trigger

Grundlage: Handover "Externer Zugriff auf Star-Citizen-Statusdaten".
Kernaussagen dort: keine offizielle API, Game.log loggt **keine
Komponenten-States** (Lichter, Power, Schilde), Zeilenformate ändern sich
**zwischen Patches ohne Ankündigung**. Konsequenz: Game.log wird als
**Event-Trigger** genutzt, nie als State-Reader.
