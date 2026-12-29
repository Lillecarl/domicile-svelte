/**
 * The bun test preload for component tests: a DOM (happy-dom) on the
 * globals, and `.svelte`, `.svelte.ts` and `.svelte.test.ts` files compiled
 * by Svelte's own compiler, so runes work in components and in tests.
 * Runs with the `browser` condition (the root package.json `test`): without it
 * `svelte` resolves to its server build, where `mount` throws.
 */
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { plugin } from "bun";
import { compile, compileModule } from "svelte/compiler";

GlobalRegistrator.register();

const transpiler = new Bun.Transpiler({ loader: "ts" });

plugin({
  name: "svelte",
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
      const { js } = compile(await Bun.file(path).text(), {
        filename: path,
        generate: "client",
        css: "injected",
        dev: true,
      });
      return { contents: js.code, loader: "js" };
    });
    build.onLoad({ filter: /\.svelte(\.test)?\.ts$/ }, async ({ path }) => {
      const source = transpiler.transformSync(await Bun.file(path).text());
      const { js } = compileModule(source, { filename: path, generate: "client", dev: true });
      return { contents: js.code, loader: "js" };
    });
  },
});
