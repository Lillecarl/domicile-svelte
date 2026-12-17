// Only these move the keyboard between the shell's page and the windows by
// hand. Every other surface claims it through `useKeyboard`, so none can close
// and keep the keys.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");

const ALLOWED: Readonly<Record<string, string>> = {
  "shared/svelte/src/keyboard.ts": "the keyboard's own home",
  "shared/windows/src/window-host.svelte.ts": "a layout's host gives the keys to the windows it draws",
  "shared/windows/src/focus.ts": "the layout's focus of native windows",
  "shared/greeter/src/Greeter.svelte": "the greeter has no windows to give the keys back to",
  "mobile/shell/src/Phone.svelte": "Home takes the keys again as each app closes: see homeTakesKeys",
};

const MOVES = /\bfocusShell\b|\bwindows\.focus\(/;

const sources = (): string[] =>
  [...new Glob("{desktop,mobile,shared}/**/src/**/*.{ts,svelte}").scanSync({ cwd: ROOT })].filter(
    (path) => !path.includes("node_modules") && !path.endsWith(".test.ts"),
  );

test("only the allowed files move the keyboard by hand", () => {
  const all = sources();
  expect(all.length).toBeGreaterThan(200);
  const moving = all.filter((path) => MOVES.test(readFileSync(join(ROOT, path), "utf8")));
  expect(moving.filter((path) => !(path in ALLOWED)).map((path) => relative(".", path))).toEqual([]);
});

test("every allowed file still moves the keyboard by hand", () => {
  const stale = Object.keys(ALLOWED).filter((path) => !MOVES.test(readFileSync(join(ROOT, path), "utf8")));
  expect(stale).toEqual([]);
});
