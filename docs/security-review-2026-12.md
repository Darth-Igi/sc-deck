# Security-Review: Baseline 2026-12-20

Stand: v2.23.0, Branch `chore/agent-setup`. Geprüft vom Subagenten `security-reviewer` (statisch, ganzes
Repo), wichtige Funde danach am Code nachgestellt. Die Tabelle beschreibt den Stand
vor den Korrekturen; was daraus wurde, steht unter „Stand der Behebung“.

**Kurzfassung:** Kein Weg gefunden, die App von außen zu übernehmen. Das größte Thema ist der
Tastatur-Hook: Er ist in der ausgelieferten Config an, und die Debug-Zeile zeigt auch Tasten, die
in anderen Programmen getippt werden.

Nachweis: **N** = nachgestellt (Code ausgeführt), **C** = im Code nachgelesen, **B** = nur vom Reviewer berichtet.

## Funde

| Nr. | Schwere | Fund | Stelle | Nachweis |
| --- | --- | --- | --- | --- |
| S1 | hoch | Jede Taste im System geht an den Renderer, `input.debug` zeigt die letzten vier an, auch ein Passwort. Der Hook läuft gerade dann, wenn das Spiel nicht läuft. Die ausgelieferte `config.json` schaltet beides ein. | `main.js:319`, `src/store.js:137`, `src/component/StatusBar.jsx:69`, `config.json` | C |
| S2 | mittel | Ein übernommener Renderer kann beliebige Kombinationen senden, auch `LeftWin`+`R`, und so Programme starten. | `main.js:548`, `main.js:598` | N |
| S3 | mittel | Keine Sperre für Navigation und neue Fenster, keine Content-Security-Policy, IPC-Handler prüfen den Absender nicht. `ELECTRON_START_URL` gilt auch in der gepackten App. | `main.js:131`, `main.js:148`, `src/index.html` | C |
| S4 | mittel | `gamelog.patterns` nimmt jede Regex an. `(a+)+$` blockierte bei 28 Zeichen fast 29 Sekunden, in der App stünde der Main-Prozess samt Tastenversand. Voraussetzung: fremde Config. | `configValidation.js:94`, `gamelog.js:99` | N |
| S5 | mittel | `gamelog.path`, `input.actionmaps` und `telemetry.exe` dürfen auf Netzlaufwerke zeigen. Windows könnte sich dort anmelden und einen NTLM-Hash preisgeben. Voraussetzung: fremde Config. | `configValidation.js:75`, `:116`, `:135` | N (Annahme des Pfads), Windows-Verhalten ungeprüft |
| S6 | mittel | Electron 31.7.7 ist veraltet und von bekannten Lücken betroffen (npm: „high“, behoben nur per Major-Upgrade). Der CI-Job `audit` sieht das nicht, weil Electron eine devDependency ist. | `package.json`, `.github/workflows/ci.yml` | N |
| S7 | niedrig | Gehaltene Tasten können hängen bleiben: Der Watchdog wartet in derselben Queue, und scheitert `SendInput` mittendrin, fehlt das Loslassen. | `main.js:614`, `main.js:623`, `scancodeSender.js:232` | C |
| S8 | niedrig | Der Name `constructor` als `action` oder in einem Schiffskanal und ein eigenes Pattern ohne Gruppe lösen Ausnahmen aus, die Teile der App stilllegen. | `actionmaps.js:118`, `gamelog.js:164`, `gamelog.js:242` | N |
| S9 | niedrig | Eingelesene Dateien haben keine Größengrenze. | `gamelog.js:464`, `main.js:340`, `main.js:496` | B |
| S10 | niedrig | Persönliche Daten im Repo und in der Historie: Spielername, lokaler Installationspfad und eine „client node“-ID, die in zwei Sitzungen im Abstand von zwei Monaten gleich blieb. | `config.json`, `gamelog.js:143`, `test/fixtures/session-2026-09-28.log`, `test/gamelog.test.js` | N |
| S11 | niedrig | Nur die Config-Prüfung beschränkt die Telemetrie auf Loopback, nicht der Client und nicht `--addr` im Mitschnitt-Skript. grpc-js beachtet zudem Proxy-Variablen. | `telemetry.js:299`, `scripts/telemetry-record.mjs:60` | C |
| S12 | niedrig | Der Mitschnitt schreibt den aUEC-Stand in Konsole und Dateien (`recordings/` ist gitignoriert). | `scripts/telemetry-record.mjs` | C |
| S13 | niedrig | CI: Actions hängen an Tags statt Commit-SHAs, `playwright` hat keine feste Version. Mit Dev-Paketen meldet `npm audit` 29 Funde, außer Electron nur in Build und Entwicklung. | `.github/workflows/ci.yml`, `package-lock.json` | N |

## Stand der Behebung (2026-12-20)

