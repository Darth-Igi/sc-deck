import { Box } from "@mui/material";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { barMask } from "../themes/shape";

// Horizontal bar in the look of the ship theme (slot group "gauge").
// ratio null = unknown: dashed and empty.
export default function Bar({ ratio, color, height, name }) {
  const t = useShipTheme();
  const g = t.gauge;
  const known = ratio !== null && ratio !== undefined;
  const mask = barMask(g);
  return (
    <Box
      data-bar={name}
      sx={{
        boxSizing: "border-box",
        width: "100%",
        height: `${height ?? g.height}px`,
        p: "2px",
        border: `1px ${known ? "solid" : "dashed"} ${themeColor(t, known ? g.border : "textDim")}`,
        borderRadius: `${g.radius}px`,
        opacity: known ? 1 : 0.5,
      }}
    >
      <Box
        sx={{
          position: "relative",
          height: "100%",
          overflow: "hidden",
          borderRadius: `${Math.max(g.radius - 2, 0)}px`,
          background: known ? themeColor(t, g.track) : "transparent",
          ...(mask ? { maskImage: mask } : {}),
        }}
      >
        {known && (
          <Box
            data-bar-fill
            sx={{
              position: "absolute",
              inset: 0,
              width: `${Math.round(ratio * 100)}%`,
              background: color,
              transition: "width 0.2s linear, background-color 0.2s ease",
            }}
          />
        )}
      </Box>
    </Box>
  );
}
