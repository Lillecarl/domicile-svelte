import { describe, expect, test } from "bun:test";

import { CHORD_MS, sideKeys } from "./side-keys";

describe("side keys", () => {
  test("a volume key acts on its press", () => {
    expect(sideKeys().press("down", 0)).toEqual([{ kind: "volume", key: "down" }]);
  });

  test("Power alone waits, then acts", () => {
    const keys = sideKeys();
    expect(keys.press("power", 0)).toEqual([{ kind: "wait", ms: CHORD_MS, press: 0 }]);
    expect(keys.expire(0)).toEqual([{ kind: "power" }]);
    expect(keys.expire(0)).toEqual([]);
  });

  test("an earlier press's wait does not act for a later press", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    keys.press("power", 100);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.expire(100)).toEqual([{ kind: "power" }]);
  });

  test("Volume Down, then Power: the step is taken back and the chord fires", () => {
    const keys = sideKeys();
    keys.press("down", 0);
    expect(keys.press("power", 120)).toEqual([
      { kind: "volume", key: "up" },
      { kind: "chord", key: "down" },
    ]);
    expect(keys.expire(120)).toEqual([]);
  });

  test("Power, then Volume Up: the chord, and no power", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    expect(keys.press("up", 200)).toEqual([{ kind: "chord", key: "up" }]);
    expect(keys.expire(0)).toEqual([]);
  });

  test("keys pressed further apart act alone", () => {
    const keys = sideKeys();
    keys.press("down", 0);
    expect(keys.press("power", CHORD_MS + 1)).toEqual([{ kind: "wait", ms: CHORD_MS, press: CHORD_MS + 1 }]);
    expect(keys.press("up", 2 * CHORD_MS + 2)).toEqual([{ kind: "volume", key: "up" }]);
    expect(keys.expire(CHORD_MS + 1)).toEqual([{ kind: "power" }]);
  });

  test("a volume step used by a chord makes no second chord", () => {
    const keys = sideKeys();
    keys.press("down", 0);
    keys.press("power", 50);
    expect(keys.press("power", 100)).toEqual([{ kind: "wait", ms: CHORD_MS, press: 100 }]);
  });
});
