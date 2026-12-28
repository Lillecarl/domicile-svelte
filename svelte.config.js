// One config for every package. Each vite.config.ts names it (the plugin
// looks only in its own root); svelte-check, eslint-plugin-svelte and editors
// find it by walking up.
import { relative } from "node:path";

const root = import.meta.dirname;

/** @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig} */
export default {
  compilerOptions: {
    // Domicile's document has no <link> for a stylesheet, so components
    // inject their own <style> instead of Vite extracting a CSS file.
    css: "injected",
    // The compiler gets absolute paths, and its default hash takes the path,
    // so a build in Nix's sandbox and one in a checkout would scope classes
    // differently. Hash the path inside the repository instead.
    cssHash: ({ hash, css, filename }) =>
      `svelte-${hash(filename && filename !== "(unknown)" ? relative(root, filename) : css)}`,
  },
  vitePlugin: {
    // Runes only, for our components; a dependency keeps its own mode.
    dynamicCompileOptions: ({ filename }) => (filename.includes("/node_modules/") ? undefined : { runes: true }),
  },
};
