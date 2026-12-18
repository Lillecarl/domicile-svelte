// A field focuses itself with typing.ts's typeNow, never `autofocus`: the
// engine enables no editor for it, so the on-screen keyboard stays down.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");
const AUTOFOCUS = /<(input|textarea)\b[^>]*\sautofocus\b/;

test("no field focuses itself with autofocus", () => {
  const all = [...new Glob("{desktop,mobile,shared}/**/src/**/*.svelte").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules"),
  );
  expect(all.length).toBeGreaterThan(100);
  const raw = all.filter((path) => AUTOFOCUS.test(readFileSync(join(ROOT, path), "utf8")));
  expect(raw).toEqual([]);
});
