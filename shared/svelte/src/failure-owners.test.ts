// A Result's failure is logged through failure.ts, so the desk log names it.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");

// An Err handler that hands the failure itself to the console, as its last word.
const RAW = /Err: \((\w+)\)(: [\w<>]+)? => \{?\s*console\.(error|warn|log)\([^;\n]*?, \1\)/;

const sources = (): string[] =>
  [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts"),
  );

test("no Err handler logs the failure object itself", () => {
  const all = sources();
  expect(all.length).toBeGreaterThan(200);
  expect(all.filter((path) => RAW.test(readFileSync(join(ROOT, path), "utf8")))).toEqual([]);
});
