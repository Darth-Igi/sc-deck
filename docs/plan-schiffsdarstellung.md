# Plan: Schiffsdarstellung im Schild-Widget

Arbeitsdokument bis zur Umsetzung, danach löschen: Verhalten geht nach `docs/telemetry.md`, Slots, Formen
und das SVG-Format nach `docs/ship-themes.md`. Entscheidungen: docs/adr/0018 bis 0020 (Stand 2026-12-22).
Messwerte: Mitschnitt `recordings/2026-12-21-21-37-43` (SC 5.0.205.33738, Kruger L-21 Wolf, Crusader
Spirit), Zusammenfassung in ADR 0019/0020. Referenz (nicht einspielen): `docs/input/` (gitignoriert),
Patch einer Fremd-Session auf Basis v2.23, Ideen für `arcPath` und den Konverter. Ziel-Version: 2.24.0.

## 1. Pure Module (Spec für den test-author)

### `src/shipStatus.js` (Test `test/shipStatus.test.mjs`); `src/gauges.js` bleibt unverändert

```js
export const HULL_WARN = 0.5, HULL_CRITICAL = 0.25;
export const SHIELD_HIT_DROP = 0.025, HULL_HIT_DROP = 0.01, FLASH_MS = 600, HULL_LOSS_MS = 1000;
export function hullOf(values)              // { ratio, level: "ok"|"damaged"|"critical" } | null
export function shieldTierOf(ratio)         // "ok"|"low"|"critical" | null
export function shieldStateOf(values)       // "unknown"|"off"|"on"
export function gearOf(values)              // "down"|"moving"|"up" | null
export function lightsOf(values)            // true|false|null
export function initialHitTrack()
export function trackHits(prev, values, now) // nächster Track; gleiche Referenz, wenn nichts Relevantes
export function flashesOf(track, now, ms = FLASH_MS) // { shield, faces: [bool×4], hull, hullLossFrom }
export function arcPath(side, ratio, box, count) // SVG-Pfad "M… A…" | ""
```

- `hullOf`: `vehicle.state.health`; keine endliche Zahl → null; Ratio auf 0..1 begrenzt; < 0,25 critical,
  < 0,5 damaged, sonst ok (Grenzwert gehört zur besseren Stufe, wie `gaugeOf`).
- `shieldTierOf`: bisherige Farblogik des Widgets: `<= 0` critical, `< 0.25` low, sonst ok; keine Zahl → null.
- `shieldStateOf`: `shields.level` keine Zahl → unknown; `power.shield_generators === false` → off (auch bei
  level > 0); sonst on (Generatoren undefined zählen als an; leeres Schild kommt als 0).
- `gearOf`: `vehicle.state.flight.state.gear` `VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED` → down,
  `_DEPLOYING`/`_RETRACTING` → moving, `_RETRACTED` → up, alles andere (auch `UNSPECIFIED`) → null.
- `lightsOf`: `vehicle.state.lights_enabled` als bool, sonst null.
- Track: `{ vehicleClass, generators, shield, faces:[4], hull, shieldHitAt, faceHitAt:[4], hullHitAt,
  hullLossFrom }`.
  - Anderer `vehicle.state.class_name` → alle Basiswerte neu, kein Treffer, `hullLossFrom` null; alte
    `*HitAt` laufen aus.
  - Wert keine Zahl → Basis null; nächster bekannter Wert ist neue Basis ohne Treffer.
  - Schildtreffer: `round3(prev − neu) >= 0.025` (`round3 = Math.round(x*1000)/1000`) und Generatoren weder
    vorher noch jetzt `=== false` → `shieldHitAt = now`. Je Seite 0..3 gleich → `faceHitAt[i]`.
  - Rumpftreffer: `round3(prev − neu) >= 0.01`, ohne Generator-Bedingung → `hullHitAt = now`;
    `hullLossFrom` = alter Wert, außer ein Verlust läuft noch (`now − hullHitAt < HULL_LOSS_MS` vor dem
    Treffer), dann bleibt der höhere Ausgangswert stehen.
  - Fälle: 0,70→0,67 Treffer; 0,70→0,68 nicht; 0,53→0,50 Treffer; 1→0,975 Treffer (inklusiv); 0→0 nicht;
    Generatoren false mit Abfall nicht; Generatoren false→true mit Abfall nicht; 4 Seiten, nur Seite 2 fällt →
    nur `faceHitAt[2]`; health 1→0,099 Treffer; health 0,3→1 nicht; null→0,5 nicht; nichts geändert → `===`;
    health 0,8→0,7 (t=0) →0,6 (t=500) → `hullLossFrom` 0,8; →0,5 bei t=2000 → `hullLossFrom` 0,6.
