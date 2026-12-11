import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["**/node_modules/", "**/dist/", ".fork-sdk/", "shell/"] },
  js.configs.recommended,
  ts.configs.recommended,
  svelte.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // TypeScript checks names, and knows the engine's own globals (HTMLWebViewElement) this rule does not.
      "no-undef": "off",
      // `let { strip, env } = ...` where only strip changes.
      "prefer-const": ["error", { destructuring: "all" }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
      // The rule flags every Map, Set and Date in a .svelte file. Most here are effect bookkeeping
      // (what was told, asked or timed) or a fresh value assigned whole to $state; a SvelteMap there
      // makes the effect that writes it depend on it and loop. SvelteMap/SvelteSet only where a
      // template or $derived reads the collection itself (see AGENTS.md).
      "svelte/prefer-svelte-reactivity": "off",
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts"],
    languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: [".svelte"] } },
  },
  {
    files: ["extensions/**/*.js"],
    languageOptions: { globals: globals.webextensions },
  },
);
