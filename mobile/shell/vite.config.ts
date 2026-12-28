import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";

import { options } from "./src/options";

// Beside shell.js, for the Settings app's Shell page.
const optionsJson: Plugin = {
  name: "options-json",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "options.json", source: `${JSON.stringify(options, null, 2)}\n` });
  },
};

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    // One file, loaded from disk, never split: load-shell and croshome take a
    // single file. The limit sits above today's size, to catch growth.
    chunkSizeWarningLimit: 1280,
    rollupOptions: {
      input: "src/index.ts",
      output: { entryFileNames: "shell.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ configFile: "../../svelte.config.js" }), optionsJson],
});
