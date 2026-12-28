import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// The shell's build, for greetd's greeter: see ../../desktop/greeter/vite.config.ts.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    // One file, loaded from disk, never split: load-shell and croshome take a
    // single file. The limit sits above today's size, to catch growth.
    chunkSizeWarningLimit: 768,
    rollupOptions: {
      input: "src/index.ts",
      output: { entryFileNames: "greeter.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [svelte({ configFile: "../../svelte.config.js" })],
});
