import { Box } from "@mui/material";
import { useDeckStore } from "./../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { shapeSx } from "../themes/shape";
import { HOLD_MS, useTapOrHold } from "../useLongPress";
import { isLockedOnFoot } from "../telemetryShip";
import { cycleIndexOf } from "../gameEvents";

// Multi-state widget (v2.21), e.g. the camera view on F4: 1ST -> 3RD -> ...
// Button-shaped (same theme slots as ButtonWidget); below the label one
// segment per state, the current one lit in the accent color. The state is
// assumed - the game reports no camera view.
//
// Interaction like the toggles:
// - TAP (release before HOLD_MS): send keys + step to the next state
// - HOLD: step WITHOUT sending keys (drift correction); border charges amber
export default function CycleWidget({ widget }) {
  const triggerCycle = useDeckStore((s) => s.triggerCycle);
  const correctCycle = useDeckStore((s) => s.correctCycle);
  const index = useDeckStore((s) => cycleIndexOf(s.toggleStates, widget));
  const pressed = useDeckStore((s) => s.pressedId === widget.id);
  const hasError = useDeckStore((s) => s.errorId === widget.id);
  const locked = useDeckStore((s) => isLockedOnFoot(s, widget));
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);
  const b = t.button;
  const accent = themeColor(t, widget.accent, b.accent);

  const { holding, handlers } = useTapOrHold(
    () => triggerCycle(widget),
    () => correctCycle(widget),
  );

  // error beats holding beats pressed (same priority as the other widgets)
  const border = hasError ? t.colors.danger : holding ? t.colors.warn : pressed ? accent : c(b.border);

  return (
    <Box
      {...handlers}
      data-cycle={widget.id}
      data-state={widget.states[index]}
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 0.5,
        minHeight: 56,
        mt: widget.spaceBefore ? 6 : 0,
        ...shapeSx({
          corner: b.corner,
          radius: b.radius,
          cut: b.cut,
          borderWidth: hasError ? 2 : b.borderWidth,
          border,
          fill: c(b.background),
        }),
        color: c(b.text),
        fontSize: "0.85rem",
        fontWeight: 700,
        letterSpacing: b.letterSpacing,
        textTransform: "uppercase",
        userSelect: "none",
        cursor: "pointer",
        transition: holding
          ? `border-color ${HOLD_MS}ms ease-in, box-shadow ${HOLD_MS}ms ease-in`
          : "border-color 0.08s ease",
        boxShadow: holding ? `0 0 14px ${t.colors.warn}` : pressed ? `0 0 14px ${accent}` : "none",
        px: 1,
        py: 0.5,
        textAlign: "center",
        opacity: locked ? 0.35 : 1,
      }}
    >
      {widget.label}
      <Box sx={{ display: "flex", gap: 0.5 }}>
        {widget.states.map((label, i) => (
          <Box
            key={label}
            component="span"
            data-active={i === index ? "true" : "false"}
            sx={{
              fontSize: "0.6rem",
              px: 0.75,
              border: "1px solid",
              borderColor: i === index ? accent : c(b.border),
              backgroundColor: i === index ? accent : "transparent",
              color: i === index ? c(b.pressedText) : c(b.text),
              opacity: i === index ? 1 : 0.6,
              borderRadius: "2px",
            }}
          >
            {label}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
