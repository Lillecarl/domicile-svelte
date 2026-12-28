import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// The probe shell scripts/touchpad-probe.py loads on a nested desk.
export default defineConfig({
  base: "./",
  root: import.meta.dirname,
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: `${import.meta.dirname}/index.ts`,
      output: { entryFileNames: "shell.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ configFile: "../../../svelte.config.js" })],
});
