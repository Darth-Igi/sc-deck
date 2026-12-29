# Entwicklung

Setup, Build und Paket. Tests und CI: `docs/testing.md`, Aufbau des Codes: `docs/architecture.md`.

## Setup

Node ≥ 22 (empfohlen: 24 LTS). Die App läuft nur unter Windows, Unit-Tests und UI-Suiten auch unter Linux.

```bash
npm install
npm run dev     # Entwicklung mit Hot-Reload, liest die config.json im Projektordner
npm start       # baut den Renderer und startet die App
npm test        # Unit-Tests
npm run test:ui # UI-Suiten (Python, `pip install playwright`, `python -m playwright install chromium`)
```

## Paket bauen

```bash
npm run dist            # Tests, Renderer, Installer und portable .exe
npm run dist:portable   # nur die portable .exe
npm run dist:installer  # nur der Installer (NSIS)
npm run dist:dir        # nur release/win-unpacked, ohne Tests
```

Der Build löscht vorher `dist/` und `release/`. Das Ergebnis liegt in `release/`:

| Datei | Zweck |
| --- | --- |
| `sc-deck-<version>-portable.exe` | läuft ohne Installation |
| `sc-deck-<version>-setup.exe` | Installer mit Verknüpfungen und Deinstallation |
| `win-unpacked/SC Deck.exe` | entpackt, zur Fehlersuche |

- Ablauf in `scripts/build.mjs` (`--skip-tests`, `--skip-clean`, `--help`), Paketoptionen in `electron-builder.yml`.
- **koffi** bleibt außerhalb von `app.asar`: Eine `.node`-Datei lässt sich nicht aus dem Archiv laden, die App würde
  starten, aber nie eine Taste senden.
- Aus `node_modules` kommt nur mit, was der Main-Prozess zur Laufzeit braucht (koffi, gRPC, protobufjs). Den Renderer bündelt Vite.
- **Lokale Logos und Schiffsumrisse** landen im Paket. So ein Paket ist nur für den eigenen Gebrauch
  (`docs/known-limitations.md`, docs/adr/0018).
- **`--public`** (`npm run dist -- --public`) bricht ab, wenn solche Dateien da sind. So baut der Release-Workflow.
- **Lizenztexte** aller Laufzeit-Pakete sammelt der Build in `THIRD-PARTY-LICENSES.txt` neben der `.exe`.
- **Icon:** `build/icon.ico` (256×256) ablegen, sonst gilt das Electron-Icon.
- **`tar`** ist in `package.json` per `overrides` auf Version 8 gehoben, weil electron-builder noch 7 verlangt, die
  Lücken aber erst in 8 geschlossen sind. Der Eintrag kann weg, sobald electron-builder selbst `tar` ≥ 8 nutzt.

## Download veröffentlichen (docs/adr/0027)

1. Version auf `main`, CI grün. Dann `git tag vX.Y.Z` auf dem Merge-Commit und `git push origin vX.Y.Z` (macht der Nutzer).
2. `.github/workflows/release.yml` prüft Tag, Version, Changelog und ob der Commit auf `main` liegt, baut mit Unit-Tests und legt einen Entwurf an.
3. Dateien aus dem Entwurf herunterladen und testen, dann auf GitHub „Publish release“.

Stimmt etwas nicht: Entwurf und Tag löschen, korrigieren, neue Version. Einen veröffentlichten Tag nicht verschieben.
