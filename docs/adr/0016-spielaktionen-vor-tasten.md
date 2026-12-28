# Spielaktionen vor Tasten, Tasten nur bei sicherem Nichtausführen

Widgets mit `trigger` lösen ihre Funktion ab SC 5.0 über `TriggerGameAction` aus. Gibt es eigene Aktionen
für an und aus, nennt der Toggle beide: Er schaltet dann in den gewünschten Zustand statt blind um, eine
falsche Vermutung korrigiert sich mit dem nächsten Tipp.

`keys` bleibt Pflicht und wird gesendet, wenn die Aktion sicher nicht lief (keine Verbindung, keine
Freigabe, Aktion unbekannt). Bei unklarem Ausgang (Zeitüberschreitung) oder Ablehnung durch das Spiel
(Aktion gerade nicht verfügbar, zu schnell getippt) meldet das Widget einen Fehler: Eine Taste hinterher
könnte doppelt schalten, eine andere Funktion treffen oder das Limit des Spiels umgehen.

Alternativen: immer Tasten (blindes Umschalten, hängt an der Belegung); Aktionen aus dem bestehenden Feld
`action` ableiten (dort stehen Umschalt-Aktionen, und das Feld dient dem Joystick-Abgleich, docs/adr/0006).

Nachtrag 2026-12-23 (docs/adr/0022): Die Tasten springen nicht mehr ein. Läuft die Aktion nicht, zeigt das Widget
immer einen Fehler. `keys` bleibt im Schema Pflicht, damit alte Configs gültig bleiben und `hold` sie nutzen kann.
