import { expect, test } from "bun:test";

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";

import { WindowManager } from "@domicile-svelte/windows/manager";

import { keysOf } from "./keys";

const keys = keysOf({
  domicile: {} as Domicile,
  layout: new WindowManager(() => undefined),
  openApps: () => undefined,
  findWindow: () => undefined,
  clipboard: () => undefined,
  toggleExplorer: () => undefined,
  keymap: () => undefined,
  volume: () => undefined,
  media: () => undefined,
});

// A table may bind a chord the root binds too: that is what a table is for.
test("no chord is bound twice in one key table", () => {
  const chords = keys.map(({ chord, table }) => `${table ?? "root"} ${chord}`);
  expect(chords.filter((chord, index) => chords.indexOf(chord) !== index)).toEqual([]);
});

// A VM viewer holds the desktop's shortcuts; one chord must still reach the
// shell, to take that hold away.
test("Meta+Escape works in a window that holds the shortcuts", () => {
  const escape = keys.find(({ chord }) => chord === "Meta+Escape");
  expect(escape?.whileInhibited).toBe(true);
});

test("every binding says what it does", () => {
  expect(keys.filter(({ label }) => label === "")).toEqual([]);
});
