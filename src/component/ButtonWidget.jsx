import { Box } from "@mui/material";
import { useDeckStore } from "./../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { shapeSx } from "../themes/shape";
import { HOLD_MS, useTapOrHold } from "../useLongPress";
import { isLockedOnFoot } from "../telemetryShip";
import { countsOf, formatCounts, isEmpty } from "../displayValues";

// Momentary button in HUD style: pill shape with cyan border,
// lights up briefly while pressed.
//
// Plain button: fires on pointerDOWN (lowest touch latency).
// Button with "hold" (config): tap/hold like the toggles - TAP fires on
// release, holding HOLD_MS sends the hold combo held down for hold.holdMs
// (SC power +1 on tap, MAX on hold). The border charges amber meanwhile.
//
// "count" (v2.23): telemetry path(s) whose number shows below the label
// (FLARE 48, BOTH 48 · 5); with everything at 0 the button dims - the tap
// still sends (the game decides), it only shows there is nothing left.
export default function ButtonWidget({ widget }) {
  const triggerButton = useDeckStore((s) => s.triggerButton);
  const triggerButtonHold = useDeckStore((s) => s.triggerButtonHold);
  const pressed = useDeckStore((s) => s.pressedId === widget.id);
  const hasError = useDeckStore((s) => s.errorId === widget.id);
  // on foot: ship controls dimmed, a tap only flashes (src/telemetryShip.js)
  const locked = useDeckStore((s) => isLockedOnFoot(s, widget));
  // joined to a string: a primitive keeps the selector stable
  const countText = useDeckStore((s) => {
    const counts = countsOf(widget, s.telemetry);
    return counts && `${isEmpty(counts) ? "0|" : "|"}${formatCounts(counts)}`;
  });
  const empty = countText?.startsWith("0|");
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);

  // config "accent": role name (follows the ship theme) or fixed color
  const accent = themeColor(t, widget.accent, t.button.accent);
  const b = t.button;

  const tapOrHold = useTapOrHold(
    () => triggerButton(widget),
    () => triggerButtonHold(widget),
  );
  const withHold = Boolean(widget.hold);
  const holding = withHold && tapOrHold.holding;
  const handlers = withHold
    ? tapOrHold.handlers
    : { onPointerDown: () => triggerButton(widget) };

  // error beats holding beats pressed (same priority as the toggles)
  const border = hasError
    ? t.colors.danger
    : holding
      ? t.colors.warn
      : pressed
        ? accent
        : widget.accent
          ? accent // v2.23: a colored button (BOTH, SELF DESTRUCT) shows it at rest too
          : c(b.border);

  return (
    <Box
      {...handlers}
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 56,
        mt: widget.spaceBefore ? 6 : 0,
        ...(widget.span ? { gridColumn: `span ${widget.span}` } : {}),
        ...shapeSx({
          corner: b.corner,
          radius: b.radius,
          cut: b.cut,
          borderWidth: hasError ? 3 : b.borderWidth,
          border,
          fill: pressed ? accent : c(b.background),
        }),
        color: pressed ? c(b.pressedText) : widget.accent ? accent : c(b.text),
        fontSize: "0.85rem",
        fontWeight: 700,
        letterSpacing: b.letterSpacing,
        textTransform: "uppercase",
        userSelect: "none",
        cursor: "pointer",
        transition: holding
          ? `border-color ${HOLD_MS}ms ease-in, box-shadow ${HOLD_MS}ms ease-in`
          : "background 0.08s ease, border-color 0.08s ease",
        boxShadow: holding
          ? `0 0 14px ${t.colors.warn}`
          : pressed
            ? `0 0 14px ${accent}`
            : "none",
        px: 1,
        textAlign: "center",
        opacity: locked ? 0.35 : empty ? 0.5 : 1,
      }}
    >
      {widget.label}
      {countText && (
        <Box
          component="span"
          data-count
          sx={{ fontSize: "1.05rem", color: empty && !pressed ? t.colors.danger : "inherit" }}
        >
          {countText.slice(countText.indexOf("|") + 1)}
        </Box>
      )}
      {widget.hold?.label && (
        <Box component="span" sx={{ fontSize: "0.6rem", opacity: 0.7 }}>
          HOLD: {widget.hold.label}
        </Box>
      )}
    </Box>
  );
}
