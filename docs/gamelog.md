# Game.log-Integration

Game.log ist Event-Trigger, nie State-Reader (docs/adr/0003).

## Patch-Drift in v2.10: `OnEntityEnterZone` wird nicht mehr geloggt
Die bis v2.9 tragende Zeile (Interior-Zone mit Instanz-ID) kam in einer
echten Game.log vom 2026-09-27 **kein einziges Mal** vor – Schiffserkennung
und Per-Schiff-Memory waren dadurch unbemerkt tot (StatusBar zeigte nie ein
Schiff). Neue Signale (Ansatz übernommen von
[compumark/verselink](https://github.com/compumark/verselink), dort
`telemetry/internal/gamelog/parser.go`), alle mit echten Zeilen getestet:

| Zeile (gekürzt) | Bedeutung | Instanz-ID? |
|---|---|---|
| `Added notification "You have joined channel 'MISC Starlancer TAC : Handle'` | **Schiff betreten** (Schiffs-Chatkanal) | nein |
| `Added notification "You have left the channel '… : Handle'` (sic: „the“) | **Schiff verlassen** | nein |
| `SetVehicleSpawningInformations - VehicleEntityId: [848673759629]` | am ASOP-Terminal ausgeparkt | nur ID |
| `Attempting to stow current vehicle [848673759629]` | wieder eingelagert | nur ID |
| `ClearDriver: … releasing control token for 'MISC_Starlancer_TAC_848673759629'` | Pilotensitz verlassen (**kein** Aussteigen) | ja |
| `requesting control token` (Hinsetzen) | kommt im aktuellen Patch **nicht** vor | – |

- Kanalname = **Anzeigename** + Besitzer. Normalisierung (`parseShipChannel`):
  `@vehicle_Name`-Präfix weg (Form, die verselink sieht), Besitzer
  abtrennen, Hersteller-Anzeigename → Code (`MANUFACTURER_CODES`: Anvil →
  ANVL, Drake → DRAK …; MISC/RSI identisch), Leerzeichen → `_`. Ergebnis
  `vehicleClass` = `MISC_Starlancer_TAC`, `RSI_Apollo_Medivac`. Der
  Modellteil kann vom internen Klassennamen abweichen – egal, Themes sind
  auf diese Form geschlüsselt. **Nur englischer Client** getestet/relevant.
- Nur Kanäle mit ` : Besitzer` (oder `@vehicle_Name`) zählen – andere
  Chat-Kanäle werden ignoriert. Die Folgezeile, die das Spiel direkt nach
  der Notification schreibt, zählt nicht doppelt (Pattern verankert auf
  `Added notification`).
- **Schiffs-Schlüssel** (`vehicleId`) = `<vehicleClass>:<Besitzer>`, da die
  Kanalzeile keine ID enthält. Fremde Schiffe (anderer Besitzer) werden
  normal getrackt und bekommen auch ihr Theme.
- **Frische Instanz**: Ausparken setzt `pendingSpawnId`; der nächste
  Einstieg in ein **eigenes** Schiff bekommt diese ID. Weicht sie von der
  bekannten ID des Schiffs ab → `fresh: true` → Memory verworfen, Toggles
  `initial`. Stow-Zeile verwirft eine Ausparkung, die nie betreten wurde.
  `ClearDriver` liefert die echte ID nach und korrigiert eine falsch
  zugeordnete Ausparkung (die wird wieder pending).
- **Verlassen** = Kanal verlassen (nur wenn es das aktuelle Schiff ist),
  eigener Tod, Zerstörung des eigenen Schiffs, Spielneustart. Laut
  verselink fehlt die „left“-Zeile bei ca. der Hälfte der Ausstiege – ein
  Einstieg in ein anderes Schiff überschreibt ohnehin, Tod/Zerstörung/
  Neustart räumen ebenfalls ab.
- Legacy-Pfad `OnEntityEnterZone` bleibt als Fallback (Schlüssel =
  Instanzname), falls die Zeile zurückkommt.

| Situation | Deck-Verhalten |
|---|---|
| Vom Pilotensitz aufstehen | nichts (ClearDriver lernt nur die ID); mit Telemetrie: siehe unten |
| Aussteigen (Kanal verlassen) | Toggles gemerkt, Anzeige `initial`, Default-Theme |
| Wiedereinstieg selbes Schiff, kein Ausparken dazwischen | Restore aus `vehicleMemory` + Schiffs-Theme |
| Anderes Schiff betreten | altes gemerkt; neues: Restore oder `initial` |
| Selbes Schiff frisch ausgeparkt und betreten | `fresh` → Reset auf `initial` |
| Eigenes Schiff zerstört | Reset + Memory des Schiffs verworfen |
| Eigener Tod | Reset (Memory bleibt) |
| Spielneustart (Log truncated) | Reset + gesamtes Memory + Instanzwissen geleert |

**SC 5.0 (Game.log 2026-12-22):** „You have left the channel“ kommt nicht mehr (1 Einstieg, 0 Ausstiege).
Mit Telemetrie bestimmt deshalb der Sitz Schiff, Theme und Toggle-Speicher (docs/adr/0021,
docs/telemetry.md); Ein- und Ausstieg aus dem Log setzen dann nur noch Name, Klasse und Schlüssel des
Game.log-Schiffs, „frisch“, Tod, Zerstörung und Neustart wirken wie bisher. Der Snapshot enthält zusätzlich
`seatVehicleKey`.

**Praxisbeleg (Session 2026-09-28, seit v2.12 Test-Fixture):** M80 (2×, zweiter
Einstieg korrekt `fresh: false`), 400i, F7A Hornet Mk II, Gladius, Sabre, A1
Spirit, Corsair, L-21 Wolf, L-22 Alpha Wolf, Aurora Mk II, Constellation
Andromeda – alle Klassennamen, Instanz-IDs (stimmen mit ClearDriver überein)
und Theme-Ketten korrekt; jeder Ausstieg hatte seine „left“-Zeile. Fremde
`STOWING ON UNREGISTER`-Zeilen (andere IDs) verwerfen die eigene Ausparkung
korrekt nicht. Nicht im Log belegt: Tod, Zerstörung, Spielneustart,
Wiedereinstieg nach erneutem Ausparken.

**Bekannte Lücken:** "Im Schiff sitzen bleiben und ausschalten" ist weiterhin
nicht erkennbar (dafür die manuellen Korrekturen, docs/interaction-model.md). Wer Schiff X
ausparkt, aber zuerst in ein **anderes, schon draußen stehendes eigenes**
Schiff Y einsteigt, bekommt Y einmal fälschlich als `fresh` zurückgesetzt
(korrigiert sich beim ersten Aufstehen in Y per ClearDriver).

## Architektur der Integration
- **`gamelog.js`** (Main-Prozess-Seite, Electron-frei):
  - `createGameLogParser`: Zeile rein → semantisches Event raus
    (`vehicle-changed` mit `vehicleId`/`vehicleClass`/`manufacturer`/
    `shipName`/`owner`/`instanceId`/`fresh`, `vehicle-left` (NEU v2.10),
    `vehicle-destroyed` mit `isCurrent` und `vehicleId` = Schlüssel oder
    null, `player-killed`, `session-reset`, `player-identified`). Trackt
    intern aktuelles Schiff, Ausparkung, Instanz↔Schlüssel-Zuordnung und
    Spieler-Handle (auto-erkannt aus der Login-Zeile).
  - `createGameLogTailer`: **Polling** statt `fs.watch` (das Spiel hält
    die Datei offen; Polling ist der etablierte Weg der Community-Tools).
    Behandelt: Datei fehlt (wartet, Status "missing"), Partial-Lines,
    CRLF, **Truncation = Spielneustart** → `onTruncate`. Beim App-Start
    wird das bestehende Log von Anfang an **replayt**.
  - `createGameLogPipeline` (v2.12): Parser + Positions-Tagging, jedes
    Event bekommt `{ session, line }` (siehe „Persistenz“ unten). Der Tailer liefert dazu
    `onLine(line, lineNo)`, Zählung ab Offset 0, Reset bei Truncation/
    fehlender Datei.
- **`src/gameEvents.js`** (Renderer-Seite, pure): `applyGameEvent`
  entscheidet Reset/Restore; `vehicleMemory` = `{ schiffsSchlüssel:
  toggleStates }`. Restore merged über `initialToggleStates`. Setzt
  `currentVehicleClass` (→ Theme) und `currentVehicleName` (→ StatusBar).
- **Pattern-Drift-Strategie**: Alle Regexes sind Daten
  (`DEFAULT_PATTERNS` in `gamelog.js`) und einzeln per
  `config.gamelog.patterns.<n>` überschreibbar – ohne Code-Änderung,
  greift per Hot-Reload sofort. Validierung prüft Kompilierbarkeit.

## Persistenz der Per-Schiff-Zustände (NEU v2.12)

Warum es den Cursor gibt: docs/adr/0004.

**Lösung: Log-Position als Cursor.**
- Session = Zeitstempel der **ersten Log-Zeile** (`sessionIdOf`), Position =
  Zeilennummer (der Parser erzeugt max. ein Event pro Zeile → eindeutig).
- Der Renderer merkt sich `gamelogCursor` = Position des zuletzt
  angewendeten Events und **überspringt** Events derselben Session mit
  `line <= cursor.line` (`isAlreadyApplied`). Events ohne Session
  (`session-reset` nach Truncation) gelten immer und setzen den Cursor auf null.
- Die Pipeline erkennt zusätzlich eine **unbemerkt ersetzte** Log-Datei (Datei
  kurz weg, neue erste Zeile) und schickt dann `session-reset`.

**Snapshot** (`deck-state.json`, `snapshotOf`): `{ version: 1, cursor,
currentVehicleId/-Class/-Name, toggleStates, vehicleMemory }` – spiegelt den
Log **genau bis zum Cursor** wider. Gespeichert wird per Store-Subscribe
400 ms debounced, nur wenn ein Cursor existiert (ohne aktive Game.log-
Session gibt es nichts, wogegen ein späterer Start validieren könnte), und
sofort beim Quit-Button (IPC ist geordnet → vor dem Beenden geschrieben).
Ctrl+Alt+Q kann die letzten ≤ 400 ms verlieren – bewusst akzeptiert.

**Start-Ablauf** (`store.init`, idempotent wegen StrictMode): Config laden →
Snapshot holen → erst dann die bis dahin **gepufferten** Game-Events
abarbeiten (das Replay startet direkt nach dem Seitenladen und würde sonst
mit beidem racen). Das **erste** Event entscheidet: gleiche Session →
Snapshot einspielen (Toggles über die aktuellen `initial`-Werte gemergt,
Müll verworfen), danach normal mit Cursor-Skip weiter; andere Session →
Snapshot verworfen (Spiel wurde neu gestartet, alle Schiffe sind ohnehin
eingelagert – gleiche Semantik wie `session-reset`).

Folge: Persistenz gilt **innerhalb einer Spielsession** – App-Neustart/
-Absturz, während das Spiel läuft. Über Spielneustarts hinweg wird bewusst
nichts übernommen. Ohne aktiviertes Game.log-Tracking wird nichts gespeichert.

## Config-Beispiel
```json
"gamelog": {
  "enabled": true,
  "path": "C:\\Games\\...\\LIVE\\Game.log",  // null → Default-Pfad
  "pollMs": 750,
  "playerName": "Handle"   // optional; sonst Auto-Erkennung
}
```
Die ausgelieferte `config.json` ist inzwischen die **echte Nutzer-Config**
(gamelog enabled, reale Binds) – keine Platzhalter mehr.