- `flashesOf`: an, wenn `hitAt !== null && now − hitAt < ms`; Schild blitzt bei Schild- oder Seitentreffer.
  `hullLossFrom`: Wert aus dem Track, solange `now − hullHitAt < HULL_LOSS_MS`, sonst null.
- `arcPath(side, ratio, { cx, cy, rx, ry })`: side `all|front|back|left|right`; Mitte der Seite in Grad im
  Uhrzeigersinn ab Bug (front 0, right 90, back 180, left 270, all 0); Spannweite all 360°, front/back bei 2
  Seiten 180°, bei 4 Seiten 90° (Anzahl als 4. Parameter `count`), je Seite 6° Lücke außer bei all; halbe
  Länge × ratio (0..1 begrenzt); ratio ≤ 0 oder keine Zahl → ""; voller Kreis aus mehreren Bogenstücken.
  Fälle: Endpunkte bei front/ratio 1/count 4 symmetrisch zu 0°; ratio 0,5 halbiert den Winkel; all/1
  schließt den Kreis; Zahlen mit einer Nachkommastelle.

### `src/themes/silhouettes.js` (Test `test/silhouettes.test.mjs`)

```js
export const SHAPES = ["fighter", "freighter", "capital", "ground"];
export const BASE_SHAPES    // { fighter: { viewBox: "0 0 100 100", hull: ["M…Z"], details: [] }, … } Bug oben
export const SHAPE_BY_CLASS // Präfix → Grundform, nur Ausnahmen vom Jäger
export function isOutline(o)
export function parseShipSvg(text)          // { viewBox, hull, details } | null
export function silhouetteOf(vehicleClass, vehicleType, slot, local = {}) // { shape: …|"custom"|"local", viewBox, hull, details }
```

- Outline-Format: `{ viewBox, hull: string[], details: string[] }`. `hull` ist die Silhouette (Füllung,
  Kontur, `clipPath`), `details` sind Panel-Linien ohne Füllung.
- Rangfolge: `local` (Objekt Präfix → Outline, längster Präfix wie `logoFor`, gültig) → local; `slot.outline`
  (gültig) → custom; `slot.shape` aus SHAPES; `SHAPE_BY_CLASS` längster Präfix an Unterstrich-Grenzen,
  Groß/klein egal (wie `themeChain` in `resolve.js`); Typ `VEHICLE_TYPE_GROUND`, `_GRAVLEV`, `_BOAT` →
  ground; sonst fighter.
- `isOutline`: Plain Object; `viewBox` vier endliche Zahlen, Breite und Höhe > 0; `hull` 1–8 Strings,
  `details` 0–2000 Strings, alle nur aus `[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]`; zusammen ≤ 200 000 Zeichen.
- `parseShipSvg`: ohne DOM (Regex), liest `viewBox` des `<svg>` und das `d` aller `<path>` mit
  `class="hull"` bzw. `class="detail"`; Pfade mit `transform` und alles andere ignorieren; Ergebnis muss
  `isOutline` bestehen, sonst null. Fälle: gültige Datei; ohne viewBox → null; ohne hull → null; `d` mit
  Buchstaben außerhalb der Liste → null; `<script>`, `style`, `onload` werden nicht übernommen; einfache und
  doppelte Anführungszeichen; Attribute in beliebiger Reihenfolge.
- `SHAPE_BY_CLASS` Start: freighter `RSI_Constellation`, `MISC_Starfarer`, `MISC_Freelancer`,
  `DRAK_Caterpillar`, `CRUS_Starlifter`; capital `AEGS_Idris`, `AEGS_Reclaimer`, `RSI_Polaris`,
  `ANVL_Carrack`. Keys gegen echte Klassennamen prüfen (Skill `new-ship-theme`).
- Fälle: `KRIG_L21_Wolf` + SPACESHIP → fighter; `ORIG_m80` mit M80-Theme → custom;
  `RSI_Constellation_Andromeda` → custom; lokales `AEGS_Gladius` gilt für `AEGS_Gladius_Valiant` → local und
  schlägt die Theme-Outline; ungültiger lokaler Eintrag wird übersprungen; unbekannt + GROUND → ground;
  null + UNSPECIFIED → fighter; ungültige Outline/Shape wird übersprungen; alle `BASE_SHAPES` bestehen
  `isOutline`.

