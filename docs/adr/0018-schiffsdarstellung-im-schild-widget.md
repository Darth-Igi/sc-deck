# Schiffsdarstellung im Schild-Widget

Das Widget `shield` zeigt in der Mitte eine Draufsicht des Schiffs (Bug oben), außen den Schildring bzw.
die Schildseiten, dazu Schild- und Rumpfwert, ein Fahrwerk-Symbol und einen Lichtkegel. Die Config bleibt
gleich, es gibt kein neues Widget.

Die Silhouette ist eine von vier eigenen **Grundformen** (Jäger, Frachter, Großschiff, Bodenfahrzeug) oder
die **Outline** eines Ship-Themes. Beide sind Pfaddaten im Code (`{ viewBox, paths }`), gezeichnet als
React-`<path>` mit Theme-Farben. Die Auswahl in dieser Reihenfolge: Outline des Themes, `silhouette.shape`
des Themes, Tabelle nach Präfix der Schiffsklasse, Fahrzeugtyp (`GROUND`, `GRAVLEV`, `BOAT` →
Bodenfahrzeug), sonst Jäger. Nur Modell-Themes setzen eine Form, Hersteller-Themes nicht.

Ohne Telemetrie sieht das Widget aus wie vorher (gestrichelter Rahmen, „--“): Ohne Daten gibt es keinen
Zustand zu zeigen.

Grund: Die Telemetrie kennt keine Schiffsgröße und keine Zonen, nur Klasse, Typ, einen Rumpfwert und die
Schildflächen. Ideen stammen aus SpoonerSystems; deren Code und die aus dem Spiel gezogenen Modelle dürfen
nicht verwendet werden (Lizenz, Rechte von CIG).

Alternativen: 3D-Modell (keine verwendbaren Modelle, viel Rechenleistung); SVG-Dateien in
`src/themes/assets/` (gitignoriert, fremder Inhalt per `innerHTML`); Nutzer-SVG als CSS-Maske wie die Logos
(sicher, ohne Dateien aber leer, siehe `docs/backlog.md`); Grundform nur aus dem Theme (eine Theme-Datei
je Schiff nur für die Form); Silhouette auch ohne Telemetrie nach dem Game.log-Schiff (zeigt einen Status,
den niemand kennt).
