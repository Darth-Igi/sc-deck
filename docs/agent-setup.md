# Auftrag an Claude Code: Agenten-Setup für sc-deck

20\. Dez. 2026 · @Darth-Igi
   
## Kontext und Ziel

Richte das Repo so ein, dass Claude Code schneller, sicherer und mit weniger Kontextverbrauch daran arbeitet. Es geht um die Entwicklungsinfrastruktur, nicht um neue Funktionen der App.

Ausgangslage (Stand v2.23.0, letzter Commit 2026-12-03):

- Das Projektgedächtnis ist `Handover.md` mit rund 1.420 Zeilen. Regeln, Architektur, Status und Chronik stehen dort gemischt. Es gibt weder `CLAUDE.md` noch ein `.claude/`-Verzeichnis.
- 14 Node-Testdateien laufen als `&&`-Kette über ein selbstgebautes Mini-Framework (`test(name, fn)` plus `process.exitCode`). Aktuell sind 188 Unit-Tests grün, auch unter Linux.
- 6 Playwright-Suiten in Python (`npm run test:ui`) testen gegen `dist/` mit einer gemockten `window.scDeck`-Bridge.
- Es gibt kein CI (`.github/` fehlt). Laut Handover §10 waren drei UI-Suiten über mehrere Versionen unbemerkt rot.
- Die Doku läuft auseinander: Der README-Titel nennt v2.4, `package.json` steht bei 2.23.0. Der Testabschnitt der README ist veraltet, `src/component/DeckButton.jsx` wird nicht benutzt.
- Zielplattform ist Windows (koffi/SendInput, `python` statt `python3`). Electron-Runtime und der user32-Teil laufen nur dort.

## Arbeitsweise und Spielregeln

Arbeite die Phasen in der Reihenfolge dieses Dokuments ab und hol dir vor jeder Phase eine Freigabe. Der Nutzer arbeitet am liebsten so: erst Fragen, dann Vorschläge mit Begründung, dann gemeinsam festlegen.

1. Lies zuerst `Handover.md` §10 (Testing) und §13 (Hinweise für den nächsten Agenten) vollständig, den Rest bei Bedarf.
2. Vor jeder Phase: ein kurzer Plan, welche Dateien neu entstehen oder sich ändern. Dann auf ein OK warten.
3. Arbeite auf dem Branch `chore/agent-setup`, ein Commit pro Phase im Stil der bestehenden History. Kein Push, kein PR, kein Merge nach `main` ohne ausdrückliches OK.
4. Nach jeder Phase muss `npm test` grün sein. Bei Änderungen an UI oder Build zusätzlich `npm run build` und `npm run test:ui`.
5. Das Verhalten der App ändert sich nicht. Inhalte aus `Handover.md` werden verschoben, nie gelöscht, solange sie nicht an anderer Stelle stehen.
6. Die bestehenden Projektregeln gelten weiter (Key-Namen, Theme-Slots, Event-Schema; Details in Phase 1).
7. Nicht anfassen: die Nutzer-`config.json` und alle gitignorierten Dateien (`design-examples/`, `src/themes/assets/`, `recordings/`, `Game.log`, `actionmaps.xml`).
8. Was nur unter Windows läuft (Electron, koffi, `npm run dist`), benennst du und lässt es den Nutzer prüfen.

## Phase 1: CLAUDE.md

Lege im Repo-Root eine `CLAUDE.md` mit höchstens 100 Zeilen an. Sie wird in jeder Session geladen und enthält nur, was der Agent immer wissen muss. Sprache Deutsch wie `Handover.md`. Bettest du per `@`-Import große Dateien ein, werden sie ebenfalls immer geladen; verweise auf längere Doku deshalb nur als Pfad.

Inhalt:

