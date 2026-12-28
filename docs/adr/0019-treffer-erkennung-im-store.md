# Treffer-Erkennung im Store

Ein **Treffer** ist ein Abfall des Schilds (gesamt oder einer Seite) um mindestens 0,01 (ein 1-%-Schritt) zwischen zwei
gemeldeten Werten, solange `power.shield_generators` weder vorher noch jetzt `false` ist, oder ein Abfall
von `health` um mindestens 0,01. Ein Anstieg, ein Schiffswechsel oder ein Wert nach „unbekannt“ ist nie ein
Treffer, sondern nur die neue Basis. Ein Treffer lässt die Fläche bzw. die Silhouette 600 ms aufblitzen;
unter Dauerbeschuss leuchtet eine Seite also durchgehend und erlischt 600 ms nach dem letzten Schritt.

Die Erkennung ist eine pure Schrittfunktion (`trackHits` in `src/shipStatus.js`). Der Store ruft sie bei
jedem Telemetrie-Event auf und beendet das Aufblitzen per Timer.

Grund: Schildwerte rauschen nicht, und bei eingeschalteten Generatoren sinkt ein Schild nur durch Schaden
(Abschalten im NAV-Modus ist über die Generator-Bedingung ausgenommen). Mitschnitt 2026-12-21: Treffer als
Sprünge (kleinster −0,031). Mitschnitt 2026-12-22 (Constellation, 4 Seiten, Dauerbeschuss): höchstens −0,003
je Frame, die erste Schwelle 0,025 löste nie aus (Spieltest: kein Aufleuchten); mit den auf 0,01 gerundeten
Werten aus `telemetry.js` kommt dort etwa alle 3–4 Frames ein 1-%-Schritt. Im Store läuft die Erkennung auch, wenn das Widget auf einer anderen Seite ist, und mehrere
Widgets teilen einen Zustand.

Alternativen: Zustand in der Komponente (verliert Treffer beim Seitenwechsel, doppelt bei zwei Widgets);
Erkennung im Main-Prozess (neuer IPC-Typ, Darstellung im Client vermischt); Warnlampe `annunciators.hit`
(blinkt auch ohne Abfall, sagt nicht welche Seite); Schwelle 0,025 (erste Fassung, verfehlt Dauerbeschuss); feinere Rundung 0,001 (ändert `FLOAT_LEAVES` und die Differ-Tests ohne Bedarf).
