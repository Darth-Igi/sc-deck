# Status-Regeln der Schiffsdarstellung

- **Schild aus:** Generatoren `false` → Ring gedimmt, Text „OFF“ statt des fallenden Prozentwerts.
- **Lädt nach:** Generatoren an (oder unbekannt) und Schild unter 100 % → der Ring pulsiert in der Farbe
  seiner Stufe. Ein Theme kann über `shield.charging` eine eigene Farbe setzen.
- **Rumpf:** drei Stufen mit den Schwellen der HULL-Gauge (unter 50 % beschädigt, unter 25 % kritisch),
  die die Füllung der Silhouette färben.
- **Kein Zustand „zerstört“.**
- **Schildseiten:** 1 Fläche = Ring um das Schiff; 2 = vorne, hinten; 4 = vorne, hinten, links, rechts.
  Die Reihenfolge bei 2 und 4 ist ungeprüft (beide Schiffe im Mitschnitt hatten nur eine Fläche).

Grund: Die Warnlampe `annunciators.shld` meldet NOMINAL schon bei 26 %, taugt also nicht für „voll“. Eine
Zerstörung im Kampf wurde nie beobachtet; beim einzigen Totalausfall (Crash) verschwand der Fahrzeugblock,
das Widget zeigt dann ohnehin „unbekannt“.

Alternativen: „lädt nach“ aus einem beobachteten Anstieg ableiten (flackert zwischen Treffern); eigene feste
Nachlade-Farbe; stufenlose Mischfarbe für den Rumpf; „zerstört“ bei `health == 0` (ungeprüft).