1. Das Projekt in drei Sätzen plus Stack (Electron, React 18, Vite, Zustand, MUI, koffi, gRPC-Telemetrie).
2. Befehle: `npm run dev`, `npm test`, `npm run build`, `npm run test:ui` (unter Windows mit `PYTHONIOENCODING=utf-8`), `npm run dist:dir`, `npm run telemetry:record`.
3. Modulkarte mit einer Zeile pro Datei, getrennt nach Main und Renderer. Reine, Electron-freie Module als solche kennzeichnen.
4. Harte Regeln aus Handover §13:
   - `SCANCODES` in `scancodeSender.js` ist die einzige Quelle gültiger Key-Namen. Das nut-js-Namensschema bleibt (`Return` vs. `Enter` beachten). Ergänzungen nur mit Test in `test/scancode.test.js`.
   - Jedes Game.log-Event trägt `{ session, line }`. Der Parser erzeugt höchstens ein Event pro Zeile. Telemetrie hat ihren eigenen IPC-Kanal `telemetry-event`.
   - Ändert sich das Event-Schema, werden beide Seiten und beide Testebenen angepasst: `gamelog.js`/`gamelog.test.js` sowie `gameEvents.js`/`gameEvents.test.mjs`/`gamelog.render.test.py`.
   - Styling nur über Slots in `src/themes/default.js`, gelesen per `useShipTheme()` und `themeColor()`. Neue Slots bekommen als Default den bisherigen Wert; Farbslots kommen in `COLOR_SLOTS`/`NULLABLE_SLOTS` in `test/themes.test.mjs`. Pixelgleichheit prüfst du mit `test/screenshots.py`.
   - MUI: In `sx` bedeuten Zahlen ≤ 1 bei width/height Prozent. Pixel immer als String angeben (`"1px"`).
   - Neue Main-Module und ihre node\_modules gehören in `electron-builder.yml` und in die `required`-Liste von `scripts/build.mjs`.
   - UI-Suiten laden immer `test/fixtures/ui-config.json`, nie die Nutzer-`config.json`.
   - Telemetrie-Fixtures ohne `actor.state.uec_balance`.
   - Nach jeder Änderung am UI-Verhalten: `dist/` neu bauen und alle Playwright-Suiten laufen lassen.
5. Definition of Done: Tests grün und die betroffene Doku nachgezogen (welche Datei wofür zuständig ist, legt Phase 2 fest).
6. Verweise auf `docs/`, `CONTEXT.md` und die Statusdatei.

Falls der Skill `writing-for-agents` verfügbar ist, nutze ihn für Formulierung und Länge.

## Phase 2: Handover.md entschlacken

Teile `Handover.md` so auf, dass jede Information an genau einer Stelle steht und eine Session nur das lädt, was sie braucht.

| Abschnitt heute | Neues Ziel |
| --- | --- |
| §1–2 Ziel, Stack, Dateibaum | `docs/architecture.md` (Kurzfassung in `CLAUDE.md`) |
| §4–7 Entscheidungen zu main.js, Scancode, Game.log, Telemetrie, Themes | ein ADR pro Entscheidung in `docs/adr/NNNN-titel.md`, technische Details in `docs/<thema>.md` |
| §8 Interaktionsmodell | `docs/interaction-model.md` |
| §9 Bekannte Einschränkungen | `docs/known-limitations.md` |
| §10 Testing | `docs/testing.md`, Kurzfassung in `CLAUDE.md` |
| §11 Offene Schritte, §6d „Plan danach“ | GitHub Issues, alternativ `docs/backlog.md` (den Nutzer fragen) |
| §12 Gesprächsverlauf | `CHANGELOG.md` als Versionstabelle, der Rest nach `docs/history.md` |
| §13 Hinweise für den nächsten Agenten | `CLAUDE.md` |

Zusätzlich:

- Lege `CONTEXT.md` als Glossar an: Toggle, vermuteter Zustand, Instanz-ID, Master-Toggle (`requires`), `effects`, Annunciator, Telemetrie-Pfad, Ship-Theme und Präfix-Auflösung.
- `Handover.md` bleibt als kurze Statusdatei mit höchstens 80 Zeilen: aktueller Stand, laufende Arbeit, nächster Schritt, Verweise. Ob sie stattdessen ganz entfallen soll, fragst du den Nutzer.
- Zum Schluss prüft ein Subagent mit frischem Kontext, dass jede Aussage der alten Datei in der neuen Struktur auffindbar ist.

Falls verfügbar, helfen die Skills `domain-modeling` und `grill-with-docs` bei ADRs und Glossar.

## Phase 3: Tests auf node --test

Ersetze das Mini-Framework durch den eingebauten Node-Testrunner. Dann laufen alle Suiten, auch wenn eine fehlschlägt, und es kommt keine neue Abhängigkeit dazu.

