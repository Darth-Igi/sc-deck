# SC Deck

Touch-Deck für Star Citizen: sendet Tasten ans Spiel und zeigt, in welchem Zustand das Schiff vermutlich oder nachweislich ist.

## Widgets

**Toggle**:
Widget mit zwei Zuständen (an/aus), das beim Antippen eine Taste sendet und umschaltet.
_Avoid_: Schalter, Switch

**Cycle**:
Widget mit mehreren Zuständen, die eine Taste der Reihe nach durchschaltet.

**Indikator**:
Toggle mit Telemetrie-Pfad, aber ohne Tasten; zeigt nur an.

**Annunciator**:
Warnlampe des Schiffs. Alle Lampen stehen als eigene Reihe zwischen Navigation und Panels.

**Gauge**:
Anzeige eines Telemetrie-Anteils als Balken mit Prozentwert, etwa Treibstoff.

**Phase**:
Abschnitt eines Quantumsprungs, den das Quantum-Widget zeigt, von SPOOLING über READY bis COOLDOWN.

**Segment-Toggle**:
Toggle, der beide Zustände nebeneinander zeigt, etwa SCM | NAV.

## Zustand

**Vermuteter Zustand**:
Zustand, den das Deck aus Taps, Eingaben und Game.log-Events ableitet, wenn die Telemetrie ihn nicht meldet, etwa bei den Türen.
_Avoid_: lokaler Zustand, geratener Zustand

**Live-Wert**:
Vom Spiel per Telemetrie gemeldeter Zustand; hat Vorrang vor dem vermuteten.

**Warnbalken**:
Balken im Platz der Warnlampen, der bei fehlender Telemetrie Grund und Abhilfe nennt.
_Avoid_: Fehlerleiste, Notice

**Korrektur**:
Halten eines Toggles oder Cycles, das den vermuteten Zustand ändert, ohne eine Taste zu senden.

**Aktion**:
Name einer Spielfunktion in Star Citizen, etwa `v_power_toggle`. Verbindet Widgets mit den Joystick-Belegungen.

**Auslöser**:
Aktion, die ein Widget im Spiel direkt startet statt über eine Taste (Feld `trigger`). Ein Toggle kann je einen für an und aus haben.

**`effects`**:
Zuordnung einer Aktion zu festen Zuständen mehrerer Toggles, etwa Flight Ready schaltet alle Power-Toggles an.

**Master-Toggle**:
Toggle, von dem andere per `requires` abhängen. Ist er aus, zeigen die abhängigen aus und sind gesperrt, behalten aber ihren eigenen Zustand.

**Treffer**:
Abfall von Schild oder Rumpf in der Telemetrie, den das Schild-Widget kurz aufblitzen lässt (docs/adr/0019). Abschalten der Schilde zählt nicht.

**Telemetrie-Pfad**:
Punktgetrennter Name eines Telemetrie-Werts, etwa `vehicle.state.power.weapons`.

## Schiff

**Instanz-ID**:
Nummer, die das Spiel einem ausgeparkten Schiff gibt. Eine neue Nummer bedeutet ein frisches Schiff.

**Schiffs-Schlüssel**:
Klassenname plus Besitzer (`<Klasse>:<Besitzer>`), unter dem sich das Deck die Zustände eines Schiffs merkt. Kennt nur die Telemetrie das Schiff (kein passender Game.log-Name), gilt `seat:<class_name>`.

**Sitz-Schiff**:
Das Schiff, in dem der Spieler laut Telemetrie sitzt; es bestimmt mit Telemetrie Theme und Toggle-Speicher (docs/adr/0021).
_Avoid_: Schiffs-ID

**Frisch**:
Ein Schiff, das seit dem letzten Einstieg neu ausgeparkt wurde; seine Toggles starten mit `initial`.

**Session**:
Ein Lauf des Spiels, erkennbar an der ersten Zeile der Game.log.

## Anpassen

**Editor**:
Eigenes Fenster, in dem der Spieler Widgets seines Decks ändert oder löscht, ohne JSON (docs/adr/0025).
_Avoid_: Editier-Modus

**Änderung**:
Einzelner Schritt des Editors an einem Widget, etwa „Beschriftung setzen“. Sie gilt ganz oder gar nicht.

**Spalte**:
Platz auf einer Seite, in dem ein Panel oder mehrere gestapelte Panels untereinander stehen (docs/adr/0026).

## Optik

**Ship-Theme**:
Aussehen des Decks passend zum aktuellen Schiff; listet nur Abweichungen vom Default-Look.
_Avoid_: Skin

**Slot**:
Benannte Stelle im Default-Look, die ein Ship-Theme überschreiben kann.

**Silhouette**:
Draufsicht des Schiffs im Schild-Widget, Bug oben: ein **lokaler Umriss** (SVG des Nutzers in `src/ships/assets/`, gitignoriert), die **Outline** eines Ship-Themes oder eine **Grundform** (Jäger, Frachter, Großschiff, Bodenfahrzeug), immer als Pfaddaten gezeichnet (docs/adr/0018).

**Schildbogen**:
Bogen je Schildseite um die Silhouette; seine Länge folgt dem Wert der Seite (docs/adr/0020).

**Präfix-Auflösung**:
Auswahl der Ship-Themes über die Wortanfänge des Klassennamens (`RSI`, `RSI_Constellation`); der längste Präfix gewinnt.
