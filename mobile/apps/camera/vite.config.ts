import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// An app module: one file whose `main` the desktop calls. Components inject
// their own <style>, as there is no <link> for a stylesheet.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    // One file has no place for an asset beside it, so each goes inline.
    assetsInlineLimit: () => true,
    rollupOptions: {
      input: "src/main.ts",
      output: { entryFileNames: "camera.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ configFile: "../../../svelte.config.js" })],
});
