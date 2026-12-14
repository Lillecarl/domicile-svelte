import { expect, test } from "bun:test";
import { join } from "node:path";

// Root.svelte owns the one `.visually-hidden` rule. A component's own copy
// drifts from it, and a copy named `.hidden` collides with Tile's and TabStrip's.
const ROOT = join(import.meta.dir, "../../..");

test("only Root draws text for a screen reader alone", async () => {
  const copies: string[] = [];
  for await (const path of new Bun.Glob("{desktop,mobile,shared}/**/src/**/*.svelte").scan({ cwd: ROOT })) {
    if (path.includes("node_modules") || path === "shared/theme/src/Root.svelte") continue;
    if ((await Bun.file(join(ROOT, path)).text()).includes("clip-path: inset(50%)")) copies.push(path);
  }
  expect(copies).toEqual([]);
});
