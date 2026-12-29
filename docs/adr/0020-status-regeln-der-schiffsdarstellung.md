# Status-Regeln der Schiffsdarstellung

- **Schildseiten:** je Fläche ein Bogen auf einem Kreis um das Schiff; 1 Fläche = ganzer Kreis,
  2 = vorne, hinten; 4 = vorne, hinten, links, rechts. Der Bogen schrumpft mit dem Wert zur Mitte seiner Seite. Farbe: bis 40 %
  gelb, bis 20 % rot (Grenzen inklusiv, Nutzer 2026-12-22); eine solche Seite behält ihre ganze Spanne als
  dünne Linie in dieser Farbe.
  Die Reihenfolge bei 4 ist ungeprüft (die Constellation meldet 4 Seiten, Zuordnung noch nicht gemessen).
- **Nachladen:** kein eigener Zustand. Der Bogen wächst mit dem Wert, ein kurzer Übergang glättet die
  1-%-Schritte.
- **Schild aus:** Generatoren `false` → Kreis gestrichelt und gedimmt, Text „OFF“ statt des fallenden
  Prozentwerts, keine Alarmfarbe.
- **Rumpf:** Die Silhouette füllt sich vom Heck aus mit `health`. Drei Stufen mit den Schwellen der
  HULL-Gauge (unter 50 % beschädigt, unter 25 % kritisch) färben Füllung und Kontur; kritisch pulsiert die
  Kontur langsam. Nach einem Rumpftreffer bleibt der verlorene Anteil etwa 1 s hell stehen und läuft dann ab.
- **Panel-Linien:** unter 90 % Rumpf bekommen sie Lücken, der Anteil der Striche folgt dem Rumpfwert, mindestens 20 %
  (`hullDash`). Die Kontur bleibt durchgezogen, damit das Schiff erkennbar bleibt.
- **Kein Zustand „zerstört“.** Keine Färbung einzelner Teile: Die Telemetrie kennt nur einen Gesamtwert.

Grund: Die Warnlampe `annunciators.shld` meldet NOMINAL schon bei 26 %, taugt also nicht für „voll“. Der
Mitschnitt zeigt lineares Nachladen in ~4 s bei ~19 Hz, das wachsende Bogenstück zeigt es direkt; Pulsieren
bleibt damit ein eindeutiges Signal für „Rumpf kritisch“. Eine Zerstörung im Kampf wurde nie beobachtet;
beim einzigen Totalausfall (Crash) verschwand der Fahrzeugblock, das Widget zeigt dann ohnehin „unbekannt“.

Alternativen: Ring pulsiert beim Nachladen, Slot `shield.charging` (erste Fassung 2026-12-21; doppelt zum
wachsenden Bogen und pulsierte auch in der Pause nach einem Treffer, in der nichts nachlädt); „lädt nach“
aus einem beobachteten Anstieg ableiten (flackert zwischen Treffern); Rumpf nur einfärben ohne Füllstand;
stufenlose Mischfarbe für den Rumpf; „zerstört“ bei `health == 0` (ungeprüft).
