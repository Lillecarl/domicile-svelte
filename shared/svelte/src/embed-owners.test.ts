// Every embedded view is made in embed.ts or marked from it, so none can
// forget `resizing` and make the shell wait for a page while it moves.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");
const HOME = "shared/svelte/src/embed.ts";

const sources = (): string[] =>
  [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts") && path !== HOME,
  );

const MADE = /createElement\(\s*["'](webview|app)["']/;
const ATTRIBUTE = /["']resizing["']/;
// A tag that opens a line of markup, up to its closing tag; comments name
// them mid-line. Not up to the first `>`: an attachment's `=>` has one.
const TAG = /^\s*<(app|webview)[\s>][\s\S]*?<\/\1>/gm;

test("only embed.ts makes a view or writes its resizing attribute", () => {
  const all = sources();
  expect(all.length).toBeGreaterThan(200);
  const raw = all.filter((path) => {
    const text = readFileSync(join(ROOT, path), "utf8");
    return MADE.test(text) || ATTRIBUTE.test(text);
  });
  expect(raw).toEqual([]);
});

test("every view in markup is marked while it moves", () => {
  const unmarked = sources().flatMap((path) =>
    path.endsWith(".svelte")
      ? [...readFileSync(join(ROOT, path), "utf8").matchAll(TAG)]
          .map(([tag]) => tag)
          .filter((tag) => !tag.includes("{@attach marksMoving("))
          .map((tag) => `${path}: ${tag}`)
      : [],
  );
  expect(unmarked).toEqual([]);
});
