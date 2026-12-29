import { expect, test } from "bun:test";

import {
  G2,
  G3,
  G4,
  G5,
  modesOf,
  preferredChoices,
  supportedModesOf,
  switchable,
  toggled,
  withPreferred,
} from "./modes";

// A modem that allows every mix of 2G to 4G, preferring any one of them or none.
const mixes = [G2, G3, G4, G2 | G3, G2 | G4, G3 | G4, G2 | G3 | G4];
const SUPPORTED = mixes.flatMap((allowed) =>
  [0, G2, G3, G4]
    .filter((preferred) => preferred === 0 || (allowed & preferred) !== 0)
    .filter((preferred) => preferred === 0 || allowed !== preferred)
    .map((preferred) => ({ allowed, preferred })),
);

test("reads ModemManager's (uu) and a(uu) as they come over the bus", () => {
  expect(modesOf([G2 | G4, G4])).toEqual({ allowed: G2 | G4, preferred: G4 });
  expect(modesOf("x")).toBeUndefined();
  expect(supportedModesOf([[G2, 0], ["x"], [G4, 0]])).toEqual([
    { allowed: G2, preferred: 0 },
    { allowed: G4, preferred: 0 },
  ]);
  expect(supportedModesOf(undefined)).toEqual([]);
});

test("offers a switch for each radio mode the modem allows in some mix, slowest first", () => {
  expect(switchable(SUPPORTED)).toEqual([G2, G3, G4]);
  expect(switchable([{ allowed: G4 | G5 | 1, preferred: G5 }])).toEqual([G4, G5]);
});

test("a switch keeps the preferred mode while the modem offers it", () => {
  const now = { allowed: G2 | G3 | G4, preferred: G3 };
  expect(toggled(now, SUPPORTED, G2, false)).toEqual({ allowed: G3 | G4, preferred: G3 });
});

test("dropping the preferred mode prefers the fastest left", () => {
  expect(toggled({ allowed: G2 | G3 | G4, preferred: G4 }, SUPPORTED, G4, false)).toEqual({
    allowed: G2 | G3,
    preferred: G3,
  });
});

test("one mode left has no preference", () => {
  expect(toggled({ allowed: G3 | G4, preferred: G4 }, SUPPORTED, G3, false)).toEqual({ allowed: G4, preferred: 0 });
});

test("the last mode stays on, and a mix the modem lacks is refused", () => {
  expect(toggled({ allowed: G4, preferred: 0 }, SUPPORTED, G4, false)).toBeUndefined();
  expect(toggled({ allowed: G4, preferred: 0 }, SUPPORTED, G5, true)).toBeUndefined();
});

test("the preferred choices are those the modem offers with the modes allowed now", () => {
  expect(preferredChoices({ allowed: G2 | G4, preferred: G4 }, SUPPORTED)).toEqual([0, G2, G4]);
  expect(withPreferred({ allowed: G2 | G4, preferred: G4 }, SUPPORTED, G2)).toEqual({
    allowed: G2 | G4,
    preferred: G2,
  });
  expect(withPreferred({ allowed: G2 | G4, preferred: G4 }, SUPPORTED, G3)).toBeUndefined();
});
