# Tastatur-Hook läuft in einem eigenen Worker-Thread

`WH_KEYBOARD_LL` läuft im Worker statt im Electron-Main-Thread.
Grund: Windows ruft den Hook für jeden
Tastendruck systemweit auf dem installierenden Thread auf – ein
beschäftigter Electron-Main-Thread würde die Tastatur überall verzögern,
und Windows entfernt den Hook still nach `LowLevelHooksTimeout`.
