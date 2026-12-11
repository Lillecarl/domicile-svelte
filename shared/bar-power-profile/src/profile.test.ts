import { expect, test } from "bun:test";

import { labelOf, nextOf, profilesOf } from "./profile";

const v = (signature: string, value: unknown) => ({ signature, value });
const entry = (name: string) => ({ Profile: v("s", name), Driver: v("s", "amd_pstate") });

test("the daemon's properties give the profile in use and the rest, in power order", () => {
  const read = profilesOf({
    ActiveProfile: v("s", "balanced"),
    Profiles: v("aa{sv}", [entry("performance"), entry("balanced"), entry("power-saver")]),
  });
  expect(read).toEqual({ active: "balanced", names: ["power-saver", "balanced", "performance"] });
});

test("no ActiveProfile reads as unknown", () => {
  expect(profilesOf({})).toBeUndefined();
});

test("a press steps to the next profile and wraps round", () => {
  const names = ["power-saver", "balanced", "performance"];
  expect(nextOf({ active: "power-saver", names })).toBe("balanced");
  expect(nextOf({ active: "performance", names })).toBe("power-saver");
  expect(nextOf({ active: "balanced", names: ["balanced"] })).toBeUndefined();
});

test("labels", () => {
  expect(labelOf("power-saver")).toBe("Power saver");
  expect(labelOf("custom")).toBe("custom");
});