1. In jeder Testdatei die eigene `test()`-Funktion samt Zähler durch `const { test } = require("node:test")` bzw. `import { test } from "node:test"` ersetzen. `assert` bleibt.
2. In `package.json` die `&&`-Kette ersetzen durch `"test": "node --test \"test/*.test.js\" \"test/*.test.mjs\""`. Globs im Testrunner brauchen Node 22 oder neuer; trage `"engines": { "node": ">=22" }` ein und prüfe die Node-Version des Nutzers.
3. `test/telemetry.test.js` startet einen lokalen gRPC-Server. Stelle sicher, dass er in einem `after`-Hook geschlossen wird, sonst hängt der Lauf.
4. Die Python-Suiten bleiben, wie sie sind. Ersetze aber die Kette in `test:ui` durch ein Skript `scripts/test-ui.mjs`: Es setzt `PYTHONIOENCODING=utf-8`, baut einmal, führt alle Suiten nacheinander aus (sie teilen sich Port 8123) und meldet am Ende alle Fehlschläge gesammelt.
5. Prüfung: Die Zahl der Tests bleibt gleich (aktuell 188). Ein absichtlich gebrochener Test lässt den Lauf rot enden, die übrigen Suiten laufen trotzdem durch. Den Test danach wieder reparieren.
6. Unter Windows muss das Quoting in `package.json` funktionieren. Bitte den Nutzer, `npm test` dort einmal auszuführen.

## Phase 4: CI mit GitHub Actions

Lege `.github/workflows/ci.yml` an. Der Workflow läuft bei jedem Push und Pull Request und hat drei Jobs:

| Job | Runner | Schritte |
| --- | --- | --- |
| `unit` | ubuntu-latest | checkout, setup-node 22 mit npm-Cache, `npm ci`, `npm test` |
| `ui` | ubuntu-latest | wie `unit`, dazu setup-python 3.12, `pip install playwright`, `python -m playwright install --with-deps chromium`, `npm run test:ui` |
| `windows-build` | windows-latest | `npm ci`, `npm test`, `npm run dist:dir` |

Hinweise:

- In `unit` und `ui` spart `ELECTRON_SKIP_BINARY_DOWNLOAD=1` den Download des Electron-Binaries.
- Die Hersteller-Logos sind gitignoriert. Der Build muss ohne sie durchlaufen, so wie in Handover §7 beschrieben.
- Setze in der README ein CI-Badge.
- Branch-Schutz mit Pflicht-Checks richtet der Nutzer selbst unter GitHub Settings → Branches ein. Beschreibe ihm die nötigen Klicks, ändere aber keine Repo-Einstellungen.

## Phase 5: Hooks

Lege `.claude/settings.json` an (wird eingecheckt; persönliche Einstellungen gehören in `.claude/settings.local.json`, die gitignoriert wird). Zwei Hooks und eine Freigabeliste:

1. **Stop-Hook** `.claude/hooks/check-tests.mjs`: Läuft, wenn der Agent fertig sein will. Gibt es laut `git status --porcelain` geänderte Code- oder Config-Dateien, führt er `npm test` aus. Schlägt das fehl, endet er mit Exit-Code 2 und schreibt die Fehler nach stderr; der Agent arbeitet dann weiter. Ist im JSON auf stdin `stop_hook_active` gesetzt, endet er mit 0, damit keine Schleife entsteht.
2. **PreToolUse-Hook für Bash** `.claude/hooks/git-guard.mjs`: Blockiert per Exit-Code 2 `git push`, `git reset --hard`, `git clean -f`, `git branch -D` und `rm -rf`. Falls der Skill `git-guardrails-claude-code` verfügbar ist, nutze ihn dafür.
3. **Freigaben** für häufige, harmlose Befehle, damit weniger Rückfragen kommen.

Grundgerüst:

```json
{
  "permissions": {
    "allow": ["Bash(npm test)", "Bash(npm run build)", "Bash(npm run test:ui)",
              "Bash(git status)", "Bash(git diff:*)", "Bash(git log:*)"]
  },
  "hooks": {
    "Stop": [{ "hooks": [{ "type": "command", "command": "node .claude/hooks/check-tests.mjs" }] }],
    "PreToolUse": [{ "matcher": "Bash",
      "hooks": [{ "type": "command", "command": "node .claude/hooks/git-guard.mjs" }] }]
  }
}
```

