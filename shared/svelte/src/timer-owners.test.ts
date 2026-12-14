// Every timer goes through timers.ts, so each one has an owner that stops it.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");

const ALLOWED: Readonly<Record<string, string>> = {
  "shared/svelte/src/timers.ts": "the timers' own home",
};

const RAW = /\bset(Timeout|Interval)\(/;

const sources = (): string[] =>
  [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts"),
  );

test("only timers.ts starts a raw timer", () => {
  const all = sources();
  expect(all.length).toBeGreaterThan(200);
  const raw = all.filter((path) => RAW.test(readFileSync(join(ROOT, path), "utf8")));
  expect(raw.filter((path) => !(path in ALLOWED)).map((path) => relative(".", path))).toEqual([]);
});

test("every allowed file still starts a raw timer", () => {
  const stale = Object.keys(ALLOWED).filter((path) => !RAW.test(readFileSync(join(ROOT, path), "utf8")));
  expect(stale).toEqual([]);
});
