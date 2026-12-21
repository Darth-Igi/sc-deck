# Plan: Schiffsdarstellung im Schild-Widget

Arbeitsdokument bis zur Umsetzung, danach löschen: Verhalten geht nach `docs/telemetry.md`, Slots und
Formen nach `docs/ship-themes.md`. Entscheidungen: docs/adr/0018 bis 0020. Messwerte: Mitschnitt
`recordings/2026-12-21-21-37-43` (SC 5.0.205.33738, Kruger L-21 Wolf, Crusader Spirit), Zusammenfassung
in ADR 0019/0020.

## 1. Pure Module (Spec für den test-author)

### `src/shipStatus.js` (Test `test/shipStatus.test.mjs`); `src/gauges.js` bleibt unverändert

```js
export const HULL_WARN = 0.5, HULL_CRITICAL = 0.25;
export const SHIELD_HIT_DROP = 0.025, HULL_HIT_DROP = 0.01, FLASH_MS = 600;
export function hullOf(values)              // { ratio, level: "ok"|"damaged"|"critical" } | null
export function shieldTierOf(ratio)         // "ok"|"low"|"critical" | null
export function shieldStateOf(values)       // "unknown"|"off"|"charging"|"full"
export function gearOf(values)              // "down"|"moving"|"up" | null
export function lightsOf(values)            // true|false|null
export function initialHitTrack()
export function trackHits(prev, values, now) // nächster Track; gleiche Referenz, wenn nichts Relevantes
export function flashesOf(track, now, ms = FLASH_MS) // { shield, faces: [bool×4], hull }
```

- `hullOf`: `vehicle.state.health`; keine endliche Zahl → null; Ratio auf 0..1 begrenzt; < 0,25 critical,
  < 0,5 damaged, sonst ok (Grenzwert gehört zur besseren Stufe, wie `gaugeOf`).
- `shieldTierOf`: bisherige Farblogik des Widgets: `<= 0` critical, `< 0.25` low, sonst ok; keine Zahl → null.
- `shieldStateOf`: `shields.level` keine Zahl → unknown; `power.shield_generators === false` → off (auch bei
  level > 0); level ≥ 1 → full; sonst charging (Generatoren undefined zählen als an; leeres Schild kommt als 0).
- `gearOf`: `vehicle.state.flight.state.gear` `VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED` → down,
  `_DEPLOYING`/`_RETRACTING` → moving, `_RETRACTED` → up, alles andere (auch `UNSPECIFIED`) → null.
- `lightsOf`: `vehicle.state.lights_enabled` als bool, sonst null.
- Track: `{ vehicleClass, generators, shield, faces:[4], hull, shieldHitAt, faceHitAt:[4], hullHitAt }`.
  - Anderer `vehicle.state.class_name` → alle Basiswerte neu, kein Treffer; alte `*HitAt` laufen aus.
  - Wert keine Zahl → Basis null; nächster bekannter Wert ist neue Basis ohne Treffer.
  - Schildtreffer: `round3(prev − neu) >= 0.025` (`round3 = Math.round(x*1000)/1000`) und Generatoren weder
    vorher noch jetzt `=== false` → `shieldHitAt = now`. Je Seite 0..3 gleich → `faceHitAt[i]`.
  - Rumpftreffer: `round3(prev − neu) >= 0.01`, ohne Generator-Bedingung.
  - Fälle: 0,70→0,67 Treffer; 0,70→0,68 nicht; 0,53→0,50 Treffer; 1→0,975 Treffer (inklusiv); 0→0 nicht;
    Generatoren false mit Abfall nicht; Generatoren false→true mit Abfall nicht; 4 Seiten, nur Seite 2 fällt →
    nur `faceHitAt[2]`; health 1→0,099 Treffer; health 0,3→1 nicht; null→0,5 nicht; nichts geändert → `===`.
- `flashesOf`: an, wenn `hitAt !== null && now − hitAt < ms`; Schild blitzt bei Schild- oder Seitentreffer.

### `src/themes/silhouettes.js` (Test `test/silhouettes.test.mjs`)

```js
export const SHAPES = ["fighter", "freighter", "capital", "ground"];
export const BASE_SHAPES    // { fighter: { viewBox: "0 0 100 100", paths: ["M…Z"] }, … } eigene Pfade, Bug oben
export const SHAPE_BY_CLASS // Präfix → Grundform, nur Ausnahmen vom Jäger
export function isOutline(o)
export function silhouetteOf(vehicleClass, vehicleType, slot) // { shape: …|"custom", viewBox, paths }
```

- Rangfolge: `slot.outline` (gültig) → custom; `slot.shape` aus SHAPES; `SHAPE_BY_CLASS` längster Präfix an
  Unterstrich-Grenzen, Groß/klein egal (wie `themeChain` in `resolve.js`); Typ `VEHICLE_TYPE_GROUND`,
  `_GRAVLEV`, `_BOAT` → ground; sonst fighter.
- `isOutline`: Plain Object; `viewBox` vier Zahlen; `paths` 1–8 Strings aus `[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]`,
  je ≤ 4000 Zeichen.
- `SHAPE_BY_CLASS` Start: freighter `RSI_Constellation`, `MISC_Starfarer`, `MISC_Freelancer`,
  `DRAK_Caterpillar`, `CRUS_Starlifter`; capital `AEGS_Idris`, `AEGS_Reclaimer`, `RSI_Polaris`,
  `ANVL_Carrack`. Keys gegen echte Klassennamen prüfen (Skill `new-ship-theme`).
