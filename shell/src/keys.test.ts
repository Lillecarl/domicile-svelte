import { expect, test } from "bun:test";

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";

import { keysOf } from "./keys";

const keys = keysOf({
  domicile: {} as Domicile,
  layout: () => undefined,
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

test("every binding says what it does", () => {
  expect(keys.filter(({ label }) => label === "")).toEqual([]);
});
