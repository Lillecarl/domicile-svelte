import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// An app module: one file whose `main` the desktop calls. Components inject
// their own <style>, as there is no <link> for a stylesheet; xterm's own
// stylesheet comes in as text for the same reason.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    // One file, loaded from disk, never split: load-shell and croshome take a
    // single file. The limit sits above today's size, to catch growth.
    chunkSizeWarningLimit: 1024,
    rollupOptions: {
      input: "src/main.ts",
      output: { entryFileNames: "terminal.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ configFile: "../../svelte.config.js" })],
});
