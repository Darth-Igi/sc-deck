# Ship-Themes

**Ziel:** Jedes Schiff kann ein eigenes Styling haben (Farben, Formen,
Schrift, Grafik); ohne Schiff gilt der bisherige Default-Look. Themes
liegen im Code (docs/adr/0011).

## Auflösung: längster Präfix gewinnt
`currentVehicleClass` (aus dem Parser, docs/gamelog.md) wird an den
Unterstrichen geschnitten; jeder Präfix mit registriertem Theme wird über
den Default gemergt, kürzester zuerst:
```
RSI_Apollo_Medivac → default ← RSI ← RSI_Apollo (← RSI_Apollo_Medivac, falls vorhanden)
MISC_Starfarer     → default ← MISC
DRAK_Cutlass_Black → default ← DRAK
ARGO_MOLE          → default (kein Theme für ARGO)
```
Hersteller-Themes sind damit einfach der kürzeste Präfix – keine
Sonderlogik. Ein Theme listet **nur Abweichungen** (Deep-Merge).
Matching case-insensitive, nur an `_`-Grenzen.

## Aufbau
- `default.js`: alle Slots mit den Werten des v2.9-Looks. Gruppen:
  `colors` (Palette/Rollen), `font` (family/style/stretch), `radius`
  (MUI global), `panel`, `button`, `nav`, `toggle`, `art`
  (Hintergrund-CSS, Logo-Wasserzeichen), `transitionMs`.
- **Farbrollen:** Slots enthalten eine Rolle (`"line"`, `"danger"`,
  `"teal"` …) oder eine CSS-Farbe; `themeColor()` löst auf. Ein Theme,
  das nur `colors.line` ändert, färbt damit alle Slots um, die `"line"`
  nutzen. Themes dürfen eigene Rollen ergänzen (MISC: `teal`, RSI:
  `orange`/`lavender`/`navFill`).
- **Auch `accent` in config.json** akzeptiert Rollen: `"accent": "danger"`
  folgt dem Schiffs-Theme, `"accent": "#ff4d4d"` bleibt fix. Die
  Nutzer-Config nutzt jetzt `"danger"` (SELF DESTRUCT). Validierung prüft
  nur den Typ (Rollen sind Renderer-Wissen).
- **Formen:** `corner: "round" | "chamfer"` für Buttons und Nav-Buttons
  (`shape.js`). Chamfer = `clip-path`-Achteck in zwei Ebenen (Element in
  Rahmenfarbe, `::before` mit Füllung), weil CSS-Rahmen `clip-path` nicht
  folgen. Konsequenzen: **Füllfarbe muss deckend sein**, Glow
  (box-shadow) wird weggeschnitten. `fillSx()` setzt Zustandsfüllungen
  (gedrückt, Long-Press-Aufladen) für beide Formen korrekt.
- **Panel-Titel:** `titleStyle: "notch"` (Default, im Rahmen) oder
  `"header"` (im Panel, `titleAlign`, Trennlinie `divider` mit optionalen
  hellen Endstücken `dividerCaps`, optionaler `titleMarker`-Balken).
- **Toggle:** Schiene (Radius, Rahmen, Füllung wenn an), Knopf aus/an
  (Größe, Radius, Farbe, Rahmen), `glow` abschaltbar.
- **Schrift:** Bahnschrift (Windows-Systemschrift, variable Breite) – MISC
  nutzt `"Bahnschrift SemiBold Condensed"` + `font-stretch: condensed`.
  Keine Schriftdateien nötig; eigene Fonts wären lokal zu bündeln.
- **Technik:** `ShipThemeProvider` baut bei Schiffswechsel das MUI-Theme
  neu und hängt das aufgelöste Ship-Theme als `theme.ship` an. Komponenten
  lesen es per `useShipTheme()`, `styled()`-Komponenten (ToggleSwitch)
  über `({ theme }) => theme.ship`. Farbwechsel blenden über
  `transitionMs` (300 ms) über.

## Weitere Slots (v2.11, alle mit Default = bisheriger Wert, pixelgleich)
- `font.scale` (skaliert alle rem-Größen per `html { font-size }`),
  `font.letterSpacing` (Body + Toggle-Labels), `font.synthesis`
  (`"none"` = kein Fake-Bold bei Ein-Gewicht-Schriften), `font.textShadow`
  (Phosphor-Glow).
