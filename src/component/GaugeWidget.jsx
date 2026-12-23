import { Box } from "@mui/material";
import { useDeckStore } from "../store";
import { isDimmed } from "../telemetryShip";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { gaugeOf, percent } from "../gauges";
import Bar from "./Bar";

// Display only (v2.24): label, value in % and a bar (fuel, hull). The color
// changes below "warn" and "critical". Sends nothing.
export default function GaugeWidget({ widget }) {
  // primitives only: gaugeOf builds a new object per call
  const ratio = useDeckStore((s) => gaugeOf(widget, s.telemetry)?.ratio ?? null);
  const level = useDeckStore((s) => gaugeOf(widget, s.telemetry)?.level ?? null);
  const dimmed = useDeckStore((s) => isDimmed(s, widget));
  const t = useShipTheme();
  const g = t.gauge;
  const alert = level === "critical" ? g.critical : level === "low" ? g.low : null;
  const color = themeColor(t, alert ?? widget.accent, g.fill);

  return (
    <Box
      data-gauge={widget.id}
      data-level={level ?? "unknown"}
      sx={{
        alignSelf: "center",
        minWidth: 0,
        ...(dimmed ? { opacity: 0.35 } : {}),
        mt: widget.spaceBefore ? 6 : 0,
        ...(widget.span ? { gridColumn: `span ${widget.span}` } : {}),
      }}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", mb: 0.5 }}>
        <Box
          component="span"
          sx={{ color: "text.primary", fontSize: "0.85rem", fontWeight: 700, letterSpacing: t.button.letterSpacing }}
        >
          {widget.label}
        </Box>
        <Box
          component="span"
          sx={{ color: alert ? color : "text.primary", fontSize: "1.15rem", fontWeight: 700, whiteSpace: "nowrap" }}
        >
          {percent(ratio)}
        </Box>
      </Box>
      <Bar ratio={ratio} color={color} name={widget.id} />
    </Box>
  );
}
