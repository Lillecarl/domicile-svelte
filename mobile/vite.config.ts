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

// Domicile's document has no <link> for a stylesheet, so components inject
// their own <style> instead of Vite extracting a CSS file.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: "src/index.ts",
      output: { entryFileNames: "shell.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ compilerOptions: { css: "injected" } }), optionsJson],
});
