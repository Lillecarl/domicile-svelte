import { expect, test } from "bun:test";
import { mdMouse } from "@domicile-svelte/theme/glyphs";

import { deviceOf, sortedDevices, timeToFullOf } from "./devices";

const v = (signature: string, value: unknown) => ({ signature, value });

const mouse = {
  Type: v("u", 5),
  Model: v("s", " MX Master 3 "),
  Percentage: v("d", 54.6),
  State: v("u", 2),
  PowerSupply: v("b", false),
  IsPresent: v("b", true),
};

test("a mouse lists with its model, kind and charge", () => {
  expect(deviceOf("/m", mouse)).toEqual({
    path: "/m",
    kind: "Mouse",
    icon: mdMouse,
    name: "MX Master 3",
    percent: 55,
    charging: false,
  });
});

test("the machine's own battery and line power are not listed", () => {
  expect(deviceOf("/b", { ...mouse, Type: v("u", 2) })).toBeUndefined();
  expect(deviceOf("/l", { ...mouse, Type: v("u", 1) })).toBeUndefined();
  expect(deviceOf("/u", { ...mouse, Type: v("u", 3), PowerSupply: v("b", true) })).toBeUndefined();
});

test("a device that is gone or reports no charge is not listed", () => {
  expect(deviceOf("/m", { ...mouse, IsPresent: v("b", false) })).toBeUndefined();
  expect(deviceOf("/m", { Type: v("u", 5) })).toBeUndefined();
});

test("a device with no model goes by its kind; an unknown kind by Device", () => {
  expect(deviceOf("/h", { ...mouse, Type: v("u", 17), Model: v("s", "") })?.name).toBe("Headset");
  expect(deviceOf("/x", { ...mouse, Type: v("u", 99) })?.kind).toBe("Device");
});

test("pending charge counts as charging, fully charged does not", () => {
  expect(deviceOf("/m", { ...mouse, State: v("u", 5) })?.charging).toBe(true);
  expect(deviceOf("/m", { ...mouse, State: v("u", 4) })?.charging).toBe(false);
});

test("devices sort by name", () => {
  const a = deviceOf("/a", { ...mouse, Model: v("s", "b") });
  const b = deviceOf("/b", { ...mouse, Model: v("s", "a") });
  expect(sortedDevices([a!, b!]).map((each) => each.path)).toEqual(["/b", "/a"]);
});

test("time to full reads only when UPower knows it", () => {
  expect(timeToFullOf({ TimeToFull: v("x", 3900) })).toBe(3900);
  expect(timeToFullOf({ TimeToFull: v("x", 0) })).toBeUndefined();
  expect(timeToFullOf({})).toBeUndefined();
});
