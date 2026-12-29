# Bekannte Einschränkungen und bewusste Trade-offs

- Ohne Telemetrie-Wert ist der Toggle-Zustand nur **vermutet** – Game.log
  liefert nur Trigger. Drift ist jetzt aber pro Widget (Long-Press) oder komplett
  (⟲) manuell korrigierbar.
- Toggle-Tap feuert auf pointerup statt pointerdown (siehe docs/interaction-model.md).
- Exoten-Keys ohne Scancode-Mapping (Pause, Fn, …) sind nicht mehr
  sendbar – für SC-Binds irrelevant; bei Bedarf Scancode in `SCANCODES`
  nachtragen (+ Test).
- Kein Power-Dreieck: Das Spiel liefert keine Pip-Verteilung (`docs/backlog.md`).
- Nur per Hand in der `config.json`: `gap`, `spread`, `rows`, `columnWidth`, `annunciators`, `autoPage`, `effects` und
  Telemetrie-Pfade außerhalb der Liste im Editor. Er behält sie. Ganze Stapel verschiebt man Panel für Panel.
- Ein gehaltener BOOST wird losgelassen, sobald sein Panel im Editor umgebaut wird oder das Deck blättert.
- Der Editor prüft nicht, ob alle Widgets auf die 720 px Höhe passen. Das zeigt nur das Deck.
- Ein Tipp auf dem Deck, während der Editor den Fokus hat, sendet die Tasten in dessen Felder.
- Eine Config mit Tausenden Widgets macht den Editor träge: Er berechnet für jedes die Folgen des Löschens (`editorView`).
- Von Hand kompakt gesetzte Listen in der `config.json` werden beim Speichern im Editor umbrochen.
- Die Aktionsliste des Editors stammt aus einem festen Build (`src/editor/gameActionList.js`), andere Namen lassen
  sich eintippen.
- Per-Schiff-Zustände überleben App-Neustarts nur **innerhalb derselben
  Spielsession** (docs/gamelog.md); Ctrl+Alt+Q kann die letzten ≤ 400 ms
  Änderungen verlieren (Quit-Button nicht).
- Schiffserkennung hängt am **englischen** Kanal-Text und am
  Anzeigenamen; `MANUFACTURER_CODES` ist für Hersteller ohne Theme
  (ARGO, CNOU, …) noch nicht im echten Log belegt.
- Ohne Telemetrie sendet das Deck nichts außer Widgets mit `onFoot` (docs/adr/0022). Das gilt auch nach einem
  Patch, der die Telemetrie bricht, und unter SC 4.x für alle Widgets mit `trigger`.
- Die Sperre (zu Fuß, ohne Telemetrie) prüft nur der Renderer beim Drücken. Ein schon gehaltener BOOST bleibt
  bis zum Loslassen unten, höchstens 15 s. Bleibt der Datenstrom stehen, gelten die letzten Werte noch bis zu 2 s.
  Ein Aussetzer direkt nach dem Aufstehen kann die Sperre für wenige Sekunden aufheben, weil das Spiel dann noch
  „sitzend“ meldet.
- Chamfer-Formen: nur deckende Füllungen, kein Glow (siehe docs/ship-themes.md).
- Logo-Dateien und lokale Schiffsumrisse liegen nur lokal beim Nutzer (gitignored) – ein frischer
  Clone baut, zeigt aber keine Logos und nur die eigenen Grundformen. Ein lokal gebautes Paket
  (`npm run dist*`) enthält sie dagegen und ist nur für den eigenen Rechner; `scripts/build.mjs` warnt.
- Der Konverter `npm run ship:svg` liest nur GLB-Dateien mit eingebetteten Daten; Modelle mit externen
  Dateien (`.gltf` + `.bin`, `uri` in Buffern oder Bildern) lehnt er ab, damit ein fremdes Modell keine
  anderen Dateien oder Netzfreigaben öffnen kann. Solche Modelle vorher z. B. mit Blender als GLB speichern.
- Die Telemetrie-Passphrase geht unverschlüsselt an das Programm, das auf dem lokalen Port 2942 antwortet.
  Läuft das Spiel nicht, könnte ein fremdes lokales Programm den Port belegen und sie mitlesen. Das Protokoll
  des Spiels sieht keinen Gegenbeweis vor. Nach einem Verdacht im Spiel eine neue Passphrase erzeugen.
