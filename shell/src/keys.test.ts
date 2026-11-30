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

test("no chord is bound twice", () => {
  const chords = keys.map(({ chord }) => chord);
  expect(chords.filter((chord, index) => chords.indexOf(chord) !== index)).toEqual([]);
});

test("every binding says what it does", () => {
  expect(keys.filter(({ label }) => label === "")).toEqual([]);
});