Prüfe das aktuelle Hook-Format in der Claude-Code-Doku, bevor du es übernimmst. Teste beide Hooks: Ein absichtlich roter Test muss den Agenten am Aufhören hindern, `git push` muss blockiert werden. Der Nutzer prüft das zusätzlich unter Windows.

## Phase 6: Projekt-Skills

Lege vier Skills unter `.claude/skills/<name>/SKILL.md` an. Jeder hat Frontmatter mit `name` und einer `description`, die klar sagt, wann er greift. Halte jede SKILL.md knapp und verweise für Details auf `docs/`.

### sc-patch-drift

Auslöser: ein neuer Star-Citizen-Patch, oder Schiffserkennung, Telemetrie bzw. Eingaben funktionieren plötzlich nicht mehr.

1. Eine aktuelle `Game.log` vom Nutzer anfordern. Nach `joined channel`, `ClearDriver` und `SetVehicleSpawningInformations` suchen und mit `DEFAULT_PATTERNS` in `gamelog.js` vergleichen.
2. Zuerst einen Override über `gamelog.patterns` in der Config prüfen. Den Code nur ändern, wenn sich die Struktur geändert hat. Neue echte Logzeilen kommen als Testfall in `test/gamelog.test.js`, mit ersetztem Spielernamen.
3. Telemetrie: Der Nutzer führt unter Windows `npm run telemetry:record` aus. Das neue Schema mit `test/fixtures/telemetry/schema-*.desc` vergleichen. Neue Fixtures ohne `actor.state.uec_balance`.
4. actionmaps: Die neue `actionmaps.xml` mit `test/fixtures/actionmaps-*.xml` und den Defaults in `actionmaps.js` vergleichen.
5. Tests laufen lassen, `CHANGELOG.md` und die betroffene Doku nachziehen.

### new-ship-theme

1. Den Klassennamen bzw. Präfix aus einer echten Game.log oder Telemetrie belegen.
2. Referenzbilder in `design-examples/<Klasse>_NN.jpg` ansehen (vom Nutzer, gitignoriert).
3. Theme in `src/themes/manufacturers/` oder `src/themes/ships/` anlegen und in `registry.js` eintragen (der längste Präfix gewinnt).
4. Nur bestehende Slots nutzen. Neue Slots mit dem bisherigen Wert als Default und in `test/themes.test.mjs` eintragen.
5. Logos liegen optional als `src/themes/assets/<Präfix>.svg` und werden nie committet (Marken von CIG).
6. Mit `python test/screenshots.py <dir> <Klasse>` vorher/nachher aufnehmen. Der Default-Look muss pixelgleich bleiben.

### new-widget

Checkliste für einen neuen Widget-Typ oder ein neues Widget-Feld:

- `configValidation.js` plus Tests in `test/configValidation.test.js`
- die Logik als reines Modul plus `.test.mjs`, Anbindung in `src/store.js`
- die Komponente in `src/component/`, Verteilung in `Panel.jsx`
- das Interaktionsmodell aus `docs/interaction-model.md` (pointerup statt pointerdown, Tap-oder-Hold)
- `test/fixtures/ui-config.json` erweitern und eine Playwright-Suite anpassen oder neu anlegen
- den Schema-Abschnitt in der README

### release

1. Version in `package.json` anheben, Eintrag in `CHANGELOG.md`, Statusdatei aktualisieren.
2. Prüfen, ob neue Main-Module in `electron-builder.yml` und in der `required`-Liste von `scripts/build.mjs` stehen.
3. `npm test` und `npm run test:ui`. Den Build mit `npm run dist` führt der Nutzer unter Windows aus.
4. Commit im Stil `vX.Y.Z: …`. Ein Tag nur nach OK.

Probiere jeden Skill einmal aus: einmal über eine passende Anfrage, einmal per `/name`.

## Phase 7: Subagenten

Lege zwei Subagenten unter `.claude/agents/<name>.md` an. Beide lesen nur und schicken ein kurzes Ergebnis zurück, damit lange Ausgaben nicht im Hauptkontext landen.

