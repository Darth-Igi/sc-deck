# Schiffsdarstellung im Schild-Widget

Das Widget `shield` zeigt in der Mitte eine Draufsicht des Schiffs (Bug oben), außen die Schildbögen, dazu
Schild- und Rumpfwert, ein Fahrwerk-Symbol und einen Lichtkegel. Die Config bleibt gleich, es gibt kein
neues Widget.

Die Silhouette kommt aus drei Quellen, wie bei den Logos zweistufig: veröffentlicht sind nur eigene Formen,
lokal kann der Nutzer eigene Umrisse ablegen.

- **Lokaler Umriss:** `src/ships/assets/<KLASSE>.svg` (gitignoriert), Auflösung per längstem Präfix wie
  `logoFor`. Vite bündelt die Datei als Text, der Renderer zerlegt sie in Pfaddaten (`viewBox`, `class="hull"`, `class="detail"`)
  und geprüft; was die Prüfung nicht besteht, fällt weg. Woher die Datei stammt (selbst gezeichnet,
  Konverter `npm run ship:svg`), entscheidet und verantwortet der Nutzer.
- **Outline eines Ship-Themes:** eigene Pfaddaten im Code.
- **Grundform:** eine von vier eigenen (Jäger, Frachter, Großschiff, Bodenfahrzeug).

Reihenfolge: lokaler Umriss, Outline des Themes, `silhouette.shape` des Themes, Tabelle nach Präfix der
Schiffsklasse, Fahrzeugtyp (`GROUND`, `GRAVLEV`, `BOAT` → Bodenfahrzeug), sonst Jäger. Nur Modell-Themes
setzen eine Form, Hersteller-Themes nicht. Gezeichnet wird immer als React-`<path>` mit Theme-Farben,
nie als fremdes Markup; nur so wirken Theme-Farben und der Füllstand per `clipPath`.

Ohne Telemetrie sieht das Widget aus wie vorher (gestrichelter Rahmen, „--“): Ohne Daten gibt es keinen
Zustand zu zeigen.

Grund: Die Telemetrie kennt keine Schiffsgröße und keine Zonen, nur Klasse, Typ, einen Rumpfwert und die
Schildflächen. Ideen stammen aus SpoonerSystems; deren Code und aus dem Spiel gezogene Modelle gehören nicht
ins Repo (Lizenz, Rechte von CIG, EULA). Der Konverter ist eigener Code und liest beliebige GLB-Dateien;
Spieldateien entpackt der Agent nicht.

Alternativen: 3D-Modell (keine verwendbaren Modelle, viel Rechenleistung); lokale SVG per `innerHTML`
(fremdes Markup im DOM); Nutzer-SVG als CSS-Maske wie die Logos (sicher, aber keine Theme-Farben je Pfad und
kein Füllstand); nur eigene Formen ohne lokale Dateien (erste Fassung 2026-12-21); Grundform nur aus dem
Theme (eine Theme-Datei je Schiff nur für die Form); Silhouette auch ohne Telemetrie nach dem Game.log-Schiff
(zeigt einen Status, den niemand kennt).