- `button.letterSpacing`, `nav.titleSpacing`, `nav.counterColor`
  (Seitenzähler), `nav.titleFill` (CSS-Hintergrund über
  `titleBackground`, z. B. Schraffur), `nav.titleMarker` (Balken links,
  per inset-Shadow → kein Layout-Shift).
- `art.overlay`: CSS-Hintergrund **über** allem (Scanlines),
  `pointer-events: none`.

## Slots für Anzeigen (v2.24)
- `gauge`: Balken von Gauge und Quantum, Farben auch für die Schildseiten. `style` = `"solid"`,
  `"segments"` (Blöcke) oder `"slant"` (schräge Blöcke), als CSS-Maske über Balken und Schiene (`barMask`).
- `quantum`: Farbe je Phasengruppe (`idle`, `busy`, `ready`, `travel`); `segment`: Segment-Toggle.
- `shield`: `off` (gestrichelter Kreis bei Generatoren aus), `hit` (Seite blitzt), `track` (dünner Kreis
  hinter den Bögen, gedimmt gezeichnet). Die Stufenfarben der Bögen kommen aus `gauge`.
- `silhouette`: `fill`, `stroke`, `detail` (Panel-Linien, gedimmt), `damaged`, `critical`, `hit`, `lost`
  (verlorener Rumpfanteil), `light` (Lichtkegel), `gear`; dazu `shape` und `outline`, nur in
  Modell-Themes.

## Silhouetten (v2.24, docs/adr/0018)
- Reihenfolge: lokaler Umriss → `silhouette.outline` des Themes → `silhouette.shape` → `SHAPE_BY_CLASS`
  (Präfix → Grundform) → Fahrzeugtyp (GROUND, GRAVLEV, BOAT → `ground`) → `fighter`
  (`silhouetteOf` in `src/themes/silhouettes.js`).
- Outline-Format: `{ viewBox: "x y w h", hull: [d, …], details: [d, …] }`, Bug oben. `hull` (1–8 Pfade)
  ist Kontur, Füllung und Clip-Pfad des Füllstands, `details` (bis 2000) sind Panel-Linien. Nur
  Pfadbefehle und Zahlen, zusammen höchstens 200 000 Zeichen (`isOutline`).
- Eigene Outlines: `ships/ORIG_M80.js`, `ships/RSI_Constellation.js` (grobe eigene Polygone, nicht aus dem
  Spiel). Grundformen: `BASE_SHAPES`.
- **Lokale Umrisse** wie die Logos: `src/ships/assets/<KLASSE>.svg`, gitignoriert, längster Präfix gewinnt
  (`AEGS_Gladius.svg` gilt auch für `AEGS_Gladius_Valiant`). Die Datei braucht ein `viewBox` am `<svg>`,
  mindestens ein `<path class="hull" d="…">` und optional `<path class="detail" d="…">`, ohne `transform`.
  `src/ships/index.js` zerlegt sie in Pfaddaten (`parseShipSvg`); das Markup selbst kommt nie ins DOM.
  Ungültige Dateien fallen mit einer Konsolenwarnung weg. Neue Dateien erscheinen nach `npm run build`
  bzw. im Dev-Modus nach dem Neuladen.
- Selbst zeichnen, z. B. in Inkscape: Draufsicht, Bug oben, Umriss als ein Pfad mit `class="hull"`,
  Linien als Pfade mit `class="detail"`, danach „Transformationen anwenden“ und als einfaches SVG speichern.
