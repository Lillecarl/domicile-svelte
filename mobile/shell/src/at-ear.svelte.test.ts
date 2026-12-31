import { expect, test } from "bun:test";
import { flushSync } from "svelte";

import { atEar } from "./at-ear.svelte";
import { SensorBus, settle } from "./rotation-fixture";

/** A phone whose call, sensor and loudspeaker a test sets. */
const phone = async () => {
  const bus = new SensorBus();
  const heard: boolean[] = [];
  let calling = $state(false);
  let loud = $state(false);
  const domicile = { dbus: bus.dbus, session: { locked: false, on: () => () => undefined } } as never;
  const stop = $effect.root(() =>
    atEar(
      domicile,
      () => calling,
      () => loud,
      (near) => heard.push(near),
    ),
  );
  const done = async () => {
    await settle();
    flushSync();
    await settle();
  };
  await done();
  return {
    bus,
    heard,
    stop,
    call: async (on: boolean) => {
      calling = on;
      flushSync();
      await done();
    },
    hold: async (near: boolean) => {
      bus.hold(near);
      await done();
    },
    speaker: async (on: boolean) => {
      loud = on;
      flushSync();
      await done();
    },
  };
};

test("the sensor measures in a call only", async () => {
  const { bus, call, stop } = await phone();
  expect(bus.calls).toEqual([]);
  await call(true);
  expect(bus.claimed).toBe(true);
  await call(false);
  expect(bus.claimed).toBe(false);
  stop();
});

test("a call tells what comes near and leaves", async () => {
  const { heard, call, hold, stop } = await phone();
  await call(true);
  await hold(true);
  await hold(false);
  expect(heard).toEqual([false, true, false]);
  stop();
});

test("a call that ends at the ear leaves nothing near", async () => {
  const { heard, call, hold, stop } = await phone();
  await call(true);
  await hold(true);
  await call(false);
  expect(heard.at(-1)).toBe(false);
  stop();
});

test("on the loudspeaker the phone is not at an ear", async () => {
  const { bus, heard, call, hold, speaker, stop } = await phone();
  await call(true);
  await hold(true);
  await speaker(true);
  expect(bus.claimed).toBe(false);
  expect(heard.at(-1)).toBe(false);
  await speaker(false);
  expect(bus.claimed).toBe(true);
  expect(heard.at(-1)).toBe(true);
  stop();
});

test("news of the sound that changes no speaker leaves the sensor claimed", async () => {
  const bus = new SensorBus();
  const heard: boolean[] = [];
  let sound = $state.raw({ speaker: false });
  const domicile = { dbus: bus.dbus, session: { locked: false, on: () => () => undefined } } as never;
  const stop = $effect.root(() =>
    atEar(
      domicile,
      () => true,
      () => sound.speaker,
      (near) => heard.push(near),
    ),
  );
  flushSync();
  await settle();
  bus.hold(true);
  await settle();
  flushSync();
  const calls = bus.calls.length;

  sound = { speaker: false };
  flushSync();
  await settle();
  flushSync();
  expect(bus.calls).toHaveLength(calls);
  expect(heard).toEqual([false, true]);
  stop();
});

test("the end of a call is told with the state as it is then", async () => {
  // The caller folds what it hears into its own state, as the shell does into its power.
  const bus = new SensorBus();
  let calling = $state(true);
  let power = $state.raw({ near: false, lockDue: false });
  const domicile = { dbus: bus.dbus, session: { locked: false, on: () => () => undefined } } as never;
  const stop = $effect.root(() =>
    atEar(
      domicile,
      () => calling,
      () => false,
      (near) => {
        power = { ...power, near };
      },
    ),
  );
  flushSync();
  await settle();
  flushSync();

  power = { ...power, lockDue: true };
  calling = false;
  flushSync();
  await settle();
  expect(power).toEqual({ near: false, lockDue: true });
  stop();
});
