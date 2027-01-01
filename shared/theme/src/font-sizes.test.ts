import { expect, test } from "bun:test";
import { join } from "node:path";

// Text takes its size from Root's tokens (--ui-text-small, --ui-text,
// --ui-text-title, --ui-text-heading, --ui-text-display), so a phone gets its
// own sizes. From 32px up a size draws a picture, such as the home clock, and
// stays a number.
const ROOT = join(import.meta.dir, "../../..");
const SMALL_PX = /font(?:-size)?:[^;"\n]*?(?<![\d.])(\d+(?:\.\d+)?)px/g;
// A rem is the engine's own 16px, which no setting changes.
const REM = /font(?:-size)?:[^;"\n]*?(?<![\d.])(\d+(?:\.\d+)?)rem/g;

const textSizes = async (): Promise<Map<string, string[]>> => {
  const found = new Map<string, string[]>();
  for await (const path of new Bun.Glob("{desktop,extensions,mobile,shared}/**/src/**/*.{svelte,ts}").scan({
    cwd: ROOT,
  })) {
    if (path.includes("node_modules") || path.endsWith(".test.ts")) continue;
    const text = await Bun.file(join(ROOT, path)).text();
    const sizes = [
      ...[...text.matchAll(SMALL_PX)].map(([, px]) => Number(px)),
      ...[...text.matchAll(REM)].map(([, rem]) => Number(rem) * 16),
    ]
      .filter((px) => px < 32)
      .map(String);
    if (sizes.length > 0) found.set(path, sizes);
  }
  return found;
};

test("text below 32px takes its size from a theme token", async () => {
  const fixed = [...(await textSizes())].map(([path, sizes]) => `${path}: ${sizes.join(", ")}px`);
  expect(fixed).toEqual([]);
});

test("the size rule sees a px size in `font` and `font-size`", () => {
  const sizes = (css: string) => [...css.matchAll(SMALL_PX)].map(([, px]) => px);
  expect(sizes("font-size: 13px;")).toEqual(["13"]);
  expect(sizes("font: 600 12.5px var(--ui-font);")).toEqual(["12.5"]);
  expect(sizes("font-size: var(--ui-text);")).toEqual([]);
});
