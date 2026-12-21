import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The studio talks to the Go backend under VITE_API_BASE_URL; with the
// default proxy setup requests to /admin/api/v1 are forwarded to the
// backend so cookies stay first-party.
export default defineConfig({
  plugins: [react()],
  base: "/admin/",
  // Carry the row-spacing decision alongside each layout rule, including
  // responsive overrides. No DOM measurements or per-field observers.
  css: {
    postcss: {
      plugins: [{
        postcssPlugin: "studio-field-spacing",
        Declaration(decl) {
          if (decl.prop !== "gap" && decl.prop !== "row-gap") return;
          const row = decl.value.trim().split(/\s+/)[0];
          const empty = /^(?:0(?:px|em|rem|%)?|normal|initial|unset)$/.test(row);
          decl.cloneAfter({ prop: "--studio-label-bottom", value: empty ? "initial" : "0px" });
        },
      }],
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      "/admin/api/v1": {
        target: "http://localhost:8080",
        changeOrigin: false,
      },
    },
  },
});
