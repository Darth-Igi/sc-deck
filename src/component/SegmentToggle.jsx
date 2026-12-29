import { Box } from "@mui/material";
import { useDeckStore } from "../store";
import { isDisplayedOn, isMasterOff } from "../telemetryBinding";
import { isDimmed } from "../telemetryShip";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { shapeSx } from "../themes/shape";
import { useTapOrHold } from "../useLongPress";

// Toggle with "segments" (v2.24): both states side by side (SCM | NAV), the
// current one filled. While "readyWhen" reports false (master mode still
// spooling) it pulses. Tap, hold and state are those of every toggle.
export default function SegmentToggle({ widget }) {
  const triggerToggle = useDeckStore((s) => s.triggerToggle);
  const correctToggle = useDeckStore((s) => s.correctToggle);
  const isOn = useDeckStore((s) => isDisplayedOn(s, widget));
  // master toggle off: disabled, see _refuseMasterOff (store/widgets.js)
  const isDisabled = useDeckStore((s) => isMasterOff(s, widget));
  const hasError = useDeckStore((s) => s.errorId === widget.id);
  const dimmed = useDeckStore((s) => isDimmed(s, widget));
  const busy = useDeckStore((s) => Boolean(widget.readyWhen) && s.telemetry[widget.readyWhen] === false);
  const { holding, handlers } = useTapOrHold(
    () => triggerToggle(widget),
    () => correctToggle(widget),
  );
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);
  const b = t.button;
  const accent = themeColor(t, widget.accent, t.segment.accent);

  return (
    <Box
      {...handlers}
      aria-disabled={isDisabled}
      data-segments={widget.id}
      data-busy={busy}
      sx={{
        ...(widget.span ? { gridColumn: `span ${widget.span}` } : {}),
        mt: widget.spaceBefore ? 6 : 0,
        opacity: dimmed ? 0.35 : 1,
        userSelect: "none",
        touchAction: "none",
        cursor: isDisabled ? "default" : "pointer",
        textAlign: "center",
      }}
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          minHeight: 64,
          ...shapeSx({
            corner: b.corner,
            radius: Math.min(b.radius, 16),
            cut: b.cut,
            borderWidth: hasError ? 3 : b.borderWidth,
            border: hasError ? t.colors.danger : holding && !isDisabled ? t.colors.warn : c(b.border),
            fill: c(b.background),
          }),
          overflow: "hidden",
        }}
      >
        {widget.segments.map((label, i) => {
          const selected = isOn === (i === 1);
          return (
            <Box
              key={label}
              data-selected={selected}
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: selected ? accent : "transparent",
                color: c(selected ? t.segment.text : t.segment.idleText),
                fontSize: "1.1rem",
                fontWeight: 700,
                letterSpacing: b.letterSpacing,
                transition: "background 0.15s ease",
                "@keyframes segmentBusy": { "50%": { opacity: 0.35 } },
                animation: selected && busy ? "segmentBusy 0.9s ease-in-out infinite" : "none",
              }}
            >
              {label}
            </Box>
          );
        })}
      </Box>
      <Box sx={{ color: "text.primary", fontSize: "0.75rem", mt: 0.5 }}>
        {widget.label}
        {busy ? " · SPOOLING" : ""}
      </Box>
    </Box>
  );
}
