import { useEffect, useRef } from "react";
import { Box } from "@mui/material";
import { useDeckStore } from "./../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { shapeSx } from "../themes/shape";
import { isLockedOnFoot } from "../telemetryShip";
import { boostOf } from "../displayValues";

// BOOST (v2.23): button + display in one. HOLD = boost - the key is down
// while the finger is on the widget (pointer capture: sliding off does not
// release, only lifting does). Below the label a bar shows the boost reserve
// from the telemetry: lit while boosting, danger color when the game reports
// it critical, dashed when unknown (not seated, no game).
export default function BoostWidget({ widget }) {
  const down = useDeckStore((s) => s.holdKeysDown);
  const up = useDeckStore((s) => s.holdKeysUp);
  const held = useDeckStore((s) => s.heldId === widget.id);
  const hasError = useDeckStore((s) => s.errorId === widget.id);
  const locked = useDeckStore((s) => isLockedOnFoot(s, widget));
  // primitives only: boostOf builds a new object per call
  const reserves = useDeckStore((s) => boostOf(s.telemetry)?.reserves ?? null);
  const engaged = useDeckStore((s) => Boolean(boostOf(s.telemetry)?.engaged));
  const critical = useDeckStore((s) => Boolean(boostOf(s.telemetry)?.critical));
  const boost = reserves === null ? null : { reserves, engaged, critical };
  const pointer = useRef(null);
  // The page can change under the finger (second finger, autoPage): then no
  // pointerup arrives here. holdKeysUp does nothing unless this widget holds.
  const latest = useRef(widget);
  latest.current = widget;
  useEffect(() => () => up(latest.current), [up]);
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);
  const b = t.button;
  const accent = themeColor(t, widget.accent, b.accent);

  const lit = held || boost?.engaged;
  const barColor = boost?.critical ? t.colors.danger : boost?.engaged ? accent : c(b.border);
  const border = hasError ? t.colors.danger : lit ? accent : c(b.border);

  const release = (e) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    up(widget);
  };

  return (
    <Box
      data-boost
      onPointerDown={(e) => {
        if (pointer.current !== null) return; // second finger: ignore
        pointer.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // pointer already gone (synthetic event): release handlers still work
        }
        down(widget);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        justifyContent: "center",
        gap: 0.75,
        minHeight: 72,
        mt: widget.spaceBefore ? 6 : 0,
        ...shapeSx({
          corner: b.corner,
          radius: b.radius,
          cut: b.cut,
          borderWidth: hasError ? 3 : b.borderWidth,
          border,
          fill: held ? accent : c(b.background),
        }),
        color: held ? c(b.pressedText) : c(b.text),
        fontSize: "0.85rem",
        fontWeight: 700,
        letterSpacing: b.letterSpacing,
        textTransform: "uppercase",
        userSelect: "none",
        touchAction: "none",
        cursor: "pointer",
        transition: "background 0.08s ease, border-color 0.08s ease",
        boxShadow: lit ? `0 0 14px ${accent}` : "none",
        px: 1.5,
        textAlign: "center",
        opacity: locked ? 0.35 : 1,
      }}
    >
      <Box>{widget.label}</Box>
      {/* reserve bar */}
      <Box
        data-boost-bar
        sx={{
          position: "relative",
          height: 10,
          border: `1px ${boost ? "solid" : "dashed"} ${held ? c(b.pressedText) : barColor}`,
          opacity: boost ? 1 : 0.5,
        }}
      >
        {boost && (
          <Box
            data-boost-fill
            sx={{
              position: "absolute",
              inset: 0,
              width: `${Math.round(boost.reserves * 100)}%`,
              background: held ? c(b.pressedText) : barColor,
              transition: "width 0.1s linear",
            }}
          />
        )}
      </Box>
      <Box component="span" sx={{ fontSize: "0.6rem", opacity: 0.7 }}>
        {boost ? `${Math.round(boost.reserves * 100)} %` : "--"} · HOLD
      </Box>
    </Box>
  );
}
