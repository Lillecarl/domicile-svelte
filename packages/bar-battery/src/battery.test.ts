import { expect, test } from "bun:test";

import type { Battery } from "@domicile-desktop/system-battery/battery";

import { durationOf, iconOf, isLow, labelOf, percentOf } from "./battery";

const battery = (charge: number, more: Partial<Battery> = {}): Battery => ({ charge, charging: false, ...more });

test("the charge shows in whole percent", () => {
  expect(percentOf(battery(0.547))).toBe(55);
  expect(percentOf(battery(1))).toBe(100);
});

test("the icon fills in tenths, with a bolt while charging", () => {
  expect(iconOf(battery(0))).toBe("\u{f008e}");
  expect(iconOf(battery(0.54))).toBe("\u{f007e}");
  expect(iconOf(battery(1))).toBe("\u{f0079}");
  expect(iconOf(battery(0.54, { charging: true }))).toBe("\u{f089d}");
  expect(iconOf(battery(1.2, { charging: true }))).toBe("\u{f0085}");
});

test("a battery is low only while it drains", () => {
  expect(isLow(battery(0.15))).toBe(true);
  expect(isLow(battery(0.16))).toBe(false);
  expect(isLow(battery(0.05, { charging: true }))).toBe(false);
});

test("the time left reads in hours and minutes", () => {
  expect(durationOf(45 * 60)).toBe("45 min");
  expect(durationOf(2 * 3600 + 5 * 60 + 20)).toBe("2 h 05 min");
  expect(durationOf(59 * 60 + 40)).toBe("1 h 00 min");
});

test("the tooltip says the charge and whether it charges or how long it lasts", () => {
  expect(labelOf(battery(0.5, { charging: true }))).toBe("Battery 50%, charging");
  expect(labelOf(battery(0.5, { secondsLeft: 3600 }))).toBe("Battery 50%, 1 h 00 min left");
  expect(labelOf(battery(0.5))).toBe("Battery 50%");
});
