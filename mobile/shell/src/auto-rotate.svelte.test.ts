import { Ok } from "@cprussin/option-result";
import { beforeEach, expect, test } from "bun:test";
import { flushSync } from "svelte";

import { type AutoRotate, autoRotate, ROTATION } from "./auto-rotate.svelte";
import { SensorBus, settle } from "./rotation-fixture";

beforeEach(() => localStorage.clear());

/** A phone whose sensor a test turns, and whose settling time it ends by hand. */
const phone = async ({ sensor = true, transform = "normal" } = {}) => {
  const bus = new SensorBus("normal", sensor);
  const ran: string[] = [];
  let waiting: (() => void)[] = [];
  let inUse = $state(true);
  const domicile = {
    dbus: bus.dbus,
    processes: {
      run: async (argv: readonly string[]) => {
        ran.push(argv.slice(1).join(" "));
        return Ok({ code: 0, stdout: "", stderr: "" });
      },
    },
    session: { locked: false, on: () => () => undefined },
  } as never;
  const timers = {
    after: (_ms: number, fn: () => void) => {
      waiting.push(fn);
      return () => void (waiting = waiting.filter((each) => each !== fn));
    },
  };
  let rotation: AutoRotate | undefined;
  const stop = $effect.root(() => {
    rotation = autoRotate(
      domicile,
      timers,
      () => ({ name: "DSI-1", transform }),
      () => inUse,
    );
    // The tile's reads.
    $effect(() => void [rotation?.present, rotation?.on]);
  });
  await settle();
  flushSync();
  await settle();
  return {
    ran,
    stop,
    get present() {
      return rotation?.present;
    },
    get claimed() {
      return bus.claimed;
    },
    toggle: async () => {
      rotation?.toggle();
      flushSync();
      await settle();
    },
    use: async (to: boolean) => {
      inUse = to;
      flushSync();
      await settle();
    },
    /** Turns it; `keep` lets the settling time pass. */
    turn: async (to: string, keep = true) => {
      bus.turn(to);
      await settle();
      flushSync();
      if (keep) {
        waiting.splice(0).forEach((each) => each());
        flushSync();
        await settle();
      }
    },
  };
};

test("the screen turns with the phone and back", async () => {
  const { turn, ran, stop } = await phone();
  await turn("left-up");
  await turn("bottom-up");
  await turn("normal");
  expect(ran).toEqual(["configure-display DSI-1 transform 90", "configure-display DSI-1 transform normal"]);
  stop();
});

test("a position the phone only passes through turns nothing", async () => {
  const { turn, ran, stop } = await phone();
  await turn("normal");
  await turn("left-up", false);
  await turn("normal");
  expect(ran).toEqual([]);
  stop();
});

test("off, the screen stays as it is turned and the sensor is let go", async () => {
  const held = await phone();
  await held.turn("right-up");
  await held.toggle();
  expect(held.claimed).toBe(false);
  await held.turn("normal");
  expect(held.ran).toEqual(["configure-display DSI-1 transform 270"]);
  await held.toggle();
  expect(held.claimed).toBe(true);
  await held.turn("normal");
  expect(held.ran.at(-1)).toBe("configure-display DSI-1 transform normal");
  held.stop();
});

test("a phone that is dark or locked leaves the sensor off", async () => {
  const held = await phone();
  expect(held.claimed).toBe(true);
  await held.use(false);
  expect(held.claimed).toBe(false);
  held.stop();
});

test("a restart turns the screen as it was, off or on", async () => {
  localStorage.setItem(ROTATION, '{"on":false,"turn":"90"}');
  const { ran, stop } = await phone();
  expect(ran).toEqual(["configure-display DSI-1 transform 90"]);
  stop();
});

test("a reloaded shell leaves a screen that is turned already", async () => {
  localStorage.setItem(ROTATION, '{"on":false,"turn":"90"}');
  const { ran, stop } = await phone({ transform: "rotate-90" });
  expect(ran).toEqual([]);
  stop();
});

test("without an accelerometer there is nothing to turn with", async () => {
  localStorage.setItem(ROTATION, '{"on":true,"turn":"90"}');
  const held = await phone({ sensor: false });
  expect(held.present).toBe(false);
  expect(held.claimed).toBe(false);
  expect(held.ran).toEqual([]);
  held.stop();
});
