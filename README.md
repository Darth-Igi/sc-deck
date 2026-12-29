# SC Deck – Cockpit panels + Game.log tracking

[![CI](https://github.com/Darth-Igi/sc-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/Darth-Igi/sc-deck/actions/workflows/ci.yml)

Custom touch control surface for the CORSAIR XENEON EDGE. Sends key
combinations to the system (e.g. for Star Citizen) from a freely
configurable, ship-HUD-style interface.

## Setup

Needs Node 22 or newer. The app itself runs on Windows only.

```bash
npm install
npm run dev     # development with hot reload
npm start       # builds + launches the finished app
npm test        # unit tests
```

## Production build (standalone .exe)

```bash
npm run dist            # tests + renderer + installer AND portable .exe
npm run dist:portable   # only the standalone .exe
npm run dist:installer  # only the NSIS setup
npm run dist:dir        # only release/win-unpacked (fast smoke test)
```

Everything lands in `release/`:

| Artifact | Purpose |
| --- | --- |
| `sc-deck-<version>-portable.exe` | standalone, no installation - copy and run |
| `sc-deck-<version>-setup.exe` | installer with start menu/desktop shortcut and uninstaller |
| `win-unpacked/SC Deck.exe` | unpacked build for debugging |

The build pipeline lives in `scripts/build.mjs` (`--skip-tests`,
`--skip-clean`, `--help`), the packaging options in `electron-builder.yml`.
Node/npm are only needed to build - the artifacts ship their own Electron
runtime and the koffi prebuild.

Two details the config takes care of, both silent failures otherwise:
koffi stays outside `app.asar` (a `.node` cannot be loaded from an archive,
so the app would start but never send a key), and everything except koffi
is stripped from `node_modules` - the renderer is already bundled by Vite,
which takes `app.asar` from 50 MB down to ~0.3 MB.

For a custom application icon, drop a 256x256 `build/icon.ico` into the
project - electron-builder picks it up automatically, otherwise the default
Electron icon is used.

## Quitting the app

The window is deliberately non-focusable (so taps never steal focus from
the game), which means Alt+F4 does not work. Instead:

- **Ctrl+Alt+Q** (global shortcut, works even while the game has focus), or
- the red **⏻** button in the top right corner of the touchscreen.

## Where does the config live?

- **Development** (`npm run dev` / `npm start`): the `config.json` **in the
  project folder** is read directly. Nothing is copied to AppData.
- **Packaged app** (.exe): the bundled config is copied to
  `%APPDATA%/sc-deck/config.json` (Electron `userData`) and read from there -
  the install directory is read-only after packaging. An app update replaces
  the copy as long as you have not edited it; an edited one is kept.

**Personal settings** - Game.log path, player name and the telemetry
passphrase - are not part of `config.json`. Hold **⚙** on the deck to open the
settings window. They are stored in `%APPDATA%/sc-deck/settings.json`, the
passphrase encrypted for your Windows user.

**Editor**: hold **⚙**, then **Edit deck…**. Change the label, color, keys or
game action of a widget, or delete it - no JSON needed, the deck follows as
soon as you save. The editor keeps a backup next to `config.json`, can undo
your changes and reset the deck to the default of the app version (packaged app
only). Select a panel or page by its title to rename, move or delete it; the
deck pages along. Or drag widgets, panels and pages in the list with the mouse
(not while searching). "Add widget" and "Add page" create new ones, a panel or page
starts with its first widget. "More options" holds the further widget fields below.
"Only on together with" (`requires`) exists for toggles only.
Only `gap`, `spread`, `rows` and the sections `annunciators`, `autoPage` and
`effects` still need the file itself.

**Config hot reload**: the active config file is watched. Just save - the
UI reloads immediately, keeping the current page and all toggle states. If
the file is broken, the error screen appears; it disappears again
automatically once you fix and save.

**Remembered ship states**: with Game.log tracking enabled, the toggle
states per ship are saved to `%APPDATA%/sc-deck/deck-state.json` (dev and
packaged alike) and restored after an app restart - as long as the game
session is the same. After a game restart the file is ignored (every ship is
stowed then anyway). Deleting it is harmless.

Note: if an earlier version already created a copy under
`%APPDATA%\Roaming\sc-deck\config.json`, you can delete it - it is no
longer used in development mode.

## Config schema: pages -> panels -> widgets

```json
{
  "pages": [
    {
      "id": "weapons",
      "title": "WEAPONS",
      "panels": [
        {
          "id": "safeties",
          "title": "SAFETIES",
          "columns": 3,
          "widgets": [
            { "type": "toggle", "id": "wpn", "label": "WPN", "keys": ["F5"], "initial": true },
            { "type": "button", "id": "sel", "label": "SEL", "keys": ["G"] }
          ]
        }
      ]
    }
  ]
}
```

Widget types (`type`), each with `id`, `label` and `keys` (names from
`SCANCODES` in `scancodeSender.js`, e.g. `"LeftControl"`, `"F5"`, `"N"`):

- **`button`** - momentary key.
- **`toggle`** - additionally remembers an on/off state. The state is assumed
  unless `telemetry` is set. `initial` is the state of a fresh ship. Holding
  the toggle (600 ms) corrects the state without sending a key.
- **`cycle`** - one key that steps through several states: `"states": ["1ST", "3RD"]`
  (2-6 labels), `initial` is an index. Holding steps on without sending the key.
- **`boost`** - the keys stay down while you hold the widget; shows the boost
  reserve from the telemetry.
- **`gauge`** (no `keys`) - displays a telemetry ratio (0-1) as a bar with %:
  `"value": "vehicle.state.flight.instruments.hydrogen_fuel"`. Below `warn`
  (default 0.2) and `critical` (default 0.1) the color changes.
- **`shield`** (no `keys`) - the ship from above with one arc per shield
  face, shield and hull value, landing gear and light cone. Without telemetry
  a dashed frame with "--". Own outlines: `docs/ship-themes.md`.
- **`quantum`** (no `keys`) - phase of the quantum drive, target, time and
  distance left. `"trigger": "v_toggle_qdrive_engagement"` runs on a tap, but
  only when ready (jump) or while aligning or traveling (abort).

Widget options:

- `accent`: color role of the ship theme (`"danger"`, `"warn"`, `"active"` ...)
  or a fixed CSS color, e.g. `"#ff4d4d"`.
- `telemetry` (toggle): path of a live game value that overrides the assumed
  state, e.g. `"vehicle.state.power.weapons"`, or
  `{ "path": ..., "on": [values that count as on] }`. Without `keys` the toggle
  becomes an indicator that only displays.
- `trigger` (button, toggle, cycle): game action that runs instead of the keys
  (telemetry of SC 5.0+), e.g. `"v_ifcs_toggle_esp"`.
  Toggles can name one action per state:
  `{ "on": "v_lights_on", "off": "v_lights_off" }`. The keys are never sent
  instead: if the action does not run, the widget shows an error. `keys` stays
  required (a `hold` without own keys uses them), except with `actionOnly`. `npm run telemetry:actions` lists the actions the game offers.
- `actionOnly` (button, toggle): `true` = no `keys`, the widget only runs its
  `trigger`. Without the telemetry a tap shows an error.
- `segments` (toggle): `["SCM", "NAV"]` shows both states (off, on) side by side.
- `readyWhen` (toggle with `segments`): telemetry path; the widget pulses while it is false.
- `count` (button): telemetry path (or up to 4) of a number shown on the
  button, e.g. `"weapons.countermeasures.decoy.amount"`.
- `global` (toggle, cycle): the state belongs to the player, not the ship, and
  survives ship changes.
- `onFoot`: keeps the widget usable while you are not seated or the telemetry
  is missing. All others are locked then.
- `span` (all but cycle and boost, panels with `columns`): width in columns, 1-6.
- `spaceBefore`: extra gap above the widget.

Panel options:

- `columns` (panel): columns of the widget grid; also determines the
  relative panel width on the page.
- `rows` (panel): column-wise layout instead - widgets flow top to bottom,
  a new column every `rows` widgets (power page: +1 / -1 / on-off stacked
  per system). Rows fill the panel height.
- `columnWidth` (panels with `rows`): maximum column width in px (40-1000).
- `gap` (panels with `columns`): space between widgets, 0-12 in units of 8 px
  (default 2).
- `spread` (panels with `columns`): `true` spreads the rows over the panel
  height, the last one ends at the bottom; `gap` is then the minimum distance.
- `stack`: `true` puts the panel below the previous one in the same column.
- `weight`: width factor of the panel on the page (> 0, also below 1), instead
  of the number of columns.

More widget options:

- `hold` (button): `{ "keys"?, "holdMs"?, "label"? }` - holding the button
  on the deck (600 ms) sends `hold.keys` (default: the button's keys) held
  down for `holdMs` (default 800, max 5000) - for game actions that trigger
  on HOLD, e.g. power MAX/MIN on the same key as +1/-1. A tap then fires on
  release instead of on press. `label` shows as "HOLD: …" on the button.

- `action` (widget): the Star Citizen action the widget triggers, e.g.
  `"v_power_toggle_weapons"`. With input listening on, pressing that
  action's joystick binding flips the toggle too.
  Bindings come from SC's `actionmaps.xml`.

- `requires` (toggle): id of a master toggle, e.g. `"pwr-all"` on WPN. The
  toggle keeps its own state but shows OFF while the master is off, and it is
  disabled then: dimmed, a tap sends nothing - like SC, which remembers the subsystems across
  master power off/on.

`telemetry` section: `{ "enabled": true }` reads the live ship state from the
game's local gRPC interface. **The deck needs it**: without telemetry all
widgets except `onFoot` ones are locked and a warning bar names the reason. `address` (default
`127.0.0.1:2942`, local addresses only) and `exe` (path to `StarCitizen.exe`,
default: next to Game.log) are optional. How to switch the interface on in the
game: `docs/telemetry.md`.

Optional `annunciators` section: a row of warning lamps from the telemetry,
`{ "enabled": true, "lamps": ["pwr", { "key": "qdrv", "label": "QT" }] }`.
Without `lamps` all ten are shown: `pwr`, `wpn`, `thr`, `shld`, `cool`, `qdrv`,
`radr`, `prox`, `hit`, `misl`.

Optional `autoPage` section: operator mode → page id, e.g.
`{ "MINING": "ops", "SCANNING": "ops" }`. Entering the mode opens the page,
leaving it returns to the previous one unless you paged by hand. Modes:
`FLIGHT`, `COMBAT`, `TURRET`, `MISSILE`, `SCANNING`, `MINING`,
`QUANTUM_NAVIGATION`, `REFUEL`, `SALVAGE`.

Optional `input` section: `{ "joystick": true, "actionmaps": null }` lets
joystick buttons (Gamepad API) flip the toggles of the action they are bound
to. `actionmaps` is the path to SC's `actionmaps.xml`. With `null` or no value,
the deck looks for it next to Game.log in `LIVE\user\client\0\Profiles\default\`,
and it reloads the file when it changes. Inputs only count while the
telemetry reports you seated. The deck does not listen to the keyboard.

Optional `effects` section: SC action → toggles it sets to a fixed state,
applied to a physical press and to a deck tap of a widget with that action:
`{ "v_flightready": { "pwr-all": true, "pwr-wpn": true } }`.
With `"once": true` only the first trigger per ship counts. Leaving the ship
keeps that per ship, a fresh ship or the manual reset clears it. Flight
Ready does not use it: SC accepts it again and again.

The config is **validated** on load (structure, key names against
`SCANCODES`, duplicate IDs). Errors appear as an on-screen message with
the file path - not only when a key is pressed in the middle of a game.

## Robustness

- Key dispatch runs through a **queue**: simultaneous taps cannot
  interleave into wrong combinations.
- Monitor hotplug: if the Xeneon Edge is plugged in later, the window
  moves over automatically.
- Key dispatch errors appear in the status bar at the bottom.

## Administrator rights

If Star Citizen / the RSI launcher runs elevated, SC Deck must also be
started as administrator (Windows UIPI), otherwise the key presses will
not arrive.

## Tests

- `npm test` - unit tests with `node --test`: config validation, Game.log
  parser, toggle logic, ship themes, scancodes, physical input, telemetry.
- `npm run test:ui` - builds the renderer and runs all Playwright suites
  headless (needs Python and `pip install playwright` +
  `python -m playwright install chromium`): rendering, config hot reload, game
  events, telemetry, cycle widget, boost and countermeasures.

Both run on every push (GitHub Actions). Details: `docs/testing.md` (German).
Planned features: `docs/backlog.md`.

## Game.log tracking: automatic toggle reset per ship

The telemetry tells which ship you sit in: standing up remembers its toggle
states, sitting down in the same ship restores them. Some events are only in the
local `Game.log`, so SC Deck tails that file as an **event trigger**:

- **Boarding** is recognized by the ship's chat channel ("You have joined
  channel ..."). It only tells two ships of the same class apart by their owner.
  This needs the **English** game client.
- **Freshly retrieved ship** (ASOP terminal): toggles start with their
  `initial` values.
- **Your ship gets destroyed / you die / the game restarts**: reset.
- **Limitation**: toggles without a `telemetry` value (doors, PTT, ...) can
  drift. Correct them by holding the toggle (600 ms), or all at once with the
  **⟲** button (hold).

The ship you sit in also selects the look of the deck (ship themes).

Enable it in `config.json`:

```json
"gamelog": {
  "enabled": true,
  "pollMs": 750
}
```

- Set the path to the Game.log and (optional) your player name in the settings
  window (hold **⚙**). Without a path the default install path is used; the
  name is normally auto-detected from the login line in the log.
- `patterns` (optional object of regex strings) overrides the built-in log
  line patterns. **Log formats change between patches without notice** - if
  tracking silently stops working after an update, compare the current
  `Game.log` lines with the defaults in `gamelog.js` and override the
  affected pattern in the config (hot reload applies it immediately, no
  restart needed).

The status bar shows the ship you sit in (`SHIP: ...`), reset events,
and `GAME.LOG NOT FOUND` if the file is missing (game not running or wrong
path).
