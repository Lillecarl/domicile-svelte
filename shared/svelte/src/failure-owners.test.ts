// A failure is logged through failure.ts, so the desk log names it.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");

// A handler (an Err branch, a .catch, a stored callback) that hands the
// failure itself to the console as its last word: the engine writes a desk
// error as "[object Object]".
const RAW = /\(((?:\w*[eE]rror|err|e|reason))(?:: [\w<>]+)?\) => \{?\s*console\.(?:error|warn|log)\([^;\n]*?, \1\)/;

const sources = (): string[] =>
  [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts"),
  );

test("the guard catches each form a handler takes", () => {
  for (const form of [
    'Err: (error) => console.error("[x]", error)',
    '.catch((error: unknown) => console.error("[x]", key, error))',
    'Err: async (error) => console.error("[x]", error)',
    "const f = (error: unknown) => {\n  console.warn(`[x] ${what}`, error);",
  ]) {
    expect(RAW.test(form)).toBe(true);
  }
  for (const form of [
    '.catch(failed("[x]", key))',
    '(error) => console.warn("[x]", describe(error))',
    '(message) => console.warn("[x]", message)',
  ]) {
    expect(RAW.test(form)).toBe(false);
  }
});

test("no handler logs the failure object itself", () => {
  const all = sources();
  expect(all.length).toBeGreaterThan(200);
  expect(all.filter((path) => RAW.test(readFileSync(join(ROOT, path), "utf8")))).toEqual([]);
});