| Agent | Aufgabe | Tools | Rückgabe |
| --- | --- | --- | --- |
| `verifier` | führt je nach Änderung `npm test`, `npm run build` und `npm run test:ui` aus | Bash, Read, Grep, Glob | nur Fehlschläge mit Datei, Zeile und vermuteter Ursache; bei Erfolg eine Zeile |
| `log-analyst` | beantwortet eine konkrete Frage zu `Game.log`, Telemetrie-Mitschnitten oder `actionmaps.xml` | Read, Grep, Glob, Bash | höchstens 30 Zeilen mit Beispielzeilen, Spielername und aUEC-Stand entfernt |

Grundgerüst für den `verifier`:

```markdown
---
name: verifier
description: Führt nach Codeänderungen die passenden Tests aus und meldet nur Fehlschläge. Nutzen, bevor eine Aufgabe als fertig gilt.
tools: Bash, Read, Grep, Glob
model: haiku
---
Du änderst keine Dateien. ...
```

Prüfe das aktuelle Frontmatter-Format in der Claude-Code-Doku. Für Code-Reviews braucht es keinen eigenen Agenten: Falls verfügbar, deckt der Skill `code-review` das ab und prüft gegen die Regeln aus `CLAUDE.md`.

## Phase 8: Doku-Drift beheben

Bringe README und Repo-Inhalt auf den aktuellen Stand, ohne die App zu verändern.

- Den README-Titel versionsfrei machen („SC Deck – …“), damit er nicht wieder veraltet. Die Version steht nur in `package.json` und `CHANGELOG.md`.
- Den Testabschnitt der README auf alle Unit- und UI-Suiten aktualisieren und auf `docs/testing.md` verweisen.
- „Next steps“ aus der README in Issues bzw. den Backlog übernehmen.
- `src/component/DeckButton.jsx`: per Suche prüfen, ob die Datei irgendwo importiert wird. Wenn nicht, die Löschung vorschlagen und erst nach OK löschen.
- `.idea/` ist eingecheckt. Frage den Nutzer, ob der Ordner ganz ignoriert werden soll.

## Phase 9: Security-Review und unabhängige Tests

Ergänze zwei Subagenten, deren Wert in ihrer Unabhängigkeit liegt: einen Security-Prüfer und einen Test-Autor, der die Implementierung nicht kennt. Für Architekturfragen kommt eine Regel in `CLAUDE.md`, kein eigener Agent.

### security-reviewer

Lege `.claude/agents/security-reviewer.md` an. Tools: Read, Grep, Glob, Bash (nur lesend, etwa für `npm audit` und `git diff`). Der Agent ändert keine Dateien. Er meldet jeden Fund mit Schwere (hoch, mittel, niedrig), Datei und Zeile sowie einem konkreten Vorschlag zur Behebung.

Einsatz: zuerst einmal als Baseline-Prüfung des ganzen Repos. Das Ergebnis kommt nach `docs/security-review-2026-12.md`, die Funde werden Issues. Danach läuft er bei jeder Änderung an den Dateien aus der Checkliste.

Checkliste:

1. **Tastatur-Hook** (`inputHook.js`, `inputHookWorker.js`): Tastendrücke werden nur im Speicher ausgewertet und nie geschrieben, geloggt oder mehr als nötig per IPC weitergereicht. Der Hook ist nur aktiv, wenn `input.keyboard` an ist, und wird beim Beenden sauber ausgehängt. Prüfen, was die Debug-Anzeige (`input.debug`) zeigt, wenn außerhalb des Spiels getippt wird, etwa ein Passwort.
2. **Tastenversand** (`scancodeSender.js`, IPC `sendHotkey`): Der Main-Prozess prüft selbst, dass nur Keys aus `SCANCODES` kommen und `holdMs` begrenzt ist (laut README höchstens 5000), nicht nur der Renderer.
3. **Electron**: `contextIsolation`, `sandbox` und `nodeIntegration: false` sind gesetzt und bleiben so. `preload.js` gibt nur die nötigen Funktionen frei. Bisher fehlen eine Sperre gegen Navigation und neue Fenster (`will-navigate`, `setWindowOpenHandler`) und eine Content-Security-Policy in `src/index.html`.
4. **Dateizugriffe**: Pfade aus der Config (`gamelog.path`, `input.actionmaps`) werden nur gelesen. Regex-Overrides aus `gamelog.patterns` können katastrophales Backtracking auslösen; Validierung oder Begrenzung prüfen. Ein kaputtes `deck-state.json` darf die App nicht abstürzen lassen.
5. **Telemetrie** (`telemetry.js`): `createInsecure()` ist nur gegen localhost vertretbar. Prüfen, woher die Adresse kommt, und dass `uec_balance` in keinem Log und keiner Fixture landet.
6. **Abhängigkeiten**: `npm audit --omit=dev` auswerten. Electron 31 ist aus dem Support; den Upgrade-Pfad als Issue vorschlagen (das Upgrade selbst bleibt ein Nicht-Ziel).
7. **Repo**: `package-lock.json` ist eingecheckt, und per `git grep` sind keine Tokens oder Schlüssel im Repo.

