# Eigener Scancode-Sender über koffi statt nut.js

**Auslöser (realer Bug, vom Nutzer im Spiel gefunden):** Binds mit
**RightControl/RightAlt kamen im Spiel als LeftControl/LeftAlt an.**
Ursache: nut.js/libnut sendet `SendInput` mit Virtual-Key-Codes **ohne**
`KEYEVENTF_EXTENDEDKEY`. Auf Scancode-Ebene teilen sich RCtrl/RAlt aber
den Make-Code mit der linken Variante (0x1D/0x38) und unterscheiden sich
**nur** durch das Extended-Flag. SC liest Raw-Input/Scancodes → sieht
zwangsläufig links. (**RightShift war nie betroffen** – eigener Make-Code
0x36.) Mit nut.js allein nicht behebbar.

**Lösung:** `scancodeSender.js` ruft `SendInput` direkt mit
`KEYEVENTF_SCANCODE` + korrektem Extended-Flag auf, via **koffi**
(gewählt statt ffi-napi [unmaintained, bricht auf neuen Electrons] und
statt eigenem Native-Addon [bräuchte Compiler-Toolchain]). **Im Spiel
praxisverifiziert** – RCtrl/RAlt kommen korrekt an. Daraufhin in v2.9
nut.js komplett entfernt (eine native Dependency mit Build-Risiko
weniger).
