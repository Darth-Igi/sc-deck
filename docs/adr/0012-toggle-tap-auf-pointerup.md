# Toggles lösen beim Loslassen aus

Seit v2.9 feuert ein Toggle-Tap auf pointerup statt pointerdown. Das kostet etwas
Latenz, aber nur so lässt sich der Tap vom Halten unterscheiden, das den vermuteten
Zustand ohne Tastenversand korrigiert. Buttons ohne `hold` feuern weiter auf pointerdown.
