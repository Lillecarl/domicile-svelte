import { describe, expect, test } from "bun:test";

import { CHORD_MS, comboDoes, LONG_MS, opensApp, sideKeys, VOLUME_WAIT_MS } from "./side-keys";

describe("side keys", () => {
  test("a volume key waits a moment for Power, then acts", () => {
    const keys = sideKeys();
    expect(keys.press("down", 0)).toEqual([{ kind: "wait", ms: VOLUME_WAIT_MS, press: 0 }]);
    expect(keys.expire(0)).toEqual([{ kind: "volume", key: "down" }]);
    expect(keys.expire(0)).toEqual([]);
  });

  test("Power tapped waits out the chord, then acts", () => {
    const keys = sideKeys();
    expect(keys.press("power", 0)).toEqual([{ kind: "wait", ms: CHORD_MS, press: 0 }]);
    expect(keys.release()).toEqual([]);
    expect(keys.expire(0)).toEqual([{ kind: "power" }]);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.release()).toEqual([]);
  });

  test("Power let go after the chord wait acts on the release", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    expect(keys.expire(0)).toEqual([{ kind: "wait", ms: LONG_MS - CHORD_MS, press: 0 }]);
    expect(keys.release()).toEqual([{ kind: "power" }]);
    expect(keys.expire(0)).toEqual([]);
  });

  test("Power held to LONG_MS is a long press, and its release does nothing", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    keys.expire(0);
    expect(keys.expire(0)).toEqual([{ kind: "long" }]);
    expect(keys.release()).toEqual([]);
  });

  test("an earlier press's wait does not act for a later press", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    keys.press("power", 100);
    keys.release();
    expect(keys.expire(0)).toEqual([]);
    expect(keys.expire(100)).toEqual([{ kind: "power" }]);
  });

  test("a chord's Power makes no long press", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    keys.press("down", 100);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.release()).toEqual([]);
  });

  test("Volume Down, then Power: the chord fires and the volume does not move", () => {
    const keys = sideKeys();
    keys.press("down", 0);
    expect(keys.press("power", 120)).toEqual([{ kind: "combo", combo: "volumeDownPower", otherwise: [] }]);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.expire(120)).toEqual([]);
    expect(keys.release()).toEqual([]);
  });

  test("Power, then Volume Up: the chord, and no power", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    expect(keys.press("up", 200)).toEqual([{ kind: "combo", combo: "volumeUpPower", otherwise: [] }]);
    expect(keys.expire(0)).toEqual([]);
  });

  test("keys pressed further apart act alone", () => {
    const keys = sideKeys();
    keys.press("down", 0);
    expect(keys.expire(0)).toEqual([{ kind: "volume", key: "down" }]);
    expect(keys.press("power", CHORD_MS + 1)).toEqual([{ kind: "wait", ms: CHORD_MS, press: CHORD_MS + 1 }]);
    keys.release();
    expect(keys.expire(CHORD_MS + 1)).toEqual([{ kind: "power" }]);
    expect(keys.press("up", 2 * CHORD_MS + 2)).toEqual([{ kind: "wait", ms: VOLUME_WAIT_MS, press: 2 * CHORD_MS + 2 }]);
  });

  test("a volume step used by a chord makes no second chord", () => {
    const keys = sideKeys();
    keys.press("down", 0);
    keys.press("power", 50);
    expect(keys.press("power", 100)).toEqual([{ kind: "wait", ms: CHORD_MS, press: 100 }]);
  });

  test("Power tapped twice inside the chord wait is the double press, or else two presses", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    keys.release();
    expect(keys.press("power", 200)).toEqual([
      { kind: "combo", combo: "powerTwice", otherwise: [{ kind: "power" }, { kind: "power" }] },
    ]);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.expire(200)).toEqual([]);
    expect(keys.release()).toEqual([]);
  });

  test("a second Power after the first acted is a press of its own", () => {
    const keys = sideKeys();
    keys.press("power", 0);
    keys.release();
    expect(keys.expire(0)).toEqual([{ kind: "power" }]);
    expect(keys.press("power", CHORD_MS + 50)).toEqual([{ kind: "wait", ms: CHORD_MS, press: CHORD_MS + 50 }]);
  });

  test("Volume Up and Volume Down together are a combination, or else both steps", () => {
    const keys = sideKeys();
    keys.press("up", 0);
    expect(keys.press("down", 80)).toEqual([
      {
        kind: "combo",
        combo: "volumeUpDown",
        otherwise: [
          { kind: "volume", key: "up" },
          { kind: "volume", key: "down" },
        ],
      },
    ]);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.expire(80)).toEqual([]);
  });

  test("a volume key tapped twice quickly moves the volume twice", () => {
    const keys = sideKeys();
    keys.press("up", 0);
    expect(keys.press("up", 80)).toEqual([
      { kind: "volume", key: "up" },
      { kind: "wait", ms: VOLUME_WAIT_MS, press: 80 },
    ]);
    expect(keys.expire(0)).toEqual([]);
    expect(keys.expire(80)).toEqual([{ kind: "volume", key: "up" }]);
  });
});

describe("combination actions", () => {
  test("a stored value names an action, an app, or nothing", () => {
    expect(comboDoes("screenshot")).toEqual({ action: "screenshot" });
    expect(comboDoes(opensApp("domicile-camera"))).toEqual({ app: "domicile-camera" });
    expect(comboDoes("app:")).toEqual({ action: "none" });
    expect(comboDoes("unheard-of")).toEqual({ action: "none" });
  });
});