- Fälle: `KRIG_L21_Wolf` + SPACESHIP → fighter; `ORIG_m80` mit M80-Theme → custom;
  `RSI_Constellation_Andromeda` → custom; unbekannt + GROUND → ground; null + UNSPECIFIED → fighter;
  ungültige Outline/Shape wird übersprungen; alle `BASE_SHAPES` bestehen `isOutline`.

### Bestehende Tests erweitern

- `test/themes.test.mjs`: `COLOR_SLOTS` += `shield: ["off","hit"]`,
  `silhouette: ["fill","stroke","damaged","critical","hit","light","gear"]`; `NULLABLE_SLOTS` +=
  `shield: ["charging"]`; Outlines aller Themes gültig oder null; Hersteller-Themes setzen weder
  `silhouette.shape` noch `outline`.
- `test/telemetryGauges.test.js`: `leafPathsOf` mit dem 5.0-Schema enthält `vehicle.state.type`,
  `lights_enabled`, `flight.state.gear`, `power.shield_generators`, `health`, `shields.faces.0..3`.

## 2. Store (`src/store.js`)

- Neu: `hitTrack: initialHitTrack()`, `flashes: { shield:false, faces:[false×4], hull:false }`.
- In `handleTelemetryEvent` nach `mergeTelemetry`: `trackHits(event.full ? initialHitTrack() : hitTrack,
  telemetry, Date.now())`; bei neuem Track `hitTrack` und `flashes` setzen; bei neuem `*HitAt` Timer
  `FLASH_MS + 20` neu starten, der `flashes` neu berechnet (Muster `autoPageGuardTimer`).
- Zurücksetzen bei Status off, connecting, schema-failed und bei `full: true`.

## 3. Theme-Slots (`src/themes/default.js`)

- `shield`: `off: "textDim"`, `charging: null` (null = pulsieren in Stufenfarbe), `hit: "text"`.
- `silhouette`: `shape: null`, `outline: null` (nur Modell-Themes), `fill: "surface"`, `stroke: "line"`,
  `damaged: "warn"`, `critical: "danger"`, `hit: "danger"`, `light: "rgba(255, 244, 214, 0.35)"`,
  `gear: "text"`.
- Eigene Outlines in `ships/ORIG_M80.js` und `ships/RSI_Constellation.js`, grobe eigene Polygone; Bug berührt
  die Mitte der Oberkante der viewBox (Anker des Lichtkegels). Kein `dangerouslySetInnerHTML`.

## 4. Widget (`src/component/ShieldWidget.jsx`), 240 × 170 px

- Ohne Daten (`shieldsOf` und `hullOf` null): unverändert, pixelgleich (`screenshots.py` zeigt nur diesen
  Zustand; Vorher-Bilder vom Commit vor dem Umbau aufnehmen).
- Mit Daten: Ring bzw. Seitenbalken wie heute, Farbe nach Stufe, `shield.off`, pulsierend bei charging,
  kurz `shield.hit` bei Treffer. Silhouette mittig (~64 × 100 px), Füllung nach Rumpfstufe, kurz
  `silhouette.hit`. Lichtkegel zwischen Bug und Ring nur bei Licht an. Fahrwerk-Symbol unter der Silhouette
  bei down (statisch) und moving (blinkt). Links Label + Schildwert („OFF“ bei off), rechts „HULL“ + Wert.
- Teildaten: Schild unbekannt → „--“, Ring gestrichelt; Rumpf unbekannt → Füllung `fill`, „--“.
- Datenattribute: `data-shield-state`, `data-hit`, `data-hull-level`, `data-hull-hit`, `data-silhouette`,
  `data-face` + `data-hit` je Seite, `data-gear`, `data-lights`.
- Config und `configValidation.js` unverändert; README Zeile zum Typ `shield` anpassen.

## 5. Reihenfolge

1. Vorher-Bilder: `npm run build`, `python test/screenshots.py <scratchpad>/vorher` plus Themes
   `KRIG_L21_Wolf ORIG_M80 RSI_Constellation_Andromeda DRAK_Corsair`.
2. `test-author` mit Abschnitt 1, 2, 4 und der UI-Erweiterung unten → rote Tests.
3. Pure Module, Theme-Slots, Store, Widget umsetzen; `npm test`, `npm run build`, `npm run test:ui`;
   Nachher-Bilder byte-identisch.
4. Doku: `docs/telemetry.md`, `docs/ship-themes.md`, `docs/interaction-model.md`, `docs/testing.md`,
   `README.md`, `docs/backlog.md` (Nutzer-SVG per Maske, Seitenreihenfolge großer Schiffe, „zerstört“);
   diese Datei löschen; `verifier`.

UI-Suite `test/status.render.test.py` (Fixture `status-config.json`): ohne Telemetrie „--“ und keine
Silhouette; Wolf mit health 0,2, Generatoren an, gear DEPLOYED, Licht an → fighter, critical, „20 %“,
`data-gear=down`, Lichtkegel, charging; Schild 0,7→0,6 blitzt und erlischt; nur getroffene Seite blitzt;
Generatoren aus + Abfall → kein Treffer, „OFF“; Rumpf fällt → `data-hull-hit`, steigt → nichts;
RETRACTING → moving, RETRACTED → kein Symbol; `ORIG_m80` → custom; unbekannt + GROUND → ground; Texte und
Silhouette überlappen in keinem Theme.

## Prüft der Nutzer im Spiel

Schildtreffer blitzen, NAV/Quantum blitzt nicht und zeigt „OFF“; Nachladen pulsiert bis 100 %; Rumpf-
Färbung passt zum MFD; Fahrwerk beim Landen; Lichtkegel (in 5.0 ungeprüft); Lesbarkeit auf dem Xeneon;
Mitschnitt eines großen Schiffs mit Treffern von allen Seiten und Marken (Anzahl und Reihenfolge der Seiten).
