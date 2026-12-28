import { expect, test } from "bun:test";

import type { Battery } from "@domicile-desktop/system-battery/battery";
import {
  mdBattery,
  mdBattery50,
  mdBattery80,
  mdBatteryArrowUp,
  mdBatteryCharging100,
  mdBatteryCharging50,
  mdBatteryOutline,
  mdPowerPlugOutline,
} from "@domicile-svelte/theme/glyphs";

import { durationOf, iconOf, isCritical, isLow, labelOf, percentOf, warningOf } from "./battery";

const battery = (charge: number, more: Partial<Battery> = {}): Battery => ({ charge, charging: false, ...more });

test("the charge shows in whole percent", () => {
  expect(percentOf(battery(0.547))).toBe(55);
  expect(percentOf(battery(1))).toBe(100);
});

test("the icon fills in tenths, with a bolt while charging", () => {
  expect(iconOf(battery(0))).toBe(mdBatteryOutline);
  expect(iconOf(battery(0.54))).toBe(mdBattery50);
  expect(iconOf(battery(1))).toBe(mdBattery);
  expect(iconOf(battery(0.54, { charging: true }))).toBe(mdBatteryCharging50);
  expect(iconOf(battery(1.2, { charging: true }))).toBe(mdBatteryCharging100);
});

test("a battery is low only while it drains", () => {
  expect(isLow(battery(0.15))).toBe(true);
  expect(isLow(battery(0.16))).toBe(false);
  expect(isLow(battery(0.05, { charging: true }))).toBe(false);
});

test("a charging battery says how long to full when UPower knows", () => {
  expect(labelOf(battery(0.5, { charging: true }), 3900)).toBe("Battery 50%, 1 h 05 min to full");
  expect(labelOf(battery(0.5, { charging: true }))).toBe("Battery 50%, charging");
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

test("warningOf warns once as the charge falls to low, and once at critical", () => {
  expect(warningOf(undefined, battery(0.1))).toBeUndefined();
  expect(warningOf(battery(0.16), battery(0.15))).toBe("low");
  expect(warningOf(battery(0.15), battery(0.14))).toBeUndefined();
  expect(warningOf(battery(0.06), battery(0.05))).toBe("critical");
  expect(warningOf(battery(0.2), battery(0.04))).toBe("critical");
  expect(warningOf(battery(0.04), battery(0.03))).toBeUndefined();
});

test("warningOf warns when the charger goes at low charge, not while charging", () => {
  expect(warningOf(battery(0.1, { charging: true }), battery(0.1))).toBe("low");
  expect(warningOf(battery(0.16), battery(0.15, { charging: true }))).toBeUndefined();
});

test("isCritical: draining at 5% or less", () => {
  expect(isCritical(battery(0.05))).toBe(true);
  expect(isCritical(battery(0.06))).toBe(false);
  expect(isCritical(battery(0.01, { charging: true }))).toBe(false);
});

test("a held battery shows its level and a plug, a supplying one an arrow up", () => {
  const fed = battery(0.82, { charging: true });
  expect(iconOf(fed, "held")).toBe(`${mdBattery80}${mdPowerPlugOutline}`);
  expect(labelOf(fed, undefined, "held")).toBe("Battery 82%, plugged in, not charging");
  expect(iconOf(battery(0.5), "supplying")).toBe(mdBatteryArrowUp);
  expect(labelOf(battery(0.5), undefined, "supplying")).toBe("Battery 50%, supplying power over USB");
  expect(iconOf(fed)).toBe(iconOf(fed, "charging"));
});
