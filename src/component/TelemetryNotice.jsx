import { Box } from "@mui/material";
import { useDeckStore } from "../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { noticeTextOf } from "../telemetryNotice";

// Warning bar (docs/adr/0022): takes the place of the warning lamps while the
// telemetry is missing. As high as a lamp, so the panels do not jump.
export default function TelemetryNotice() {
  const problem = useDeckStore((s) => s.telemetryNotice);
  const detail = useDeckStore((s) => s.telemetryDetail);
  const hud = useShipTheme().colors;
  if (!problem) return null;
  const { title, hint } = noticeTextOf(problem, detail);

  return (
    <Box
      role="alert"
      data-telemetry-notice={problem}
      sx={{
        display: "flex",
        gap: 3,
        justifyContent: "center",
        py: 0.6,
        border: "2px solid",
        borderColor: hud.warn,
        borderRadius: "4px",
        backgroundColor: hud.warn,
        color: hud.activeText,
        fontSize: "1rem",
        fontWeight: 700,
        letterSpacing: "0.12em",
        userSelect: "none",
      }}
    >
      <span>{title}</span>
      <span>{hint}</span>
    </Box>
  );
}
