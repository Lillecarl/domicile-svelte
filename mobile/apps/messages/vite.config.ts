import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// An app module: one file whose `main` the desktop calls. Components inject
// their own <style>, as there is no <link> for a stylesheet. `--mode demo`
// builds messages-demo.js, the app on a FakeModem, to try with no SIM.
export default defineConfig(({ mode }) => ({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: mode !== "demo",
    rollupOptions: {
      input: mode === "demo" ? "src/demo.ts" : "src/main.ts",
      output: { entryFileNames: mode === "demo" ? "messages-demo.js" : "messages.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ configFile: "../../../svelte.config.js" })],
}));
