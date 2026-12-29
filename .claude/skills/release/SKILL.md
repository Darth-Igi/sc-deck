---
name: release
description: Neue Version von SC Deck vorbereiten. Nutzen, wenn eine Version angehoben, ein Release oder ein Versions-Commit (vX.Y.Z) gemacht werden soll.
---

# Release

1. **Umfang klären:** Commits seit der letzten Version lesen (`git log`) und die neue Nummer
   vorschlagen: neue Funktion → Minor, Korrektur → Patch. Vom Nutzer bestätigen lassen.
2. **Version anheben:** `npm version X.Y.Z --no-git-tag-version` ändert `package.json` und
   `package-lock.json` zusammen.
3. **Doku:** eine Zeile oben in die Tabelle von `CHANGELOG.md`, Stand und offene Praxistests in
   `Handover.md`, Hintergründe bei Bedarf in `docs/history.md`.
4. **Paketliste:** Jedes `require` eines eigenen Moduls in `main.js`, `main/` und den davon geladenen Dateien
   muss in `files` von `electron-builder.yml` und in `required` von `scripts/build.mjs` stehen,
   neue Laufzeit-Abhängigkeiten auch im node_modules-Filter. Ein fehlendes Modul fällt erst in
   der gepackten App auf.
5. **Prüfen**, denn die volle Prüfung läuft nur hier, nicht nach jedem Schritt: Subagent `verifier` mit dem Auftrag,
   `npm test` und `npm run test:ui` auszuführen. Haben sich seit der letzten Version Main-Module, `preload.js`,
   `src/index.html`, CI oder Abhängigkeiten geändert, auch `security-reviewer`; bei Theme-Änderungen der
   Pixelvergleich mit `test/screenshots.py`.
6. **Commit** im Stil `vX.Y.Z: kurze englische Zusammenfassung`, nach OK des Nutzers. Den Tag
   setzt und pusht der Nutzer nach dem Merge, er startet den Download-Build (`docs/development.md`).
7. **Übergabe:** Der Nutzer führt `npm run dist` unter Windows aus, startet die App aus `release/`
   und pusht selbst. `npm run dist` löscht vorher `dist/` und `release/`; darauf hinweisen.

Fertig, wenn der Commit steht und die Übergabe mit den offenen Praxistests genannt ist.
