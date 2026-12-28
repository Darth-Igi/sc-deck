// RSI Constellation look (reference: design-examples/
// RSI_Constellation_Andromeda_*.jpg), on top of RSI: lavender rims instead
// of white, rounded purple-grey buttons, titles notched into the frame like
// the SCREENS / CARGO BAY / TRANSPONDER side panel, blue title bar, pill
// toggles (orange = ON, small lavender dot = OFF). Overrides the RSI
// chamfer shapes.
export default {
  colors: {
    bg: "#15161b",
    panelBg: "rgba(32, 32, 38, 0.92)",
    line: "#cfc8ee",                        // lavender rims
    lineDim: "rgba(207, 200, 238, 0.4)",
    surface: "#2c2a37",                     // purple-grey buttons
    surfaceStrong: "#4f5fa8",               // blue title bar
    text: "#f3f1fb",
    textDim: "rgba(243, 241, 251, 0.55)",
    active: "#f5a524",                      // orange ON thumb
    activeText: "#1a1206",
    orange: "#f5a524",
    navFill: "#2a2a31",
  },

  radius: 10,

  panel: {
    radius: 14,
    border: "line",
    titleStyle: "notch",
    titleColor: "text",
    titleBackground: "bg",
    titleSpacing: "0.12em",
    titleMarker: null,
  },

  button: {
    corner: "round",
    radius: 10,
    borderWidth: 1.5,
    border: "line",
    background: "surface",
    accent: "orange",
  },

  nav: {
    corner: "round",
    radius: 6,
    color: "text",
    border: "transparent",
    arrowFill: "navFill",
    titleBackground: "surfaceStrong",
    titleBorder: "transparent",
    titleSpacing: "0.12em",
  },

  toggle: {
    accent: "active",
    onTrack: "transparent",
    offThumb: "line",
    offThumbBorder: "transparent",
    trackBorder: "line",
    trackRadius: 24,
    offThumbSize: 22,
    offThumbRadius: 11,
    onThumbSize: 34,
    onThumbRadius: 17,
    glow: false,
  },

  gauge: { style: "solid", radius: 10, border: "line" },

  // own rough top view (not taken from the game): wide body, two wings,
  // four engines at the stern
  silhouette: {
    outline: {
      viewBox: "0 0 100 100",
      hull: [
        "M50 0L58 4L62 16L62 34L86 46L94 62L90 70L66 66L66 86L62 96L38 96L34 86L34 66L10 70L6 62L14 46L38 34L38 16L42 4Z",
        "M36 86L44 86L44 100L36 100Z",
        "M56 86L64 86L64 100L56 100Z",
      ],
      details: ["M42 16L58 16", "M38 34L62 34", "M50 16L50 86", "M38 66L62 66", "M24 52L38 52", "M62 52L76 52"],
    },
  },

  art: {
    background: null,
  },
};
