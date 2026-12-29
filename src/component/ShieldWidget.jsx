import { useId } from "react";
import { Box } from "@mui/material";
import { useDeckStore } from "../store";
import { isDimmed } from "../telemetryShip";
import { useShipTheme } from "../themes/ShipThemeProvider";
import { themeColor } from "../themes/resolve";
import { percent, shieldsOf } from "../gauges";
import { arcPath, gearOf, hullDash, hullOf, lightsOf, shieldStateOf, shieldTierOf } from "../shipStatus";
import { silhouetteOf } from "../themes/silhouettes";
import { LOCAL_OUTLINES } from "../ships";

// Display only (v2.24): the ship from above with its shield arcs, shield and
// hull value, landing gear and light cone (docs/adr/0018 to 0020).
// Without telemetry it keeps its old look: dashed frame, label, "--".

const W = 240;
const H = 170;
// shield arcs run on this circle, the ship sits inside; texts in the corners below
const R = 72;
const RING = { cx: W / 2, cy: H / 2, rx: R, ry: R };
// box of the silhouette
const SHIP = { x: W / 2 - 34, y: 35, w: 68, h: 100 };
const V = "vehicle.state.";

// everything the view needs, joined to a string: a primitive keeps the
// selector stable while unrelated telemetry changes
function viewOf(s) {
  const v = s.telemetry;
  return JSON.stringify({
    shields: shieldsOf(v),
    state: shieldStateOf(v),
    hull: hullOf(v),
    gear: gearOf(v),
    lights: lightsOf(v),
    vehicleClass: v[`${V}class_name`] ?? null,
    vehicleType: v[`${V}type`] ?? null,
    flashes: s.flashes,
  });
}

function viewBoxOf(outline) {
  const [x, y, w, h] = outline.viewBox.trim().split(/[\s,]+/).map(Number);
  return { x, y, w, h };
}

export default function ShieldWidget({ widget }) {
  const view = JSON.parse(useDeckStore(viewOf));
  const t = useShipTheme();
  if (!view.shields && !view.hull) return <NoData widget={widget} />;
  return <ShipView widget={widget} view={view} theme={t} />;
}

function frameSx(widget) {
  return {
    position: "relative",
    justifySelf: "center",
    alignSelf: "center",
    width: "100%",
    maxWidth: `${W}px`,
    height: `${H}px`,
    mt: widget.spaceBefore ? 6 : 0,
    ...(widget.span ? { gridColumn: `span ${widget.span}` } : {}),
  };
}

// unchanged look of v2.24 without data
function NoData({ widget }) {
  const dimmed = useDeckStore((s) => isDimmed(s, widget));
  const t = useShipTheme();
  const c = (v) => themeColor(t, v);
  return (
    <Box
      data-shield={widget.id}
      data-shield-state="unknown"
      sx={{
        ...frameSx(widget),
        ...(dimmed ? { opacity: 0.35 } : {}),
        boxSizing: "border-box",
        border: `2px dashed ${c("textDim")}`,
        borderRadius: t.gauge.radius ? "50%" : 0,
      }}
    >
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
        <Box sx={{ color: c("textDim"), fontSize: "1.7rem", fontWeight: 700, lineHeight: 1.1 }}>{percent(null)}</Box>
      </Box>
    </Box>
  );
}

