import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// The shell's build, for greetd's greeter: see ../../desktop/greeter/vite.config.ts.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: "src/index.ts",
      output: { entryFileNames: "greeter.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ compilerOptions: { css: "injected" } })],
});
