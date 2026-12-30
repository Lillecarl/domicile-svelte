import { expect, test } from "bun:test";

import { notchSide, readRotation, rotationJson, turnOf, watchPosition } from "./rotation";
import { SensorBus, settle } from "./rotation-fixture";

test("the screen turns so that its top is the edge that is up", () => {
  expect(turnOf("normal")).toBe("normal");
  expect(turnOf("left-up")).toBe("90");
  expect(turnOf("right-up")).toBe("270");
});

test("upside down, flat, or not known yet, the screen stays as it is", () => {
  expect(turnOf("bottom-up")).toBeUndefined();
  expect(turnOf("undefined")).toBeUndefined();
  expect(turnOf(undefined)).toBeUndefined();
});

test("a phone that kept nothing follows, and turns nothing by itself", () => {
  expect(readRotation(null)).toEqual({ on: true, turn: undefined });
  expect(readRotation("{")).toEqual({ on: true, turn: undefined });
  expect(readRotation('{"turn":"180"}')).toEqual({ on: true, turn: undefined });
});

test("a kept rotation reads back", () => {
  for (const kept of [
    { on: false, turn: "90" as const },
    { on: true, turn: undefined },
  ]) {
    expect(readRotation(rotationJson(kept))).toEqual(kept);
  }
});

test("the notch is at the side that was the top", () => {
  expect(notchSide("normal")).toBeUndefined();
  expect(notchSide("rotate-90")).toBe("right");
  expect(notchSide("rotate-270")).toBe("left");
});

test("a watch claims the sensor before it reads, and releases it when it stops", async () => {
  const bus = new SensorBus("left-up");
  const heard: (string | undefined)[] = [];
  const stop = watchPosition(bus.dbus)((position) => heard.push(position));
  await settle();
  bus.turn("normal");
  await settle();
  expect(heard).toEqual(["left-up", "normal"]);
  expect(bus.calls).toEqual(["ClaimAccelerometer", "GetAll"]);
  stop();
  await settle();
  expect(bus.calls.at(-1)).toBe("ReleaseAccelerometer");
});

test("a watch started again claims only after the release before it", async () => {
  const bus = new SensorBus();
  bus.holds = true;
  const watch = watchPosition(bus.dbus);
  watch(() => undefined)();
  watch(() => undefined);
  await settle();
  expect(bus.calls).toEqual(["ClaimAccelerometer", "GetAll", "ReleaseAccelerometer"]);
  bus.letGo();
  await settle();
  expect(bus.calls.slice(3)).toEqual(["ClaimAccelerometer", "GetAll"]);
  expect(bus.claimed).toBe(true);
});

test("a claim that fails does not hold up the next", async () => {
  const bus = new SensorBus("left-up");
  bus.refuses = true;
  const watch = watchPosition(bus.dbus);
  watch(() => undefined)();
  await settle();
  bus.refuses = false;
  const heard: (string | undefined)[] = [];
  watch((position) => heard.push(position));
  await settle();
  expect(heard).toEqual(["left-up"]);
});
