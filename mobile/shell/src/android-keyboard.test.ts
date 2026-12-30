import { expect, test } from "bun:test";

import { AndroidKeyboard } from "./android-keyboard";

/** A keyboard whose commands end when the test says so. */
const held = () => {
  const told: string[] = [];
  const ends: (() => void)[] = [];
  const keyboard = new AndroidKeyboard((argv) => {
    told.push(argv.at(-1) ?? "");
    return new Promise((done) => ends.push(() => done(undefined)));
  });
  const end = async () => {
    ends.shift()?.();
    await Bun.sleep(0);
  };
  return { keyboard, told, end };
};

test("Android is told each new height, and nothing while it stays", async () => {
  const { keyboard, told, end } = held();
  keyboard.tell(0);
  expect(told).toEqual([]);
  keyboard.tell(650);
  await end();
  keyboard.tell(650);
  keyboard.tell(0);
  await end();
  expect(told).toEqual(["650", "0"]);
});

test("heights that pass while a command runs are skipped, and the last one lands", async () => {
  const { keyboard, told, end } = held();
  keyboard.tell(650);
  keyboard.tell(0);
  keyboard.tell(800);
  expect(told).toEqual(["650"]);
  await end();
  await end();
  expect(told).toEqual(["650", "800"]);
});

test("a command that fails does not stop the next", async () => {
  const told: string[] = [];
  const keyboard = new AndroidKeyboard((argv) => {
    told.push(argv.at(-1) ?? "");
    return Promise.reject(new Error("no waydroid"));
  });
  keyboard.tell(650);
  await Bun.sleep(0);
  keyboard.tell(0);
  await Bun.sleep(0);
  expect(told).toEqual(["650", "0"]);
});