### `src/ships/index.js` (Renderer, Vite)

- `import.meta.glob("./assets/*.svg", { eager: true, query: "?raw", import: "default" })` → `parseShipSvg`
  → `LOCAL_OUTLINES` (Dateiname ohne `.svg` als Präfix); ungültige Dateien mit `console.warn` überspringen.
  Ordner fehlt → leeres Objekt, Build läuft. Getestet über die UI-Suite mit einer Fixture-SVG.

### Bestehende Tests erweitern

- `test/themes.test.mjs`: `COLOR_SLOTS` += `shield: ["off","hit","track"]`,
  `silhouette: ["fill","stroke","detail","damaged","critical","hit","lost","light","gear"]`; Outlines aller
  Themes gültig oder null; Hersteller-Themes setzen weder `silhouette.shape` noch `outline`.
- `test/telemetryGauges.test.js`: `leafPathsOf` mit dem 5.0-Schema enthält `vehicle.state.type`,
  `lights_enabled`, `flight.state.gear`, `power.shield_generators`, `health`, `shields.faces.0..3`.

## 2. Store (`src/store.js`)

- Neu: `hitTrack: initialHitTrack()`, `flashes: { shield:false, faces:[false×4], hull:false,
  hullLossFrom:null }`.
- In `handleTelemetryEvent` nach `mergeTelemetry`: `trackHits(event.full ? initialHitTrack() : hitTrack,
  telemetry, Date.now())`; bei neuem Track `hitTrack` und `flashes` setzen; bei neuem `*HitAt` Timer auf das
  späteste Ende (`FLASH_MS` bzw. `HULL_LOSS_MS`, + 20) neu starten, der `flashes` neu berechnet (Muster
  `autoPageGuardTimer`).
- Zurücksetzen bei Status off, connecting, schema-failed und bei `full: true`.

## 3. Theme-Slots (`src/themes/default.js`)

- `shield`: `off: "textDim"`, `hit: "text"`, `track: "line"` (dünner Kreis hinter den Bögen, gedimmt).
- `silhouette`: `shape: null`, `outline: null` (nur Modell-Themes), `fill: "surface"`, `stroke: "line"`,
  `detail: "line"`, `damaged: "warn"`, `critical: "danger"`, `hit: "danger"`, `lost: "text"`,
  `light: "rgba(255, 244, 214, 0.35)"`, `gear: "text"`.
- Eigene Outlines in `ships/ORIG_M80.js` und `ships/RSI_Constellation.js`, grobe eigene Polygone; Bug berührt
  die Mitte der Oberkante der viewBox (Anker des Lichtkegels). Kein `dangerouslySetInnerHTML`.

## 4. Widget (`src/component/ShieldWidget.jsx`), 240 × 170 px

- Ohne Daten (`shieldsOf` und `hullOf` null): unverändert, pixelgleich (`screenshots.py` zeigt nur diesen
  Zustand; Vorher-Bilder vom Commit vor dem Umbau aufnehmen).
- Schild (on): Bogen je Seite per `arcPath` auf einer Ellipse um die Silhouette, Farbe nach Stufe, dahinter
  `shield.track`; Übergang der Bogenlänge ~150 ms (kein Pulsieren); kurz `shield.hit` bei Treffer.
  Off: Kreis gestrichelt in `shield.off`, „OFF“. Unbekannt: Kreis gestrichelt in `textDim`, „--“.
- Rumpf: `<clipPath>` aus `hull` (id per `useId`), darin Rechteck vom Heck bis `ratio` in der Stufenfarbe
  (ok = `silhouette.fill`), darüber bis `hullLossFrom` ein Rechteck in `silhouette.lost`, das nach
  `HULL_LOSS_MS` per Übergang auf `ratio` abläuft; Kontur `silhouette.stroke` bzw. Stufenfarbe, bei
  critical langsam pulsierend (~1,5 s); `details` in `silhouette.detail`, dünn, ohne Füllung; kurz
  `silhouette.hit` bei Treffer. Rumpf unbekannt → leere Silhouette, „--“.
- Lichtkegel zwischen Bug und Bögen nur bei Licht an. Fahrwerk-Symbol unter der Silhouette bei down
  (statisch) und moving (blinkt). Links Label + Schildwert, rechts „HULL“ + Wert.
- Datenattribute: `data-shield-state`, `data-hit`, `data-hull-level`, `data-hull-hit`, `data-hull-loss`,
  `data-silhouette` (Form bzw. custom/local), `data-face` + `data-hit` je Seite, `data-gear`, `data-lights`.
