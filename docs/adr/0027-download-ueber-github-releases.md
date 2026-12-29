# Der Download entsteht auf GitHub und bleibt bis zur Freigabe ein Entwurf

Andere Spieler bekommen Installer und portable `.exe` über GitHub Releases. Gebaut wird nicht auf dem PC des Nutzers, sondern
im Workflow `release.yml`, ausgelöst durch einen Tag `vX.Y.Z`. Logos und Schiffsumrisse sind gitignoriert und liegen dort nicht
vor; `scripts/build.mjs --public` bricht zusätzlich ab, falls doch welche da sind (docs/adr/0018).

- Der Workflow legt nur einen **Entwurf** an. Der Nutzer testet die Dateien und gibt sie frei.
- Bauen und Veröffentlichen sind getrennte Jobs. Schreibrechte hat nur der zweite, und der führt keinen Code aus npm-Paketen aus.
- **Lizenz: MIT** (Nutzer, 2026-12-29). Die Lizenztexte der mitgelieferten Pakete liegen als `THIRD-PARTY-LICENSES.txt` neben der `.exe`.
- **Nicht signiert:** Ein Zertifikat kostet laufend Geld, SmartScreen warnt deshalb beim ersten Start. README und Release-Text erklären es.
- **Kein automatisches Update:** Die App bräuchte dafür Netzzugriff, den sie bisher nicht hat.

Alternativen: lokal bauen und hochladen (Logos und Umrisse kämen leicht aus Versehen mit); nur Quellcode anbieten (zu hohe Hürde).
