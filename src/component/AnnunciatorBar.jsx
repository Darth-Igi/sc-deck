import { Box } from "@mui/material";
import { keyframes } from "@mui/system";
import { useDeckStore } from "../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { lampsOf, lampStateOf } from "../annunciators";

// Row of cockpit warning lamps (v2.22) between the page bar and the panels.
// Display only - the game decides; colors follow the ship theme:
//   unknown  faint outline (not seated / no telemetry)
//   off      dim outline
//   nominal  lit in the theme's "active" color
//   minor    filled amber (warn)
//   major    filled red (danger), blinking
const blink = keyframes`
  0%, 55% { opacity: 1; }
  56%, 100% { opacity: 0.35; }
`;

function lampSx(state, hud) {
  switch (state) {
    case "nominal":
      return { borderColor: hud.active, color: hud.active, backgroundColor: hud.surface, boxShadow: `0 0 6px ${hud.glow}` };
    case "minor":
      return { borderColor: hud.warn, color: hud.activeText, backgroundColor: hud.warn };
    case "major":
      return { borderColor: hud.danger, color: hud.activeText, backgroundColor: hud.danger, animation: `${blink} 1s linear infinite` };
    case "off":
      return { borderColor: hud.lineDim, color: hud.textDim, backgroundColor: "transparent" };
    default:
      return { borderColor: hud.lineDim, color: hud.textDim, backgroundColor: "transparent", opacity: 0.35, borderStyle: "dashed" };
  }
}

export default function AnnunciatorBar() {
  const config = useDeckStore((s) => s.annunciatorConfig);
  const telemetry = useDeckStore((s) => s.telemetry);
  const hud = useShipTheme().colors;
  const lamps = lampsOf(config);
  if (!lamps.length) return null;

  return (
    <Box data-annunciators sx={{ display: "flex", gap: 1.5, justifyContent: "center", flexWrap: "wrap" }}>
      {lamps.map(({ key, label }) => {
        const state = lampStateOf(telemetry, key);
        return (
          <Box
            key={key}
            data-lamp={key}
            data-state={state}
            sx={{
              // readable at a glance on the Edge (v2.22: was 0.7rem / 72px)
              minWidth: 120,
              px: 1.5,
              py: 0.6,
              border: "2px solid",
              borderRadius: "4px",
              fontSize: "1rem",
              fontWeight: 700,
              letterSpacing: "0.12em",
              textAlign: "center",
              userSelect: "none",
              transition: "background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease",
              ...lampSx(state, hud),
            }}
          >
            {label}
          </Box>
        );
      })}
    </Box>
  );
}
