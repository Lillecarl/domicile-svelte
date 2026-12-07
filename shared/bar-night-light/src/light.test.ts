import { describe, expect, test } from "bun:test";

import { type NightLightSettings, nightLight, type Override, parseOverride } from "./light";
import { nightsAround, scheduleOf, strengthAt } from "./schedule";
import { sunTimes } from "./sun-times";

const at = (hours: number, minutes = 0) => new Date(2026, 10, 30, hours, minutes);
const custom: NightLightSettings = {
  schedule: scheduleOf({ schedule: "custom", from: "22:00", to: "07:00", warmth: 50 }, "UTC"),
  warmth: 50,
};

const rig = (start: Date, saved?: Override) => {
  let now = start;
  let stored = saved;
  let tick: (() => void) | undefined;
  const tints: number[] = [];
  const changes: boolean[] = [];
  const light = nightLight({
    tint: (kelvin) => tints.push(kelvin),
    now: () => now,
    every: (_ms, then) => {
      tick = then;
      return () => (tick = undefined);
    },
    stored: () => stored,
    store: (override) => (stored = override),
    changed: (on) => changes.push(on),
  });
  return {
    light,
    tints,
    changes,
    stored: () => stored,
    go: (to: Date) => {
      now = to;
      tick?.();
    },
  };
};

describe("schedule", () => {
  test("a custom night warms over half an hour and cools before its end", () => {
    const schedule = custom.schedule;
    if (schedule === undefined) throw new Error("no schedule");
    const nights = (now: Date) => nightsAround(now, schedule);
    expect(strengthAt(at(21, 59), nights(at(21, 59)))).toBe(0);
    expect(strengthAt(at(22, 15), nights(at(22, 15)))).toBeCloseTo(0.5);
    expect(strengthAt(at(23), nights(at(23)))).toBe(1);
    expect(strengthAt(at(6, 45), nights(at(6, 45)))).toBeCloseTo(0.5);
    expect(strengthAt(at(12), nights(at(12)))).toBe(0);
  });

  test("sunset to sunrise places the sun by the time zone, and falls back to the hours", () => {
    expect(
      scheduleOf({ schedule: "sunset to sunrise", from: "22:00", to: "07:00", warmth: 0 }, "Europe/Stockholm"),
    ).toMatchObject({ kind: "sun" });
    expect(scheduleOf({ schedule: "sunset to sunrise", from: "22:00", to: "07:00", warmth: 0 }, "UTC")).toMatchObject({
      kind: "hours",
    });
    expect(scheduleOf({ schedule: "off", from: "", to: "", warmth: 0 }, "UTC")).toBeUndefined();
  });

  test("the sun sets in Stockholm in the afternoon in winter", () => {
    const times = sunTimes(2026, 11, 21, [59.3, 18.1]).match({ Some: (found) => found, None: () => undefined });
    expect(times?.sunset.getUTCHours()).toBe(13);
    expect(times?.sunrise.getUTCHours()).toBe(7);
  });
});

describe("nightLight", () => {
  test("follows the schedule, sending only changes", () => {
    const it = rig(at(12));
    it.light.run(custom);
    it.go(at(13));
    expect(it.tints).toEqual([6500]);
    it.go(at(23));
    expect(it.changes).toEqual([true]);
    expect(it.tints.at(-1)).toBeLessThan(4000);
  });

  test("a toggle against the schedule lasts until the night ends", () => {
    const it = rig(at(23));
    it.light.run(custom);
    it.light.toggle();
    expect(it.changes).toEqual([true, false]);
    expect(it.stored()).toEqual({ on: false, until: new Date(2026, 11, 1, 7).getTime() });
    it.go(new Date(2026, 11, 1, 7, 1));
    expect(it.stored()).toBeUndefined();
  });

  test("with no schedule, a toggle holds for good, and a second one lets go", () => {
    const it = rig(at(12));
    it.light.run({ schedule: undefined, warmth: 25 });
    it.light.toggle();
    expect(it.stored()).toEqual({ on: true, until: undefined });
    expect(it.tints.at(-1)).toBe(4000);
    it.light.toggle();
    expect(it.stored()).toBeUndefined();
    expect(it.tints.at(-1)).toBe(6500);
  });
});

describe("parseOverride", () => {
  test("reads a stored override, and none from anything else", () => {
    expect(parseOverride('{"on":true,"until":5}')).toEqual({ on: true, until: 5 });
    expect(parseOverride('{"on":false}')).toEqual({ on: false });
    expect(parseOverride(null)).toBeUndefined();
    expect(parseOverride("{")).toBeUndefined();
    expect(parseOverride('{"on":"yes"}')).toBeUndefined();
    expect(parseOverride('{"on":true,"until":"x"}')).toBeUndefined();
  });
});
