// Every surface closes on an outside press through outside.ts, so a press on
// the on-screen keyboard never closes the panel it types into (#86).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");
const HOME = "shared/svelte/src/outside.ts";

const DOCUMENT_PRESS = /document\.addEventListener\(\s*["']pointerdown["']/;

test("only outside.ts listens for presses on the whole document", () => {
  const all = [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts") && path !== HOME,
  );
  expect(all.length).toBeGreaterThan(200);
  const raw = all.filter((path) => DOCUMENT_PRESS.test(readFileSync(join(ROOT, path), "utf8")));
  expect(raw).toEqual([]);
});
