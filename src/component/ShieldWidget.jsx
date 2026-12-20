import { Box } from "@mui/material";
import { useDeckStore } from "../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { percent, shieldsOf } from "../gauges";

// Display only (v2.24): total shield level in the middle, the faces around
// it where they are on the ship (front = top). A bubble shield has one ring.
const EDGE = {
  front: { top: 0, left: "14%", right: "14%", height: "10px" },
  back: { bottom: 0, left: "14%", right: "14%", height: "10px" },
  left: { left: 0, top: "14%", bottom: "14%", width: "10px" },
  right: { right: 0, top: "14%", bottom: "14%", width: "10px" },
};

export default function ShieldWidget({ widget }) {
  // joined to a string: a primitive keeps the selector stable
  const key = useDeckStore((s) => JSON.stringify(shieldsOf(s.telemetry)));
  const shields = JSON.parse(key);
  const t = useShipTheme();
  const g = t.gauge;
  const c = (v) => themeColor(t, v);
  const colorOf = (ratio, low) =>
    ratio <= 0 ? c(g.critical) : low ? c(g.low) : themeColor(t, widget.accent, g.fill);
  const total = shields ? colorOf(shields.level, shields.faces.some((f) => f.low)) : c("textDim");
  const bubble = shields?.faces[0]?.side === "all" ? shields.faces[0] : null;

  return (
    <Box
      data-shield={widget.id}
      sx={{
        position: "relative",
        justifySelf: "center",
        alignSelf: "center",
        width: "100%",
        maxWidth: "240px",
        height: "170px",
        mt: widget.spaceBefore ? 6 : 0,
        ...(widget.span ? { gridColumn: `span ${widget.span}` } : {}),
        ...(shields && !bubble
          ? {}
          : {
              boxSizing: "border-box",
              border: bubble
                ? `8px solid ${colorOf(bubble.ratio, bubble.low)}`
                : `2px dashed ${c("textDim")}`,
              borderRadius: g.radius ? "50%" : 0,
            }),
      }}
    >
      {!bubble &&
        shields?.faces.map((f) => {
          const vertical = f.side === "left" || f.side === "right";
          const size = `${Math.round(f.ratio * 100)}%`;
          return (
            <Box
              key={f.side}
              data-face={f.side}
              data-low={f.low}
              sx={{
                position: "absolute",
                ...EDGE[f.side],
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: c(g.track),
                borderRadius: `${Math.min(g.radius, 5)}px`,
                // a face that is down keeps its outline
                outline: f.low ? `1px solid ${colorOf(f.ratio, true)}` : "none",
              }}
            >
              {/* shrinks towards the middle of its side */}
              <Box
                sx={{
                  width: vertical ? "100%" : size,
                  height: vertical ? size : "100%",
                  background: colorOf(f.ratio, f.low),
                  borderRadius: "inherit",
                  transition: "width 0.2s linear, height 0.2s linear",
                }}
              />
            </Box>
          );
        })}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Box sx={{ color: "text.primary", fontSize: "0.85rem", fontWeight: 700, letterSpacing: t.button.letterSpacing }}>
          {widget.label}
        </Box>
        <Box sx={{ color: total, fontSize: "1.7rem", fontWeight: 700, lineHeight: 1.1 }}>
          {percent(shields ? shields.level : null)}
        </Box>
      </Box>
    </Box>
  );
}
