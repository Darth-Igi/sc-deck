# Log-Position als Cursor für Replay und Persistenz

**Grundproblem:** Jeder Watcher-Start spielt die Game.log **ab Zeile 1** neu
ab (App-Start, Fenster-Reload, Config-Hot-Reload). Mit gespeichertem
Zustand würde z. B. der erste (`fresh`) Einstieg der Session die Memory
wieder löschen. Das traf übrigens schon **vor** v2.12 den Hot-Reload: Config
speichern → Replay → Toggles des aktuellen Schiffs zurück auf `initial`
(Bug, mit dem Cursor nebenbei behoben).

Entscheidung: Jedes Event trägt Session und Zeile, der Renderer überspringt
bereits angewendete. Ablauf und Snapshot-Format: docs/gamelog.md.