- Umrisse aus Spielmodellen gehören nicht ins Repo und werden nicht weitergegeben (EULA, Rechte von CIG).
- **Konverter** aus einem 3D-Modell (GLB), eigener Code, liest jede GLB-Datei:
  `npm run ship:svg -- <modell.glb> [KLASSE]` schreibt `src/ships/assets/<KLASSE>.svg`. Verfahren:
  Projektion von oben in einen Tiefenpuffer, Silhouette als Umriss, sichtbare Kanten (Knick über `--crease`
  Grad, Ränder) als Panel-Linien, dann zu langen Linien verbunden, kurze und doppelte entfernt
  (`scripts/shipSvg.mjs`). Bei zu viel Pfaddaten wird der Umriss gröber und die kürzesten Linien fallen weg.
  - Unruhig: `--min-line` erhöhen (Default 18) oder `--lines` senken (Default 900, 0 = nur Umriss).
  - Falsch gedreht: `--nose -z|+z|-x|+x` (Richtung des Bugs in der Datei, Default `-z`).
  - Störende Teile: `--list` zeigt die Knotennamen, `--hide <regex>` blendet sie samt Kindern aus
    (Default: ausgefahrenes Fahrwerk ohne Klappen; ein eigenes `--hide` ersetzt ihn).
  - Winziges Schiff oder Splitter daneben: Im Modell liegt ein Teil versetzt. Bekannt: `gama_hyun` mit
    `RADR_WLOP|COOL_JUST`, `misc_starlite` mit `geo_ship_name` zusätzlich ausblenden.
  - Dateiname: Groß- und Kleinschreibung ist egal. Gibt es nur eine Variante, den Familiennamen nehmen
    (`CRUS_Spirit.svg` gilt für A1 und C1).
  - Woher das Modell stammt, entscheidet und verantwortet der Nutzer (docs/adr/0018); der Agent entpackt
    keine Spieldateien.
- Hersteller: AEGS/ANVL/DRAK/KRIG Blöcke in eigener Breite, RSI und M80 schräg, CRUS/MISC/ORIG und die
  Constellation durchgehend. Geprüft nur per Screenshot, ohne Cockpit-Referenz für diese Balken.

## Logos (NEU v2.13)
- Dateien: `src/themes/assets/<Präfix>.svg`, Präfix in Parser-Schreibweise
  wie die Theme-Keys (`AEGS`, `CNOU`, `XNAA`, … – nicht `AOPOA`/
  `Consolidated_Outland`). Längster Präfix gewinnt (`logoFor`), also ist
  ein Modell-Logo `ORIG_M80.svg` möglich. Funktioniert **unabhängig von
  den Themes**: ARGO/BANU/… haben ein Logo, aber (noch) kein Theme → Logo
  über dem Default-Look.
- Ordner ist **gitignored** (Nutzerentscheidung). Deshalb kein `import`,
  sondern `import.meta.glob` in `logos.js` – fehlende Dateien = kein Logo,
  Build bricht nicht (verifiziert durch Build ohne Ordner).
- Darstellung: **Silhouette per CSS-Maske** in `art.logoColor` (Rolle,
  Default `"line"`), weil die meisten Quell-Logos schwarz/mehrfarbig sind
  und auf dunklem Grund unsichtbar wären. `logoColor: null` → Originalfarben
  als `<img>`. Weitere Slots: `art.logo` (`null` = automatisch, `false` =
  aus, String = feste URL; `withLogo`), `art.logoHeight` (max. 200 px,
  schrumpft auf ≤ 80 % Panelhöhe / 90 % Breite), `art.logoOpacity` (0.12).
  Position: **zentriert in jedem Panel** (`Panel.jsx`, seit v2.13.1; vorher
  einmal unten rechts in `App.jsx`), hinter den Widgets (Grid + Header-Titel
  sind `position: relative` und malen dadurch darüber). UI-Test prüft ein
  Logo pro Panel und Mittelpunkt = Panel-Mittelpunkt.
- **Falle:** `mask-image` wird im CORS-Modus geladen – `file://`-URLs (so
  lädt die gepackte App!) scheitern daran still. Deshalb werden die SVGs als
  `?raw` geladen und als **Data-URL** (`svgDataUrl`) eingebettet (~100 KB
  im Bundle).
- **Gebündelte Schriften** (OFL, per `@fontsource/*` in `main.jsx`
  importiert, offline): `VT323` (DRAK), `Share Tech Mono` (ANVL). Theme-
  Dateien selbst importieren nichts (Node-Tests laden sie).

## Vorhandene Themes (Referenz: `design-examples/`)
Grundsatz (Nutzerentscheidung v2.11): Themes gelten pro **Hersteller**,
sobald ein Schiff als repräsentativ bestätigt ist; abweichende Cockpits
bekommen ein Modell-Theme obendrauf.

