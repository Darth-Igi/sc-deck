# Der Editor baut das Deck in Spalten um und speichert sofort

Stufe 2 des Editors (docs/adr/0025) legt Widgets, Panels und Seiten an und verschiebt sie. Vorschau ist das Deck
selbst: Jede Änderung am Aufbau wird sofort gespeichert, Undo nimmt sie zurück, und das Deck blättert zur Seite, die im
Editor gewählt ist. Texte und Felder brauchen weiter „Save“.

- **Keine leeren Panels und Seiten.** Ein Panel oder eine Seite entsteht mit dem ersten Widget und verschwindet mit dem
  letzten. So bleibt die Config nach jedem Schritt gültig, ohne die Regeln von `validateConfig` zu lockern.
- **Panels liegen in Spalten.** Der Editor nennt Spalte und Platz darin, `configEdit.js` setzt daraus `stack`. Mit rohen
  `stack`-Werten würde ein verschobenes Panel seine Nachbarn unter eine fremde Spalte ziehen.
- **IDs vergibt der Main-Prozess**, fortlaufend je Art. Doppelte Panel- und Seiten-IDs waren bisher erlaubt; sie werden
  nur gemeldet und beim nächsten Speichern umbenannt. Ein Fehler hätte alte Configs unbrauchbar gemacht.
- **Ziehen stapelt nicht.** Ein gezogenes Panel wird eine eigene Spalte neben der des Ziels, in seiner eigenen Spalte
  wechselt es den Platz. Stapeln bleibt beim Knopf: Eine dritte Zone am schmalen Eintrag wäre kaum zu treffen.
  Gezogen wird mit HTML5 ohne zusätzliche Abhängigkeit, die Knöpfe bleiben für Touch und Tastatur.
- **Nicht dabei:** `annunciators`, `autoPage` und `effects` bleiben JSON. Der Editor entfernt dort nur Verweise auf
  Gelöschtes.

Alternativen: ein Entwurf des ganzen Layouts mit einem „Save“ am Ende (braucht eine eigene Vorschau, weil das Deck ihn
nicht zeigt); leere Panels erlauben (dann müssten Deck, Prüfung und alte App-Versionen damit umgehen).
