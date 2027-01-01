import { expect, test } from "bun:test";
import { join } from "node:path";

// The theme owns these looks. A component's own copy drifts from it.
const ROOT = join(import.meta.dir, "../../..");
const OWNER = "shared/theme/src/Root.svelte";
const SWITCH = "shared/theme/src/Switch.svelte";
const MODAL = "shared/theme/src/Modal.svelte";

const RULES: { what: string; marker: string; owner: string; also?: string[] }[] = [
  // A copy named `.hidden` also collides with Tile's and TabStrip's.
  { what: "text for a screen reader alone", marker: "clip-path: inset(50%)", owner: OWNER },
  // An element with role="tooltip" takes the look; its owner only places it.
  { what: "a tooltip's look", marker: "--ui-tooltip-", owner: OWNER },
  // A small control takes the `hit` class instead.
  { what: "a press area larger than the control", marker: "(100% - var(--ui-target))", owner: OWNER },
  { what: "an on/off switch", marker: 'role="switch"', owner: SWITCH },
  { what: "an on/off switch", marker: "input:checked + ", owner: SWITCH },
  // A card's own claim would sit under Modal's and lose the keys to it.
  // Frozen covers the screen with no card: a screenshot, not a question.
  { what: "a dialog over the desk", marker: "aria-modal", owner: MODAL, also: ["shared/portals/src/Frozen.svelte"] },
];

const sources = async (): Promise<Map<string, string>> => {
  const found = new Map<string, string>();
  for await (const path of new Bun.Glob("{desktop,mobile,shared}/**/src/**/*.{svelte,ts}").scan({ cwd: ROOT })) {
    if (path.includes("node_modules") || path.endsWith(".test.ts")) continue;
    found.set(path, await Bun.file(join(ROOT, path)).text());
  }
  return found;
};

for (const { what, marker, owner, also = [] } of RULES) {
  test(`only ${owner} draws ${what}, marked ${marker}`, async () => {
    const all = await sources();
    expect(all.get(owner)).toContain(marker);
    const copies = [...all]
      .filter(([path, text]) => path !== owner && !also.includes(path) && text.includes(marker))
      .map(([path]) => path);
    expect(copies).toEqual([]);
  });
}

// Without it none of the shell's colours reach the page, and a look made of them is see-through.
test("every app that draws Root wears the shell's theme", async () => {
  const apps = [...(await sources())].filter(
    ([path, text]) => /^(mobile\/apps|shared\/terminal)\//.test(path) && /<Root\b/.test(text),
  );
  expect(apps.length).toBeGreaterThan(3);
  expect(apps.filter(([, text]) => !text.includes("followPageTheme(")).map(([path]) => path)).toEqual([]);
});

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
