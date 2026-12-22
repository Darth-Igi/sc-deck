import { Box, Typography } from "@mui/material";
import { useDeckStore } from "../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { SHIP_THEMES } from "../themes/registry";
import { seatInfoOf } from "../telemetryShip";

// Dev-only (`npm run dev`, stripped from production builds): tap cycles
// the theme preview through DEFAULT and every registered ship theme, so
// themes can be designed without the game. The window is not focusable,
// hence a touch control instead of a keyboard shortcut.
const PREVIEW_CYCLE = [null, ...Object.keys(SHIP_THEMES)];

function DevThemePicker() {
  const themePreview = useDeckStore((s) => s.themePreview);
  const setThemePreview = useDeckStore((s) => s.setThemePreview);
  const hud = useShipTheme().colors;
  const next = () => {
    const i = PREVIEW_CYCLE.indexOf(themePreview);
    setThemePreview(PREVIEW_CYCLE[(i + 1) % PREVIEW_CYCLE.length]);
  };
  return (
    <Box
      onPointerDown={next}
      sx={{
        border: `1px dashed ${hud.warn}`,
        color: hud.warn,
        fontSize: "0.6rem",
        letterSpacing: "0.15em",
        px: 1.5,
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      DEV THEME: {themePreview ?? "SHIP / DEFAULT"} ▸
    </Box>
  );
}

// Slim status bar: makes the last error visible - there is no console
// on the Edge while running fullscreen.
export default function StatusBar() {
  const lastError = useDeckStore((s) => s.lastError);
  const gameStatus = useDeckStore((s) => s.gameStatus);
  const currentVehicleName = useDeckStore((s) => s.currentVehicleName);
  // seated (telemetry): "SHIP: RSI Aurora Mk2 · PILOT" beats the Game.log ship
  const seatInfo = useDeckStore((s) => seatInfoOf(s.telemetry));
  // seat known (telemetry): only the seat names the ship - 5.0 logs no exit,
  // so the Game.log ship would stay after standing up (docs/adr/0021)
  const seatKnown = useDeckStore((s) => Boolean(s.seatState && s.seatState.phase !== "unknown"));
  const gamelogState = useDeckStore((s) => s.gamelogState);
  const telemetryState = useDeckStore((s) => s.telemetryState);
  const liveCount = useDeckStore((s) => Object.keys(s.liveToggles).length);
  const hud = useShipTheme().colors;

  // Telemetry: LIVE (n widgets follow the game) / waiting for the game
  const telemetryInfo = {
    off: null,
    schema: "TELEMETRY: READING SCHEMA",
    connecting: "TELEMETRY: NO GAME",
    waiting: "TELEMETRY: WAITING",
    live: `TELEMETRY: LIVE${liveCount ? ` (${liveCount})` : ""}`,
    "schema-failed": "TELEMETRY: NO SCHEMA",
    unauthorized: "TELEMETRY: PASSPHRASE NEEDED (HOLD ⚙)",
  }[telemetryState] ?? null;

  // Game.log info: current ship if known, otherwise the last event;
  // "missing" warns that the log file was not found (wrong path / game off).
  let gameInfo = null;
  if (gamelogState === "missing") {
    gameInfo = "GAME.LOG NOT FOUND (HOLD ⚙)";
  } else if (seatInfo) {
    gameInfo = seatInfo;
  } else if (currentVehicleName && !seatKnown) {
    gameInfo = `SHIP: ${currentVehicleName}`;
  } else if (gameStatus) {
    gameInfo = gameStatus.message;
  }

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        px: 1,
        minHeight: 20,
      }}
    >
      <Typography sx={{ fontSize: "0.6rem", letterSpacing: "0.15em", color: hud.textDim }}>
        SC DECK · QUIT: CTRL+ALT+Q OR ⏻
        {gameInfo ? ` · ${gameInfo}` : ""}
        {telemetryInfo ? ` · ${telemetryInfo}` : ""}
      </Typography>
      {import.meta.env.DEV && <DevThemePicker />}
      {lastError && (
        <Typography sx={{ fontSize: "0.6rem", letterSpacing: "0.1em", color: hud.danger }}>
          [{lastError.time}] {lastError.message}
        </Typography>
      )}
    </Box>
  );
}
