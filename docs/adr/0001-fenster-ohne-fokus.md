# Das Deck-Fenster nimmt keinen Fokus an

**Fenster ist `focusable: false`**: Ein Tap auf das Deck darf dem Spiel
nicht den OS-Fokus wegnehmen (sonst gehen gesendete Tasten ans eigene,
unsichtbare Fenster statt ins Spiel – realer Bug, so gefunden und
gefixt). Nebenwirkung: kein Alt+F4 → globaler Shortcut **Ctrl+Alt+Q**
sowie Quit-Button in der UI (Long-Press-gesichert).
