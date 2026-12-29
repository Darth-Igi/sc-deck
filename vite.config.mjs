import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Content-Security-Policy of all pages: only bundled files, no network.
// Inline styles are needed by emotion (MUI). Build only - the dev server
// injects inline scripts and talks over a websocket.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const csp = {
  name: "sc-deck-csp",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  root: "src",
  base: "./", // important: relative paths, otherwise Electron can't find the assets (file://)
  plugins: [react(), csp],
  resolve: {
    alias: {
      // local ship outlines (src/ships/index.js); the UI suite
      // test/shipOutline.render.test.py builds with its own fixtures
      "@ship-assets": process.env.SCDECK_SHIP_ASSETS || fileURLToPath(new URL("./src/ships/assets", import.meta.url)),
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    modulePreload: { polyfill: false }, // Electron's Chromium has it built in
    rolldownOptions: { input: ["src/index.html", "src/settings.html", "src/editor.html"] },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
