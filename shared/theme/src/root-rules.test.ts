import { expect, test } from "bun:test";
import { join } from "node:path";

// Root.svelte owns these rules. A component's own copy drifts from it.
const ROOT = join(import.meta.dir, "../../..");
const OWNER = "shared/theme/src/Root.svelte";

const RULES = [
  // A copy named `.hidden` also collides with Tile's and TabStrip's.
  { what: "text for a screen reader alone", marker: "clip-path: inset(50%)" },
  // An element with role="tooltip" takes the look; its owner only places it.
  { what: "a tooltip's look", marker: "--ui-tooltip-" },
];

for (const { what, marker } of RULES) {
  test(`only Root draws ${what}`, async () => {
    const copies: string[] = [];
    for await (const path of new Bun.Glob("{desktop,mobile,shared}/**/src/**/*.{svelte,ts}").scan({ cwd: ROOT })) {
      if (path.includes("node_modules") || path === OWNER || path.endsWith(".test.ts")) continue;
      if ((await Bun.file(join(ROOT, path)).text()).includes(marker)) copies.push(path);
    }
    expect(copies).toEqual([]);
  });
}
