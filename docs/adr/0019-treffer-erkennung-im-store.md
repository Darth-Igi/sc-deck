# Treffer-Erkennung im Store

Ein **Treffer** ist ein Abfall des Schilds (gesamt oder einer Seite) um mindestens 0,025 zwischen zwei
gemeldeten Werten, solange `power.shield_generators` weder vorher noch jetzt `false` ist, oder ein Abfall
von `health` um mindestens 0,01. Ein Anstieg, ein Schiffswechsel oder ein Wert nach „unbekannt“ ist nie ein
Treffer, sondern nur die neue Basis. Ein Treffer lässt die Fläche bzw. die Silhouette 600 ms aufblitzen.

Die Erkennung ist eine pure Schrittfunktion (`trackHits` in `src/shipStatus.js`). Der Store ruft sie bei
jedem Telemetrie-Event auf und beendet das Aufblitzen per Timer.

Grund: Mitschnitt SC 5.0 (2026-12-21): Schildwerte rauschen nicht, der kleinste echte Treffer war −0,031,
das Abschalten im NAV-Modus fällt um höchstens −0,021 je Frame. Die Regel, angewandt auf die gerundeten
Werte aus `telemetry.js`, fand alle 12 Schildtreffer und keinen Fehltreffer bei drei Wechseln in den
NAV-Modus. Im Store läuft die Erkennung auch, wenn das Widget auf einer anderen Seite ist, und mehrere
Widgets teilen einen Zustand.

Alternativen: Zustand in der Komponente (verliert Treffer beim Seitenwechsel, doppelt bei zwei Widgets);
Erkennung im Main-Prozess (neuer IPC-Typ, Darstellung im Client vermischt); Warnlampe `annunciators.hit`
(blinkt auch ohne Abfall); feinere Rundung 0,001 (ändert `FLOAT_LEAVES` und die Differ-Tests ohne Bedarf).
