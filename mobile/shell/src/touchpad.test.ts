import { expect, test } from "bun:test";

import { TOUCHPAD_CHOICES, TouchpadMode, touchpadArgv } from "./touchpad";

test("the helper runs under inhibit-idle, as root, in the chosen mode", () => {
  const argv = touchpadArgv(TouchpadMode.Apple);
  expect(argv.slice(0, 3)).toEqual(["domicile", "inhibit-idle", "--"]);
  expect(argv.slice(3, 5)).toEqual(["/run/wrappers/bin/sudo", "-n"]);
  expect(argv.slice(-4)).toEqual(["run", "--mode", "apple", "--dark"]);
});

test("every mode has one choice", () => {
  expect(TOUCHPAD_CHOICES.map(({ mode }) => mode).toSorted()).toEqual(Object.values(TouchpadMode).toSorted());
});
