import { Box, Typography } from "@mui/material";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import ButtonWidget from "./ButtonWidget";
import ToggleWidget from "./ToggleWidget";
import CycleWidget from "./CycleWidget";
import BoostWidget from "./BoostWidget";
import GaugeWidget from "./GaugeWidget";
import ShieldWidget from "./ShieldWidget";
import QuantumWidget from "./QuantumWidget";
import SegmentToggle from "./SegmentToggle";

const WIDGETS = {
  button: ButtonWidget,
  toggle: ToggleWidget,
  cycle: CycleWidget,
  boost: BoostWidget,
  gauge: GaugeWidget,
  shield: ShieldWidget,
  quantum: QuantumWidget,
};

// Grouped panel with cyan border and title, like SAFETIES /
// COUNTERMEASURES / TARGETING in the cockpit screenshots
export default function Panel({ panel }) {
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);
  const p = t.panel;
  const header = p.titleStyle === "header";
  const fade = `${t.transitionMs}ms ease`;

  const titleSx = {
    color: c(p.titleColor),
    fontSize: "0.95rem",
    fontWeight: 700,
    letterSpacing: p.titleSpacing,
    whiteSpace: "nowrap",
    transition: `color ${fade}`,
  };

  const title = (
    <>
      {p.titleMarker && (
        <Box
          component="span"
          sx={{
            display: "inline-block",
            width: 4,
            height: "0.9em",
            mr: 1,
            verticalAlign: "-0.1em",
            background: c(p.titleMarker),
          }}
        />
      )}
      {panel.title}
    </>
  );

  // Divider below a header title; optional brighter caps at both ends
  // (MISC style: gold line with light end pieces)
  const caps = p.dividerCaps ? c(p.dividerCaps) : null;
  const line = c(p.divider);
  const solid = (col) => `linear-gradient(${col}, ${col})`;
  const dividerBg = caps
    ? `${solid(caps)} left center / 18px 3px no-repeat, ${solid(caps)} right center / 18px 3px no-repeat, ${solid(line)} center / 100% 1px no-repeat`
    : line;

  // Logo watermark centered in the panel, behind the widgets; capped at
  // art.logoHeight and shrunk to fit small panels
  const { art } = t;
  const logoBox = {
    position: "absolute",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    height: `min(${art.logoHeight}px, 80%)`,
    width: "90%",
    opacity: art.logoOpacity,
    pointerEvents: "none",
  };
  const logo =
    art.logo &&
    (art.logoColor ? (
      // silhouette: the logo's shape as a mask over the theme color
      <Box
        data-logo
        sx={{
          ...logoBox,
          bgcolor: c(art.logoColor),
          maskImage: `url("${art.logo}")`,
          maskSize: "contain",
          maskRepeat: "no-repeat",
          maskPosition: "center",
          transition: `background-color ${fade}`,
        }}
      />
    ) : (
      <Box
        data-logo
        component="img"
        src={art.logo}
        alt=""
        sx={{ ...logoBox, objectFit: "contain" }}
      />
    ));

  return (
    <Box
      data-panel={panel.id}
      sx={{
        position: "relative",
        border: `1px solid ${c(p.border)}`,
        borderRadius: `${p.radius}px`,
        background: c(p.background),
        boxShadow: `0 0 12px ${t.colors.glow}, inset 0 0 24px ${t.colors.innerGlow}`,
        p: 1.5,
        pt: header ? 1 : 3,
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        // stacked panels (v2.23) share their column's height
        flex: 1,
        minHeight: 0,
        transition: `background ${fade}, border-color ${fade}, box-shadow ${fade}`,
      }}
    >
      {logo}

      {header ? (
        <Box sx={{ position: "relative", mb: 1.5 }}>
          <Typography sx={{ ...titleSx, textAlign: p.titleAlign, pb: 0.75 }}>{title}</Typography>
          {/* explicit px: MUI's sx reads height 1 as 100% */}
          <Box sx={{ height: caps ? "3px" : "1px", background: dividerBg }} />
        </Box>
      ) : (
        <Typography
          sx={{
            ...titleSx,
            position: "absolute",
            top: -10,
            left: 14,
            px: 1,
            background: c(p.titleBackground),
          }}
        >
          {title}
        </Typography>
      )}

      <Box
        sx={{
          // positioned so the widgets paint above the logo
          position: "relative",
          flex: 1,
          display: "grid",
          // "rows": column-wise flow, a new column every `rows` widgets
          // (power columns: +1 / -1 / on-off stacked per system)
          ...(panel.rows
            ? {
                // rows fill the panel height (big touch targets), narrow
                // centered columns like the cockpit's power bars
                gridTemplateRows: `repeat(${panel.rows}, minmax(0, 1fr))`,
                gridAutoFlow: "column",
                // "columnWidth" (v2.23): narrower columns, e.g. power
                gridAutoColumns: `minmax(0, ${panel.columnWidth || 200}px)`,
                justifyContent: "center",
                alignContent: "stretch",
                columnGap: 6,
                rowGap: 2,
                // buttons stretch to the cell, toggles sit centered in it
                "& > .MuiFormControlLabel-root": { alignSelf: "center" },
              }
            : {
                gridTemplateColumns: `repeat(${panel.columns || 3}, 1fr)`,
                // "gap" (v2.23): wider spacing against mistaps (countermeasures)
                gap: panel.gap ?? 2,
                // "spread" (v2.24): rows share the free height, "gap" is the minimum
                alignContent: panel.spread ? "space-between" : "start",
              }),
        }}
      >
        {panel.widgets.map((widget) => {
          const Widget = widget.type === "toggle" && widget.segments ? SegmentToggle : WIDGETS[widget.type];
          if (!Widget) {
            console.warn(`Unknown widget type: ${widget.type}`);
            return null;
          }
          return <Widget key={widget.id} widget={widget} />;
        })}
      </Box>
    </Box>
  );
}