Im CI-Workflow aus Phase 4 kommt ein vierter Job `audit` dazu: `npm audit --omit=dev --audit-level=high`. Er läuft zunächst mit `continue-on-error: true`, bis die Baseline geklärt ist.

### test-author

Lege `.claude/agents/test-author.md` an. Tools: Read, Grep, Glob, Write, Edit, Bash. Der Agent liest die Spec bzw. das Issue, `CONTEXT.md`, `docs/`, die bestehenden Tests und nur die öffentlichen Exporte des betroffenen Moduls, nicht dessen Implementierung. Er schreibt Tests nach `test/`, die vor der Implementierung rot sind.

Ablauf bei neuen Funktionen:

1. Der Hauptagent übergibt die Spec, der `test-author` schreibt die Tests.
2. Der Hauptagent implementiert, bis die Tests grün sind. Tests ändert er nur nach Rückfrage beim Nutzer.
3. Der `verifier` bestätigt.

„Nicht kennen“ ist eine Anweisung, keine technische Sperre. Schreib den Ablauf deshalb auch in `CLAUDE.md` und nimm ihn als Schritt in den Skill `new-widget` auf. Falls verfügbar, passt der Skill `tdd` dazu.

### Architektur bei größeren Vorhaben

Nimm in `CLAUDE.md` diese Regel auf: Vorhaben, die mehrere Module oder mehr als eine Session betreffen (etwa der Telemetrie-Plan aus Handover §6d), beginnen mit dem eingebauten `Plan`-Agenten oder, falls verfügbar, mit `wayfinder` bzw. `grill-with-docs`. Jede Entscheidung daraus wird ein ADR.

## Abnahmekriterien und Nicht-Ziele

Der Auftrag ist erledigt, wenn alle Punkte erfüllt sind und der Nutzer die Windows-Prüfungen bestätigt hat.

- [ ] `CLAUDE.md` hat höchstens 100 Zeilen und enthält alle Regeln aus Handover §13 sowie die Regeln zu Test-Autor und Architektur aus Phase 9.
- [ ] Jede Aussage der alten `Handover.md` ist in der neuen Struktur auffindbar; die Statusdatei hat höchstens 80 Zeilen.
- [ ] `npm test` läuft über `node --test` mit unverändert vielen Tests und ist grün.
- [ ] `npm run test:ui` führt alle Suiten aus und sammelt die Fehlschläge.
- [ ] Der CI-Workflow läuft mit allen vier Jobs auf dem Branch; `unit`, `ui` und `windows-build` sind grün.
- [ ] Stop-Hook und Git-Guard sind getestet.
- [ ] Vier Skills und vier Subagenten (`verifier`, `log-analyst`, `security-reviewer`, `test-author`) sind angelegt und je einmal ausprobiert.
- [ ] Die Security-Baseline liegt in `docs/security-review-2026-12.md`, die Funde sind als Issues angelegt.
- [ ] Die README ist aktuell.

Nicht Teil dieses Auftrags:

- neue Funktionen oder Verhaltensänderungen der App
- Refactorings von `main.js`, `store.js` oder `gamelog.js` (das kommt später als eigener Auftrag, z. B. mit dem Skill `improve-codebase-architecture`)
- Upgrades von Abhängigkeiten wie React, MUI oder Electron
- Änderungen an der Nutzer-`config.json` oder an den GitHub-Einstellungen
