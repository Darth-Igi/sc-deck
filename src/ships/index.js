// Local ship outlines (docs/adr/0018): src/ships/assets/<CLASS>.svg, CLASS =
// vehicle class or a prefix of it, like the logos ("AEGS_Gladius.svg" also
// serves AEGS_Gladius_Valiant). The folder is gitignored and belongs to the
// user, hence a glob: a checkout without files still builds.
// "@ship-assets" is a Vite alias (vite.config.mjs); the UI suite
// test/shipOutline.render.test.py points it at test/fixtures/ships.
// Every file is parsed into path data and checked (parseShipSvg); the
// markup itself never reaches the DOM. Renderer-only (Vite).
import { parseShipSvg } from "../themes/silhouettes";

const files = import.meta.glob("@ship-assets/*.svg", { eager: true, query: "?raw", import: "default" });

export const LOCAL_OUTLINES = {};
for (const [file, svg] of Object.entries(files)) {
  const outline = parseShipSvg(svg);
  const key = file.slice(file.lastIndexOf("/") + 1, -".svg".length);
  if (outline) LOCAL_OUTLINES[key] = outline;
  else console.warn(`[ships] ${key}.svg: no valid viewBox or <path class="hull"> - skipped`);
}
