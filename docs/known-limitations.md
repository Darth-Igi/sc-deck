# Bekannte Einschränkungen und bewusste Trade-offs

- Ohne Telemetrie-Wert ist der Toggle-Zustand nur **vermutet** – Game.log
  liefert nur Trigger. Drift ist jetzt aber pro Widget (Long-Press) oder komplett
  (⟲) manuell korrigierbar.
- Toggle-Tap feuert auf pointerup statt pointerdown (siehe docs/interaction-model.md).
- Exoten-Keys ohne Scancode-Mapping (Pause, Fn, …) sind nicht mehr
  sendbar – für SC-Binds irrelevant; bei Bedarf Scancode in `SCANCODES`
  nachtragen (+ Test).
- Kein Power-Dreieck/Slider-Widget (weiterhin "Could have").
- Kein visueller Editor – Config per Hand, Hot-Reload macht das komfortabel.
- Per-Schiff-Zustände überleben App-Neustarts nur **innerhalb derselben
  Spielsession** (docs/gamelog.md); Ctrl+Alt+Q kann die letzten ≤ 400 ms
  Änderungen verlieren (Quit-Button nicht).
- Schiffserkennung hängt am **englischen** Kanal-Text und am
  Anzeigenamen; `MANUFACTURER_CODES` ist für Hersteller ohne Theme
  (ARGO, CNOU, …) noch nicht im echten Log belegt.
- Spielende wird nicht erkannt: Wer SC im Schiff sitzend beendet, sieht
  beim nächsten App-Start (ohne laufendes Spiel) weiter dessen Theme, bis
  SC startet und den Log leert. Bewusst so belassen (Nutzer, 2026-10-10).
  Falls nötig: `<SystemQuit> CSystem::Quit` (sauberes Beenden) bzw.
  `[CSessionManager::RequestFrontEnd] Started` (Hauptmenü) stehen im Log;
  Absturz hinterlässt nichts (dann nur Prozess-Check `StarCitizen.exe`).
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
