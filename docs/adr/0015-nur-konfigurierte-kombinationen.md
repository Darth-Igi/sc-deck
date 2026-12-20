# Der Main-Prozess sendet nur Kombinationen aus der Config

`send-hotkey` und `hold-keys` nehmen nur Tastenlisten an, die genau so in der geladenen `config.json`
stehen (`comboPolicy.js`). Windows-Tasten sind in der Config verboten. Ein übernommener Renderer könnte
sonst mit `Win+R` Programme starten.

Alternative: den Renderer nur Widget-IDs schicken lassen. Gleich sicher, aber ein größerer Umbau von
Store, Bridge und UI-Suiten.
