// Aegis MFD look (reference: design-examples/Aegis_Gladius_*.jpg and
// Aegis_Sabre_*.jpg - identical): dark navy glass, teal lines, grey-teal
// rounded buttons, yellow for "selected", hatched teal title bar with a
// bright left edge, pill toggles (green = ON, pale blue dot = OFF).
export default {
  colors: {
    bg: "#0e161e",
    panelBg: "rgb(19 32 40)",
    line: "#9cb9c4",                        // grey-blue lines
    lineDim: "rgba(181, 195, 199, 1)",
    glow: "rgba(95, 208, 220, 0.12)",
    innerGlow: "rgba(95, 208, 220, 0.03)",
    surface: "rgba(62, 92, 104, 0.45)",     // grey-teal button fill
    surfaceStrong: "rgba(40, 62, 72, 0.85)",
    text: "#d3e7eb",
    textDim: "rgba(211, 231, 235, 0.55)",
    active: "#31be3c",                      // green ON thumb
    activeText: "#1c2410",
    danger: "#e0434e",                      // REPAIR ALL red
    dangerFill: "rgba(224, 67, 78, 0.4)",
    warn: "#dddb82",
    warnFill: "rgba(242, 230, 92, 0.4)",
    // extra AEGS roles
    yellow: "#f2e65c",                      // selected tab (WPN)
    paleBlue: "#539ca8",                    // OFF thumb
  },

  radius: 6,

  panel: {
    radius: 8,
    border: "lineDim",
    titleStyle: "header",
    titleAlign: "center",
    titleColor: "text",
    titleSpacing: "0.1em",
    divider: "lineDim",
  },

  button: {
    radius: 6,
    border: "lineDim",
    background: "surface",
    text: "line",
    accent: "yellow",
    pressedText: "activeText",
  },

  nav: {
    radius: 6,
    color: "text",
    border: "transparent",
    arrowFill: "surface",
    titleBackground: "rgba(60, 150, 160, 0.38)",
    titleBorder: "transparent",
    titleColor: "text",
    titleSpacing: "0.3em",
    titleFill: "repeating-linear-gradient(135deg, rgba(140, 230, 240, 0.16) 0 2px, transparent 2px 12px)",
    titleMarker: "line",
  },

  toggle: {
    accent: "active",
    onTrack: "transparent",
    onTrackBorder: "active",
    offThumb: "paleBlue",
    offThumbBorder: "transparent",
    trackBorder: "lineDim",
    trackRadius: 24,
    offThumbSize: 30,
    offThumbRadius: 15,
    onThumbSize: 30,
    onThumbRadius: 15,
    glow: false,
  },

  // power bars of the Gladius: teal blocks, yellow = selected
  gauge: { style: "segments", segment: 10, gap: 3, radius: 2, fill: "paleBlue", track: "surfaceStrong" },
  quantum: { travel: "paleBlue" },
  segment: { accent: "yellow" },

  art: {
    background: "linear-gradient(180deg, rgba(95, 208, 220, 0.04), rgba(0, 0, 0, 0.2))",
  },
};