| Key | Datei | Look |
|---|---|---|
| `AEGS` | manufacturers/AEGS.js | Gladius = Sabre: Navy-Glas, Türkis-Linien, grau-türkise Rechteck-Buttons, Gelb = gewählt, schraffierter Titelbalken mit hellem linken Rand, Pillen-Toggles (grün an, blassblauer Punkt aus) |
| `ANVL` | manufacturers/ANVL.js | Hornet Mk II: mintgrüner CRT, Scanlines + Glow, Share Tech Mono, eckige Buttons, Rechteck-Toggles mit quadratischem Knopf |
| `CRUS` | manufacturers/CRUS.js | A1 Spirit: Blau, Navy-Buttons mit blauem Rand/Text, Gelb = gewählt, grauer Titelbalken. **Bewusst nicht kursiv** (Kursiv in den Screenshots ist Perspektive – Nutzer) |
| `DRAK` | manufacturers/DRAK.js | Corsair: Bernstein-CRT, VT323 (scale 1.4), Orange/Gelb auf Oliv-Braun, Titelbalken gelb mit dunkler Schrift, eckige Toggles, Scanlines |
| `KRIG` | manufacturers/KRIG.js | L-21 Wolf (L-22 laut Nutzer gleich; deren Screenshots sind Kopien): Schwarz/Türkis/Beige, runde Buttons mit hellem Rand, kleine Pillen-Toggles |
| `MISC` | manufacturers/MISC.js | warmes Oliv + Punktraster, Gold (Titel/Linien mit hellen Endstücken, zentriert), Türkis (Buttons/Nav, Toggle-an-Schiene), weißer Knopf an / goldener Punkt aus, condensed, rund, kein Glow. Nutzer hat bestätigt: Starfarer sieht wie Starlancer aus → Hersteller-Theme |
| `ORIG` | manufacturers/ORIG.js | 400i: Formen des Default-Looks (der ursprünglich nach der 400i entstand), auf Nutzerwunsch blauer; blauer Titelbalken |
| `ORIG_M80` | ships/ORIG_M80.js | auf ORIG: blassblau/weiß über rotem Cockpit-Schimmer, abgerundete Rechtecke, violetter Titelmarker, Gelb = gewählt, Pillen-Toggles weiß an |
| `RSI` | manufacturers/RSI.js | Apollo = Aurora Mk II → Formen in v2.11 von `RSI_Apollo` hochgezogen (Datei gelöscht, pixelgleich): achteckige Buttons, abgeschrägte Nav, Titel mit orangem Marker, eckige Toggles (weiß an, rot aus) |
| `RSI_Constellation` | ships/RSI_Constellation.js | Andromeda: setzt RSI-Formen zurück auf rund, Lavendel-Rahmen, `notch`-Titel wie das SCREENS/CARGO-BAY-Seitenpanel, blauer Titelbalken, Toggles orange an |

Klassennamen aller Theme-Hersteller (AEGS, ANVL, CRUS, DRAK, KRIG, MISC,
ORIG, RSI) sind seit v2.12 **im echten Log belegt** und per Fixture-Test
gepinnt (`themes.test.mjs`: echte Session → erwartete Theme-Kette). Neue
Hersteller (ARGO, CNOU, …) weiterhin beim ersten Einsteigen über StatusBar
(`SHIP: …`) bzw. `[gamelog]`-Konsolen-Log prüfen.

## Neues Theme anlegen
1. Datei unter `manufacturers/<CODE>.js` bzw. `ships/<Klasse>.js`, nur
   Abweichungen vom Default (Vorlage: bestehende Themes).
2. In `registry.js` eintragen – Key = Präfix in Parser-Schreibweise
   (Hersteller-Code + Anzeigename mit `_`, z. B. `DRAK_Cutlass`).
3. `npm run dev` → **Dev-Theme-Wähler** in der StatusBar (gestrichelt,
   nur im Dev-Build) antippen, um ohne Spiel durch alle Themes zu
   schalten. Oder `npm run build && python test/screenshots.py <dir>
   DRAK_Cutlass_Black` für PNGs.
4. `npm test` – `themes.test.mjs` prüft alle registrierten Themes auf
   unbekannte Farbrollen (Tippfehler).
