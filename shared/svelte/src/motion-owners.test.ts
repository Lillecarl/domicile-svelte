// Whether the user wants less motion has one answer, in motion.ts, so no
// animation can forget to ask or ask differently.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");

const ALLOWED: Readonly<Record<string, string>> = {
  "shared/svelte/src/motion.ts": "the answer's own home",
  "shared/theme/src/Root.svelte": "zeroes every CSS transition",
  "shared/portals/src/Snap.svelte": "a CSS animation with a still version of its own",
  "shared/bar-network/src/WifiSection.svelte": "a CSS spinner that stops",
};

const RAW = /prefers-reduced-motion|svelte\/motion|svelte\/transition/;

const sources = (): string[] =>
  [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts"),
  );

test("only motion.ts asks whether the user wants less motion", () => {
  const all = sources();
  expect(all.length).toBeGreaterThan(200);
  const raw = all.filter((path) => RAW.test(readFileSync(join(ROOT, path), "utf8")));
  expect(raw.filter((path) => !(path in ALLOWED))).toEqual([]);
});

test("every allowed file still asks", () => {
  const stale = Object.keys(ALLOWED).filter((path) => !RAW.test(readFileSync(join(ROOT, path), "utf8")));
  expect(stale).toEqual([]);
});
