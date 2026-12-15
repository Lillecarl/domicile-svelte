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

// A view sleeps only as presence.ts decides: hidden by hand, it would show
// nothing in its tile, or wake where the shell meant it to sleep.
const HIDES = /\.style\.visibility\b|\.frozen\s*=[^=]|(?<!class=)["']asleep["']/;
const DECIDES = new Set(["shared/windows/src/presence.ts", "shared/windows/src/presence.svelte.ts"]);

test("only presence.ts puts a view to sleep, and only embed.ts hides it", () => {
  const raw = sources().filter((path) => !DECIDES.has(path) && HIDES.test(readFileSync(join(ROOT, path), "utf8")));
  expect(raw).toEqual([]);
});

test("every view in markup takes its motion", () => {
  const unmarked = sources().flatMap((path) =>
    path.endsWith(".svelte")
      ? [...readFileSync(join(ROOT, path), "utf8").matchAll(TAG)]
          .map(([tag]) => tag)
          .filter((tag) => !tag.includes("{@attach marksMotion("))
          .map((tag) => `${path}: ${tag}`)
      : [],
  );
  expect(unmarked).toEqual([]);
});
