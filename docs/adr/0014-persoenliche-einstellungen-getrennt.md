# Persönliche Einstellungen liegen neben der Config

Game.log-Pfad, Spielername und Telemetrie-Passphrase stehen in `userData/settings.json`, nicht in der
`config.json`. Diese ist eingecheckt und wird ausgeliefert, persönliche Werte haben dort nichts zu
suchen. Außerdem kann die App so ein neues Layout ausliefern, ohne die Werte zu verlieren.

Eingegeben werden sie in einem eigenen Fenster, weil das Deck-Fenster nie den Fokus nimmt
(docs/adr/0001). Die Passphrase ist per Electron `safeStorage` (DPAPI) an den Windows-Nutzer gebunden.

Alternative: die Werte direkt in die deployte `config.json` schreiben. Verworfen, weil dann jede
Layout-Änderung mit den Nutzerwerten zusammengeführt werden müsste.