function ShipView({ widget, view, theme: t }) {
  const clipId = `ship-clip-${useId().replace(/[^\w-]/g, "")}`;
  const c = (v) => themeColor(t, v);
  const g = t.gauge;
  const sil = t.silhouette;
  const { shields, state, hull, gear, lights, flashes } = view;

  const tierColor = (ratio) => {
    const tier = shieldTierOf(ratio);
    return tier === "critical" ? c(g.critical) : tier === "low" ? c(g.low) : themeColor(t, widget.accent, g.fill);
  };

  // ---- silhouette ----
  const outline = silhouetteOf(view.vehicleClass, view.vehicleType, sil, LOCAL_OUTLINES);
  const vb = viewBoxOf(outline);
  const scale = Math.min(SHIP.w / vb.w, SHIP.h / vb.h);
  const noseY = SHIP.y + (SHIP.h - vb.h * scale) / 2;
  const level = hull?.level ?? null;
  const hullColor = level === "critical" ? c(sil.critical) : level === "damaged" ? c(sil.damaged) : null;
  const stroke = flashes.hull ? c(sil.hit) : hullColor ?? c(sil.stroke);
  const detailDash = hullDash(hull?.ratio) ?? undefined;
  // hull level: filled from the stern, the part lost by the last hit above it
  const fillTop = hull ? vb.y + vb.h * (1 - hull.ratio) : vb.y + vb.h;
  const lossTop = hull && flashes.hullLossFrom !== null ? vb.y + vb.h * (1 - flashes.hullLossFrom) : fillTop;

  // ---- shields ----
  const faces = shields?.faces ?? [];
  const count = faces.length;
  const total = state === "on" && shields ? tierColor(shields.level) : c(state === "off" ? t.shield.off : "textDim");
  const shieldText = state === "off" ? "OFF" : percent(shields ? shields.level : null);
  const hullText = percent(hull ? hull.ratio : null);

  return (
    <Box
      data-shield={widget.id}
      data-shield-state={state}
      data-hit={flashes.shield}
      data-hull-level={level ?? "unknown"}
      data-hull-hit={flashes.hull}
      data-hull-loss={flashes.hullLossFrom !== null}
      data-gear={gear ?? "unknown"}
      data-lights={lights === null ? "unknown" : lights}
      sx={{
        ...frameSx(widget),
        "@keyframes shipCritical": { "50%": { opacity: 0.35 } },
        "@keyframes shipGear": { "50%": { opacity: 0 } },
      }}
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {lights === true && (
          <polygon
            data-light-cone
            points={`${W / 2},${noseY} ${W / 2 - 18},${RING.cy - RING.ry + 4} ${W / 2 + 18},${RING.cy - RING.ry + 4}`}
            fill={c(sil.light)}
          />
        )}

        {/* shields: thin track, then one arc per face */}
        <circle
          cx={RING.cx}
          cy={RING.cy}
          r={R}
          fill="none"
          stroke={state === "on" ? c(t.shield.track) : c(state === "off" ? t.shield.off : "textDim")}
          strokeWidth={state === "on" ? 1 : 1.5}
          strokeOpacity={state === "on" ? 0.4 : 1}
          strokeDasharray={state === "on" ? undefined : "4 5"}
        />
        {state === "on" &&
          faces.map((f, i) => {
            const d = arcPath(f.side, f.ratio, RING, count);
            const hit = flashes.faces[i] || (count === 1 && flashes.shield);
            const weak = shieldTierOf(f.ratio) !== "ok";
            return (
              <g key={f.side}>
                {/* a weak face keeps its whole span as a thin line in its alarm color */}
                {weak && <path d={arcPath(f.side, 1, RING, count)} fill="none" stroke={tierColor(f.ratio)} strokeWidth={1.5} />}
              <path
                data-face={f.side}
                data-low={f.low}
                data-hit={hit}
                d={d || undefined}
                style={d ? { d: `path("${d}")`, transition: "d 150ms linear" } : undefined}
                fill="none"
                stroke={hit ? c(t.shield.hit) : tierColor(f.ratio)}
                strokeWidth={6}
              />
              </g>
            );
          })}

        {/* ship: hull level clipped to the silhouette */}
        <svg data-silhouette={outline.shape} x={SHIP.x} y={SHIP.y} width={SHIP.w} height={SHIP.h} viewBox={outline.viewBox} overflow="visible">
          <defs>
            <clipPath id={clipId}>
              {outline.hull.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {hull && (
              <rect
                data-hull-fill
                x={vb.x}
                y={fillTop}
                width={vb.w}
                height={vb.y + vb.h - fillTop}
                fill={hullColor ?? c(sil.fill)}
                fillOpacity={hullColor ? 0.35 : 1}
              />
            )}
            <rect
              data-hull-lost
              x={vb.x}
              width={vb.w}
              fill={c(sil.lost)}
              fillOpacity={0.6}
              style={{ y: lossTop, height: Math.max(fillTop - lossTop, 0), transition: "y 0.5s ease-in, height 0.5s ease-in" }}
            />
            {flashes.hull && <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={c(sil.hit)} fillOpacity={0.45} />}
          </g>
          {outline.details.map((d, i) => (
            <path
              key={i}
              data-detail
              d={d}
              fill="none"
              stroke={c(sil.detail)}
              strokeOpacity={0.55}
              strokeWidth={0.75}
              strokeDasharray={detailDash}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {outline.hull.map((d, i) => (
            <path
              key={i}
              data-contour
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={1.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              style={level === "critical" && !flashes.hull ? { animation: "shipCritical 1.5s ease-in-out infinite" } : undefined}
            />
          ))}
        </svg>

        {(gear === "down" || gear === "moving") && (
          <g
            data-gear-symbol
            stroke={c(sil.gear)}
            strokeWidth={1.5}
            fill="none"
            style={gear === "moving" ? { animation: "shipGear 0.8s steps(1) infinite" } : undefined}
          >
            <path d={`M${W / 2 - 10} ${SHIP.y + SHIP.h + 6}h20M${W / 2} ${SHIP.y + SHIP.h + 6}v5`} />
            <circle cx={W / 2 - 10} cy={SHIP.y + SHIP.h + 12} r={2.5} />
            <circle cx={W / 2 + 10} cy={SHIP.y + SHIP.h + 12} r={2.5} />
          </g>
        )}
      </svg>

      <Side align="left" label={widget.label} value={shieldText} color={total} theme={t} />
      <Side align="right" label="HULL" value={hullText} color={hullColor ?? (hull ? themeColor(t, widget.accent, g.fill) : c("textDim"))} theme={t} />
    </Box>
  );
}

function Side({ align, label, value, color, theme: t }) {
  return (
    <Box
      sx={{
        position: "absolute",
        bottom: 0,
        [align]: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: align === "left" ? "flex-start" : "flex-end",
        lineHeight: 1.15,
      }}
    >
      <Box sx={{ color: "text.primary", fontSize: "0.7rem", fontWeight: 700, letterSpacing: t.button.letterSpacing }}>
        {label}
      </Box>
      <Box data-value sx={{ color, fontSize: "1.05rem", fontWeight: 700, whiteSpace: "nowrap" }}>{value}</Box>
    </Box>
  );
}