- Config und `configValidation.js` unverändert; README Zeile zum Typ `shield` anpassen.

## 5. Konverter GLB → SVG (eigener Schritt nach dem Widget, noch in 2.24.0)

- `scripts/shipSvg.mjs` (pur, Test `test/shipSvg.test.mjs`): Dreiecke → Draufsicht, Bug oben; Tiefenpuffer,
  Silhouette als `hull`, sichtbare Kanten (Knick, Rand) als `detail`; Linien zusammenfügen, kurze und doppelte
  entfernen; Optionen `--min-line`, `--lines`, `--nose`. Ausgabe besteht `parseShipSvg`.
- `scripts/ship-svg.mjs` (CLI): `npm run ship:svg -- <datei.glb> <KLASSE>` → `src/ships/assets/<KLASSE>.svg`.
- Dev-Abhängigkeiten `@gltf-transform/core`, `@gltf-transform/extensions`, `meshoptimizer`; nicht im
  Packaging. Danach `security-reviewer`.
- Tests mit eigenem Mini-Modell als Fixture (kein Spielmodell). Die Extraktion aus den Spieldateien
  (StarBreaker) macht der Nutzer selbst, siehe ADR 0018.

## 6. Reihenfolge

1. Vorher-Bilder: `npm run build`, `python test/screenshots.py <scratchpad>/vorher` plus Themes
   `KRIG_L21_Wolf ORIG_M80 RSI_Constellation_Andromeda DRAK_Corsair`.
2. `test-author` mit Abschnitt 1, 2, 4 und der UI-Erweiterung unten → rote Tests.
3. Pure Module, Theme-Slots, Store, `src/ships/index.js`, Widget umsetzen; `npm test`, `npm run build`,
   `npm run test:ui`; Nachher-Bilder byte-identisch.
4. Konverter (Abschnitt 5): `test-author`, Umsetzung, `security-reviewer`.
5. Doku: `docs/telemetry.md`, `docs/ship-themes.md` (lokale Umrisse, SVG-Format, Konverter, Inkscape),
   `docs/interaction-model.md`, `docs/testing.md`, `README.md`, `CONTEXT.md` (Grundform, Outline, lokaler
   Umriss), `docs/backlog.md` (Panel-Linien lückenhaft nach Rumpfwert, Trefferrichtung als Näherung bei 2/4
   Seiten, Passphrase aus `attributes.xml` übernehmen, Seitenreihenfolge großer Schiffe, „zerstört“);
   diese Datei löschen; `verifier`.

UI-Suite `test/status.render.test.py` (Fixture `status-config.json`): ohne Telemetrie „--“ und keine
Silhouette; Wolf mit health 0,2, Generatoren an, Schild 0,6, gear DEPLOYED, Licht an → fighter, critical,
„20 %“, Kontur pulsiert, `data-gear=down`, Lichtkegel, Bogen kürzer als bei 1,0; Schild 0,7→0,6 blitzt und
erlischt; nur getroffene Seite blitzt; Generatoren aus + Abfall → kein Treffer, „OFF“, gestrichelt; Rumpf
fällt → `data-hull-hit` und `data-hull-loss`, beides erlischt; steigt → nichts; RETRACTING → moving,
RETRACTED → kein Symbol; `ORIG_m80` → custom; Fixture-SVG in einem Test-Build für `AEGS_Gladius` → local,
gilt auch für `AEGS_Gladius_Valiant`; unbekannt + GROUND → ground; Texte und Silhouette überlappen in keinem
Theme. Die Fixture-SVG darf nicht im echten `src/ships/assets/` des Nutzers landen (Ordner gehört dem
Nutzer): eigener Build mit Alias oder Kopie in ein Temp-Verzeichnis, vor dem Schreiben klären.

## Prüft der Nutzer im Spiel

Schildtreffer blitzen, NAV/Quantum blitzt nicht und zeigt „OFF“; Bogen wächst beim Nachladen gleichmäßig bis
100 %; Rumpf-Füllstand und Farbe passen zum MFD, Verlust läuft sichtbar ab; Fahrwerk beim Landen; Lichtkegel
(in 5.0 ungeprüft); Lesbarkeit auf dem Xeneon; ein exportiertes Schiff (Linienfilter einstellen); Mitschnitt
eines großen Schiffs mit Treffern von allen Seiten und Marken (Anzahl und Reihenfolge der Seiten).
