# Ohne Telemetrie ist das Deck gesperrt und warnt

Ändert docs/adr/0008, 0010, 0016, 0017 und 0021. Nutzerentscheidungen 2026-12-23.

- **Keine Ersatztasten:** Widgets mit `trigger` lösen nur ihre Spielaktion aus. Lief sie nicht, zeigt das Widget
  einen Fehler. Widgets ohne Spielaktion und die Funktion `hold` senden weiter Tasten.
- **Schiff nur aus dem Sitz:** Theme, Schiffsname und Toggle-Speicher folgen nie dem Game.log-Schiff. Das Game.log
  liefert Besitzer und Schlüssel, „frisch ausgeparkt“, Tod, Zerstörung, Neustart und den Cursor.
- **Sperre:** Die Telemetrie fehlt, wenn ihr Status nicht `live` oder der Sitz unbekannt ist (auch Hauptmenü und
  Ladebildschirm). Dann ist alles gesperrt wie zu Fuß; nur Widgets mit `onFoot` senden weiter.
- **Warnbalken:** Er ersetzt die Lampenreihe und nennt Grund und Abhilfe. Er erscheint nach 3 s, bei `off`,
  `schema-failed` und `unauthorized` sofort. Bis dahin bleibt das Theme, danach gilt der Default.

Grund: Der Fallback riet Schiff und Zustand. Seit SC 5.0 fehlt der Ausstieg im Game.log, und ohne bekannten Sitz
greift die Sperre zu Fuß nicht.

Alternativen: Fallback behalten (zwei Logiken, falsche Zustände); nur warnen, nicht sperren (Tasten lösen zu Fuß
anderes aus); Balken sofort (flackert bei jedem Reconnect); Game.log ganz entfernen (kein Besitzer, kein „frisch“).

Folge: Bricht ein Patch die Telemetrie, sendet das Deck bis zum Fix nur noch Widgets mit `onFoot`.
