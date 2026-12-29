# SC Deck

[![CI](https://github.com/Darth-Igi/sc-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Darth-Igi/sc-deck/actions/workflows/ci.yml)

**A touch cockpit for Star Citizen.** SC Deck turns the CORSAIR XENEON EDGE (2560×720) into an extra ship panel: buttons and
switches you can tap, and displays that show what your ship is really doing.

## The goal

The deck should feel like part of the cockpit, not like a macro pad. You see at a glance whether the gear is down or the
shields hold, reach important functions without remembering a key, and the look follows the ship you sit in.

## What it does

- **Controls:** buttons, toggles, multi-state switches and a boost button. They run a game action or send a key combination.
- **Live ship state:** toggles, gauges, warning lamps, shields, hull and quantum drive show the values the game reports.
- **Fits your ship:** colors and shapes change with the manufacturer: Aegis, Anvil, Crusader, Drake, Kruger, MISC, Origin
  and RSI. Other ships use the default look.
- **Remembers your ships:** each ship gets its switch positions back when you sit down again.
- **Follows you:** the deck can open the matching page by itself, for example when you switch to mining mode.
- **Stays out of the way:** a tap never takes the focus away from the game. While you are not seated, ship controls are locked.
- **Yours to change:** a built-in [editor](#the-editor), and your own [ship outlines and logos](#customizing-the-look).

## Getting started

You need Windows 11, Star Citizen 5.0 or newer with the English client, and a XENEON EDGE. Without one, the deck opens on
your second monitor.

**[Download the latest version](https://github.com/Darth-Igi/sc-deck/releases/latest)** and choose one of the two files:

- `…-portable.exe` runs without installation.
- `…-setup.exe` installs the app with shortcuts and an uninstaller.

The app is not signed, so Windows SmartScreen warns you at the first start. Choose "More info", then "Run anyway". To update,
download the new version; there is no automatic update.

**Connect it to the game:**

1. In the game options under "Comms, FOIP, VR & Head Tracking", set **Game Telemetry** and **Game Telemetry Actions** to Yes.
   Leave "Local Services Access" on "Local Only".
2. Start SC Deck and hold **⚙** on the deck to open the settings.
3. Enter the telemetry passphrase shown next to that game option. If the game is not in the default folder, also select your
   `Game.log`; it is in the `LIVE` folder of Star Citizen.

**Good to know:**

- Without telemetry the ship controls stay locked, and a warning bar tells you why.
- If a switch without live data shows the wrong state, hold it to correct it. Nothing is sent to the game.
- To quit, press **Ctrl+Alt+Q** or hold **⏻** on the deck.
- A few buttons, such as boost, countermeasures and power levels, press the game's default keys. If you use other keys in the
  game, change them in the editor. ESP needs a key in the game: bind it to `Ctrl+E` or enter yours in the editor.
- Keys do not arrive? Then the game or its launcher probably runs as administrator. Start both without administrator rights.
  Only if that is not possible, run SC Deck as administrator too.

## The editor

Make the deck your own without touching a file: hold **⚙**, then choose **Edit deck…**. The deck itself is the preview and
shows the page you are working on.

- **Change a widget:** label, color, keys or game action. Record a key combination by pressing it, or search the list of
  game actions.
- **Rearrange:** drag widgets, panels and pages in the list, or use the move buttons.
- **Add and remove:** create widgets, panels and pages, or delete what you do not need.
- **Go further with "More options":** long press, counters, two halves like SCM/NAV, width, or a switch that only works while
  another one is on.

Moving, adding and deleting take effect at once; everything else when you press **Save**. **Undo** takes back up to 50 steps.
The editor keeps a backup of your configuration, and **Reset to default…** brings back the original deck. App updates leave
your own deck alone.

A few details are only available in the configuration file, see the [config.json reference](docs/config.md).

## Customizing the look

You can add your own ship outlines and manufacturer logos as SVG files. They become part of the app when it is built, so for
this you build it yourself:

1. Install [Node.js](https://nodejs.org) 22 or newer and get the source code of SC Deck.
2. Run `npm install` in its folder.
3. Add your files as described below.
4. Run `npm run dist`. The folder `release/` then holds your own version. Repeat this step after every change.

### File names

The name decides which ships a file is for: manufacturer code, then the model, joined by underscores. The most specific name
wins, and one file can serve a whole family:

| File name | Used for |
| --- | --- |
| `AEGS.svg` | every Aegis ship |
| `AEGS_Gladius.svg` | the Gladius and its variants |
| `AEGS_Gladius_Valiant.svg` | only the Gladius Valiant |

Codes: `AEGS` Aegis, `ANVL` Anvil, `ARGO` Argo, `BANU` Banu, `CNOU` Consolidated Outland, `CRUS` Crusader, `DRAK` Drake,
`ESPR` Esperia, `GAMA` Gatac, `GRIN` Greycat, `KRIG` Kruger, `MISC` MISC, `MRAI` Mirai, `ORIG` Origin, `RSI` RSI, `TMBL`
Tumbril, `VNCL` Vanduul, `XNAA` Aopoa.

### Ship outlines

The shield display shows your ship from above. Without a file of your own it uses a simple built-in shape.

Put outlines into `src/ships/assets/`. Each one is an SVG with the nose pointing up:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120">
  <path class="hull" d="M50 0 L96 100 L56 120 L44 120 L4 100 Z"/>
  <path class="detail" d="M50 14 L50 104"/>
</svg>
```

- `hull` is the outline and is required. It also fills up to show the hull health.
- `detail` is optional, for panel lines.
- A `viewBox` is required, and `transform` is not supported. In Inkscape, apply all transformations and save as plain SVG.

**From a 3D model:** the converter draws the outline and panel lines from any GLB file:

```bash
npm run ship:svg -- path/to/model.glb AEGS_Gladius
```

If the ship points the wrong way, add `--nose +z` (or `-x`, `+x`). If the drawing is too busy, lower the number of lines, for
example `--lines 300`.

### Logos

Put logos into `src/themes/assets/`, for example `DRAK.svg`. The logo appears as a faint watermark in every panel, in the
color of the ship theme. Use an SVG with a transparent background, because only its shape is shown.

### Please keep in mind

The repository contains no logos and no outlines taken from the game; the rights to them belong to their owners. If you build
the app with such files, keep that build to yourself.

---

SC Deck is an unofficial fan project and is not affiliated with Cloud Imperium Games or CORSAIR. The code is available under
the [MIT License](LICENSE).

More: [configuration reference](docs/config.md) · [changelog](CHANGELOG.md) and [developer notes](docs/development.md) (in German)