Nachgeprüft vom `security-reviewer`; was er an den Korrekturen bemängelte, ist behoben und in
`test/securityFixes.test.js` abgesichert.

| Nr. | Stand |
| --- | --- |
| S1 | behoben: Hook und Debug-Anzeige entfernt (docs/adr/0013) |
| S2 | behoben: nur Kombinationen aus der Config, Windows-Tasten verboten (docs/adr/0015) |
| S3 | behoben: Navigation und neue Fenster gesperrt, CSP, Absenderprüfung, `ELECTRON_START_URL` nur ungepackt |
| S4 | behoben: nur bekannte Namen, Zeitlimit je Zeile und insgesamt, höchstens 4096 Zeichen je Zeile |
| S5 | behoben: nur absolute Laufwerkspfade, auch in den Skripten |
| S6 | behoben: Electron 45, der CI-Job `audit` prüft Electron mit und wird rot |
| S7 | behoben: Watchdog an der Queue vorbei, verweigertes Loslassen wird wiederholt |
| S8 | behoben |
| S9 | behoben: 5 MB für Config, `actionmaps.xml` und `deck-state.json`, Log blockweise, Exe höchstens 1 GB |
| S10 | behoben, Git-Historie am 2026-12-28 bereinigt und das GitHub-Repo neu angelegt |
| S11 | behoben: Prüfung im Client und im Skript, Proxy abgeschaltet |
| S12 | behoben: Mitschnitte werden vor dem Schreiben bereinigt |
| S13 | Actions und `playwright` auf feste Versionen. Dev-Pakete am 2026-12-29 aktualisiert (Vite 8), von 23 Funden bleiben 7 (mittel) unter `electron-builder`, siehe `docs/backlog.md` |

Neu und bewusst hingenommen: Die Telemetrie-Passphrase geht an jedes Programm auf dem lokalen Port
(`docs/known-limitations.md`).

## In Ordnung

- **Hook:** läuft nur mit `input.keyboard`, schreibt und loggt keine Tasten, wird beim Beenden ausgehängt.
- **Tastenversand:** Der Main-Prozess prüft selbst Key-Namen, Anzahl und Dauer (`MAX_HOLD_MS`).
- **Electron:** `contextIsolation`, `sandbox` und `nodeIntegration: false` sind gesetzt; `preload.js` gibt kein rohes `ipcRenderer` frei.
- **Dateien:** Game.log und `actionmaps.xml` werden nur gelesen; ein kaputtes `deck-state.json` wird abgefangen.
- **Standard-Patterns:** kein exponentielles Backtracking; präparierte Zeilen mit 9.200 Zeichen brauchten etwa 1 ms.
- **Telemetrie:** Die App lässt nur Loopback-Adressen zu und überspringt `uec_balance`, auch in der Fixture.
- **Abhängigkeiten zur Laufzeit:** `npm audit --omit=dev` meldet 0 Funde (Electron siehe S6).
- **Repo:** `package-lock.json` eingecheckt, keine Tokens oder Schlüssel gefunden, Workflow nur mit Leserechten.

## Nachprüfung 2026-12-22: Schiffsdarstellung und Konverter

Geprüft: Änderungen seit `6c6de0e` (Widget, lokale Umrisse, `npm run ship:svg`, drei neue Dev-Pakete).

| Nr. | Schwere | Fund | Stand |
| --- | --- | --- | --- |
| S14 | mittel | Der Konverter las über `NodeIO.read()` jede `uri` aus Buffern und Bildern des Modells, auch `../`- und UNC-Pfade (SMB-Verbindung mit NTLM-Hash an einen fremden Host). | behoben: nur GLB mit eingebetteten Daten (`glbProblem`), gelesen per `readBinary`; Test `test/shipSecurity.test.mjs` |
| S15 | niedrig | Ein lokal gebautes Paket enthält die lokalen Logos und Schiffsumrisse. | dokumentiert (`docs/known-limitations.md`), `scripts/build.mjs` warnt |
| S16 | niedrig | `parseShipSvg` prüfte die Größe erst nach dem Parsen. | behoben: Texte über 1 Mio. Zeichen werden vorher abgelehnt; Test dazu |

In Ordnung: Pfaddaten gehen nur als React-Attribute in den DOM (nur Pfadbefehle und Zahlen erlaubt), kein
`innerHTML`, CSP unverändert. Neue Pakete (`@gltf-transform/core`/`extensions`, `meshoptimizer`, transitiv
`property-graph`, `ktx-parse`): MIT, ohne Install-Skripte, nur dev, nicht im Paket.

## Offen

- Löst eine auf das Deck-Fenster gezogene Datei eine Navigation aus? Nur unter Windows mit laufender App prüfbar.
- Können andere Spieler über Namen oder Kanäle präparierten Text in die Game.log bringen?
- Die Git-Historie wurde auf den Spielernamen durchsucht, nicht vollständig auf Geheimnisse.
