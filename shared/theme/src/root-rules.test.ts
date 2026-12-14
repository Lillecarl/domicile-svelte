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

const sources = async (): Promise<Map<string, string>> => {
  const found = new Map<string, string>();
  for await (const path of new Bun.Glob("{desktop,mobile,shared}/**/src/**/*.{svelte,ts}").scan({ cwd: ROOT })) {
    if (path.includes("node_modules") || path === OWNER || path.endsWith(".test.ts")) continue;
    found.set(path, await Bun.file(join(ROOT, path)).text());
  }
  return found;
};

for (const { what, marker } of RULES) {
  test(`only Root draws ${what}`, async () => {
    const copies = [...(await sources())].filter(([, text]) => text.includes(marker)).map(([path]) => path);
    expect(copies).toEqual([]);
  });
}

const layers = async (): Promise<[string, number][]> =>
  [...(await Bun.file(join(ROOT, OWNER)).text()).matchAll(/--layer-([a-z]+): (\d+);/g)].map(([, name, value]) => [
    name!,
    Number(value),
  ]);

test("Root lists the desk's layers lowest first", async () => {
  const values = (await layers()).map(([, value]) => value);
  expect(values.length).toBeGreaterThan(0);
  expect(values).toEqual(values.toSorted((a, b) => a - b));
  expect(new Set(values).size).toBe(values.length);
});

// Below 10 a number orders things inside one component; from 10 up it places
// them on the desk, against every other component, and needs a named layer.
test("a desk-wide z-index names one of Root's layers", async () => {
  const known = new Set((await layers()).map(([name]) => name));
  const wrong: string[] = [];
  for (const [path, text] of await sources()) {
    for (const [, value] of text.matchAll(/z-?index:\s*"?([^;",\n]+)/gi)) {
      const named = /^var\(--layer-([a-z]+)\)$/.exec(value!.trim());
      if (named ? !known.has(named[1]!) : !(Number(value) < 10)) wrong.push(`${path}: ${value}`);
    }
  }
  expect(wrong).toEqual([]);
});
