# Das Deck liest keine Tastatur mit

Der globale Tastatur-Hook (v2.15, docs/adr/0005) ist entfernt. Er sah jede Taste im System, auch
Passwörter in anderen Programmen, und lief gerade dann, wenn das Spiel nicht lief. Alle Toggles, die
er abglich, haben inzwischen eine Telemetrie-Bindung.

Alternative: nur bekannte Belegungen weiterreichen. Verworfen, weil der Hook selbst bliebe und kaum
noch etwas beiträgt. Folge: Ohne Telemetrie führt nur noch der Joystick die vermuteten Zustände nach.
