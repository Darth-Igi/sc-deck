# Ship-Themes liegen im Code, der längste Präfix gewinnt

Themes stehen in `src/themes/` und nicht in `config.json` (Nutzerentscheidung, v2.10).
Sie werden über Präfixe des Klassennamens aufgelöst. Hersteller-Themes sind damit
einfach der kürzeste Präfix und brauchen keine Sonderlogik; ein abweichendes Cockpit
bekommt ein Modell-Theme obendrauf.
