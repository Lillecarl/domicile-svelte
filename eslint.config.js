import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

import svelteConfig from "./svelte.config.js";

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
  // Positions on the page are desk coordinates, and a screen places what is
  // fixed in it from its own corner. Read them through @domicile-svelte/svelte's
  // pointerAt, rectOf and screenOf, which type the space, and cross with toScreen.
  {
    // A browser extension runs in a page, which has no screens.
    ignores: ["shared/svelte/src/screen.ts", "extensions/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[property.name=/^(innerWidth|innerHeight|outerWidth|outerHeight)$/][object.name=/^(window|globalThis|self)$/]",
          message: "The window's size is the desk's: use deskArea from @domicile-svelte/svelte.",
        },
        {
          selector:
            "MemberExpression[property.name=/^(clientX|clientY|pageX|pageY|screenX|screenY|getBoundingClientRect|getClientRects|elementFromPoint|elementsFromPoint)$/]",
          message: "A raw page position has no space: use pointerAt, rectOf or elementAt from @domicile-svelte/svelte.",
        },
        {
          selector: "ObjectPattern > Property[key.name=/^(clientX|clientY|pageX|pageY|screenX|screenY)$/]",
          message: "A raw page position has no space: use pointerAt from @domicile-svelte/svelte.",
        },
      ],
      "no-restricted-globals": [
        "error",
        { name: "innerWidth", message: "The window's size is the desk's: use deskArea from @domicile-svelte/svelte." },
        { name: "innerHeight", message: "The window's size is the desk's: use deskArea from @domicile-svelte/svelte." },
      ],
      "no-restricted-imports": [
        "error",
        {
          name: "svelte/reactivity/window",
          importNames: ["innerWidth", "innerHeight"],
          message: "The window's size is the desk's: use deskArea from @domicile-svelte/svelte.",
        },
      ],
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts"],
    languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: [".svelte"], svelteConfig } },
  },
  {
    files: ["extensions/**/*.js"],
    languageOptions: { globals: globals.webextensions },
  },
);
