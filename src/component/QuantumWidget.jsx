import { useEffect, useRef } from "react";
import { Box } from "@mui/material";
import { useDeckStore } from "../store";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { shapeSx } from "../themes/shape";
import { isLockedOnFoot } from "../telemetryShip";
import { formatDistance, formatEta, quantumOf } from "../quantum";
import Bar from "./Bar";

// Quantum drive (v2.24): shows the phase of the jump; a tap starts it when
// ready and aborts it while aligning or traveling (store.triggerQuantum).
// It never jumps by itself.
const WORD = {
  unknown: "--",
  off: "OFF",
  standby: "NAV MODE REQUIRED",
  spooling: "SPOOLING",
  spooled: "SET TARGET",
  calibrating: "CALIBRATING",
  ready: "READY",
  aligning: "ALIGNING",
  cooldown: "COOLDOWN",
};
const GROUP = {
  spooling: "busy", spooled: "busy", calibrating: "busy", aligning: "busy",
  ready: "ready", traveling: "travel",
};
const HINT = { ready: "TAP TO JUMP", aligning: "TAP TO CANCEL", traveling: "TAP TO ABORT" };

export default function QuantumWidget({ widget }) {
  const trigger = useDeckStore((s) => s.triggerQuantum);
  const key = useDeckStore((s) => JSON.stringify(quantumOf(s.telemetry)));
  const pressed = useDeckStore((s) => s.pressedId === widget.id);
  const hasError = useDeckStore((s) => s.errorId === widget.id);
  const locked = useDeckStore((s) => isLockedOnFoot(s, widget));
  const q = JSON.parse(key);
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);
  const b = t.button;

  // length of the trip = the longest distance seen on it
  const trip = useRef(0);
  const traveling = q.phase === "traveling";
  useEffect(() => {
    trip.current = traveling ? Math.max(trip.current, q.distance ?? 0) : 0;
  }, [traveling, q.distance]);
  const length = Math.max(trip.current, q.distance ?? 0);
  const progress = traveling && q.distance !== null && length > 0 ? 1 - q.distance / length : null;

  const ready = q.phase === "ready";
  const color = c(t.quantum[GROUP[q.phase] ?? "idle"]);
  const filled = ready || pressed;
  const text = filled ? c(t.quantum.readyText) : c(b.text);
  const row = { display: "flex", alignItems: "center", gap: 1.5, fontSize: "0.7rem" };

  return (
    <Box
      data-quantum={q.phase}
      onPointerDown={() => trigger(widget)}
      sx={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 0.75,
        boxSizing: "border-box",
        minHeight: "190px",
        mt: widget.spaceBefore ? 6 : 0,
        ...(widget.span ? { gridColumn: `span ${widget.span}` } : {}),
        ...shapeSx({
          corner: b.corner,
          radius: Math.min(b.radius, 16),
          cut: b.cut,
          borderWidth: hasError ? 3 : b.borderWidth,
          border: hasError ? t.colors.danger : color,
          fill: filled ? color : c(b.background),
        }),
        color: text,
        px: 2.5,
        py: 1.5,
        fontWeight: 700,
        letterSpacing: b.letterSpacing,
        textTransform: "uppercase",
        userSelect: "none",
        touchAction: "none",
        cursor: "pointer",
        opacity: locked ? 0.35 : 1,
        // ready must catch the eye: the whole button breathes
        "@keyframes quantumReady": { "50%": { filter: "brightness(0.6)" } },
        animation: ready && !locked ? "quantumReady 1.2s ease-in-out infinite" : "none",
      }}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, fontSize: "0.85rem" }}>
        <span>{widget.label}</span>
        <Box
          component="span"
          data-quantum-target
          sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        >
          {q.destination ?? ""}
        </Box>
      </Box>
      <Box
        data-quantum-main
        sx={{
          color: filled ? text : color,
          fontSize: traveling || ready ? "2.4rem" : "1.5rem",
          lineHeight: 1.1,
          textAlign: "center",
        }}
      >
        {traveling ? formatEta(q.eta) : WORD[q.phase]}
      </Box>
      {traveling ? (
        <>
          <Bar ratio={progress} color={color} height={14} name="trip" />
          <Box sx={{ textAlign: "center", fontSize: "0.85rem" }}>{formatDistance(q.distance)}</Box>
        </>
      ) : (
        !ready && (
          <>
            <Box sx={row}>
              <Box sx={{ width: "4.2em", flexShrink: 0 }}>Spool</Box>
              <Bar ratio={q.phase === "unknown" ? null : q.spool} color={color} height={14} name="spool" />
            </Box>
            <Box sx={row}>
              <Box sx={{ width: "4.2em", flexShrink: 0 }}>Cal</Box>
              <Bar ratio={q.phase === "unknown" ? null : q.calibration} color={color} height={14} name="calibration" />
            </Box>
          </>
        )
      )}
      {HINT[q.phase] && (
        <Box sx={{ textAlign: "center", fontSize: "0.7rem", opacity: 0.8 }}>{HINT[q.phase]}</Box>
      )}
    </Box>
  );
}
