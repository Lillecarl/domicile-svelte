import { describe, expect, test } from "bun:test";

import { paid } from "@domicile-svelte/svelte";

import * as P from "./power";

const lit = (over: Partial<P.Power> = {}): P.Power =>
  P.reported({ ...P.initialPower, ...over }, { locked: false, idle: false }, 0);

describe("power", () => {
  test("locked at start is no lock", () => {
    expect(P.reported(P.initialPower, { locked: true, idle: false }, 0).owed).toEqual([]);
  });

  test("a lock darkens the screen", () => {
    const after = P.reported(lit(), { locked: true, idle: false }, 0);
    expect(after).toMatchObject({ slept: true, owed: ["sleep"] });
  });

  test("a lock in the dark sleeps no second time", () => {
    const dark = { ...P.pressed(lit(), 10_000), owed: [] };
    expect(P.reported(dark, { locked: true, idle: false }, 15_000)).toMatchObject({ slept: true, owed: [] });
  });

  test("someone uses the phone only while it is lit and unlocked", () => {
    expect(P.inUse(lit())).toBe(true);
    expect(P.inUse(P.pressed(lit(), 10_000))).toBe(false);
    expect(P.inUse(P.reported(lit(), { locked: false, idle: true }, 0))).toBe(false);
    expect(P.inUse(P.reported(lit(), { locked: true, idle: false }, 0))).toBe(false);
    expect(P.inUse(P.initialPower)).toBe(false);
  });

  test("a repeat changes nothing", () => {
    const start = lit();
    expect(P.reported(start, { locked: false, idle: false }, 5)).toBe(start);
  });

  test("the key darkens a lit screen and starts the lock delay", () => {
    expect(P.pressed(lit(), 10_000)).toMatchObject({ slept: true, darkSince: 10_000, owed: ["sleep"] });
  });

  test("the lock comes the delay after the screen went dark", () => {
    const dark = P.pressed(lit(), 10_000);
    expect(P.lockAt(dark, 5_000)).toBe(15_000);
    expect(P.lockAt(dark, 0)).toBe(10_000);
    expect(P.lockAt(lit(), 5_000)).toBeUndefined();
  });

  test("a lock that comes due is owed once", () => {
    const due = P.lockDue(P.pressed(lit(), 10_000));
    expect(due).toMatchObject({ darkSince: undefined, owed: ["sleep", "lock"] });
    expect(P.lockAt(due, 5_000)).toBeUndefined();
    expect(P.lockDue(lit())).toEqual(lit());
  });

  test("lighting the screen before the delay ends keeps the session open", () => {
    const dark = P.pressed(lit(), 10_000);
    expect(P.lockAt(P.pressed(dark, 12_000), 5_000)).toBeUndefined();
    expect(P.lockAt(P.relit(dark), 5_000)).toBeUndefined();
  });

  test("idle blanking starts the delay, and its end stops it", () => {
    const idle = P.reported(lit(), { locked: false, idle: true }, 100);
    expect(P.lockAt(idle, 5_000)).toBe(5_100);
    expect(P.lockAt(P.reported(idle, { locked: false, idle: false }, 3_000), 5_000)).toBeUndefined();
  });

  test("a locked screen waits for no lock", () => {
    const locked = P.reported(P.pressed(lit(), 10_000), { locked: true, idle: false }, 10_500);
    expect(P.lockAt(locked, 5_000)).toBeUndefined();
  });

  test("the key lights a screen the shell darkened", () => {
    expect(P.pressed({ ...lit(), slept: true }, 10_000)).toMatchObject({ slept: false, owed: ["wake"] });
  });

  test("the press that ended idle blanking does not lock", () => {
    const idle = P.reported(lit(), { locked: false, idle: true }, 100);
    const woke = P.reported(idle, { locked: false, idle: false }, 5_000);
    expect(P.pressed(woke, 5_000 + P.IDLE_WAKE_MS - 1).owed).toEqual(["wake"]);
    expect(P.pressed(woke, 5_000 + P.IDLE_WAKE_MS).owed).toEqual(["sleep"]);
  });

  test("a screen is lit when it shows and the moment's input did not light it", () => {
    expect(P.lit(lit(), 10_000)).toBe(true);
    expect(P.lit({ ...lit(), slept: true }, 10_000)).toBe(false);
    const idle = P.reported(lit(), { locked: false, idle: true }, 100);
    expect(P.lit(idle, 10_000)).toBe(false);
    const woke = P.reported(idle, { locked: false, idle: false }, 5_000);
    expect(P.lit(woke, 5_000 + P.IDLE_WAKE_MS - 1)).toBe(false);
    expect(P.lit(woke, 5_000 + P.IDLE_WAKE_MS)).toBe(true);
  });

  test("a touch ends the shell's sleep without a wake", () => {
    const asleep = P.pressed(lit(), 10_000);
    expect(P.relit(asleep)).toMatchObject({ slept: false, darkSince: undefined, owed: ["sleep"] });
    const awake = lit();
    expect(P.relit(awake)).toBe(awake);
  });

  test("told drops what was done, not what came after", () => {
    const owed = P.pressed(lit(), 10_000);
    const more = P.woken(owed);
    expect(paid(more, owed.owed.length).owed).toEqual(["wake"]);
  });

  test("the idle stage darkens a lit screen and starts the lock delay", () => {
    expect(P.idled(lit(), 10_000)).toMatchObject({ slept: true, darkSince: 10_000, owed: ["sleep"] });
  });

  test("the idle stage leaves a dark screen alone", () => {
    const dark = P.pressed(lit(), 10_000);
    expect(P.idled(dark, 20_000)).toBe(dark);
  });

  test("in a call the idle stage starts no lock delay; the call's end does", () => {
    const dark = P.idled(lit(), 10_000, true);
    expect(dark).toMatchObject({ slept: true, darkSince: undefined, owed: ["sleep"] });
    expect(P.callEnded(dark, 60_000)).toMatchObject({ slept: true, darkSince: 60_000 });
  });

  describe("at an ear in a call", () => {
    const atEar = () => P.neared(lit(), true, 10_000);

    test("the screen goes off with no lock delay, and comes back away from it", () => {
      expect(atEar()).toMatchObject({ slept: true, darkSince: undefined, owed: ["sleep"] });
      const away = P.neared(atEar(), false, 20_000);
      expect(away).toMatchObject({ slept: false, covered: undefined, owed: ["sleep", "wake"] });
      expect(P.neared(away, false, 21_000)).toBe(away);
    });

    test("a cheek that touches it lights nothing", () => {
      const touched = P.relit(atEar());
      expect(touched).toMatchObject({ slept: true, owed: ["sleep", "sleep"] });
      expect(P.lit(touched, 20_000)).toBe(false);
    });

    test("a second call that rings in lights nothing", () => {
      const covered = atEar();
      expect(P.woken(covered)).toBe(covered);
    });

    test("the power key lights it, and the ear that stays does nothing more", () => {
      const byKey = P.pressed(atEar(), 20_000);
      expect(byKey).toMatchObject({ slept: false, covered: undefined, owed: ["sleep", "wake"] });
    });

    test("a screen that was dark before stays dark after, and its lock delay runs", () => {
      const dark = P.pressed(lit(), 10_000);
      const away = P.neared(P.neared(dark, true, 11_000), false, 12_000);
      expect(away).toMatchObject({ slept: true, darkSince: 10_000, owed: ["sleep"] });
    });

    test("the call's end leaves the phone lit and unlocked, in either order", () => {
      const ended = P.neared(P.callEnded(atEar(), 20_000), false, 20_000);
      expect(ended).toMatchObject({ slept: false, darkSince: undefined });
      expect(P.callEnded(P.neared(atEar(), false, 20_000), 20_000).darkSince).toBeUndefined();
    });
  });

  test("a call that ends locks no lit screen, and moves no lock delay that runs", () => {
    expect(P.callEnded(lit(), 60_000)).toEqual(lit());
    const byKey = P.pressed(lit(), 10_000);
    expect(P.callEnded(byKey, 60_000).darkSince).toBe(10_000);
  });

  test("on the lock screen the key and the idle stage darken without a lock delay", () => {
    const lockScreen = P.reported(P.initialPower, { locked: true, idle: false }, 0);
    expect(P.idled(lockScreen, 10_000)).toMatchObject({ slept: true, darkSince: undefined, owed: ["sleep"] });
    expect(P.pressed(lockScreen, 10_000)).toMatchObject({ slept: true, darkSince: undefined, owed: ["sleep"] });
  });

  test("a shell reloaded while dark locks the delay after it started", () => {
    const reloaded = P.adopted(lit(), 50_000);
    expect(reloaded).toMatchObject({ slept: true, darkSince: 50_000, owed: [] });
    expect(P.lockAt(reloaded, 5_000)).toBe(55_000);
  });

  test("a touch after a reload while dark keeps the session open", () => {
    expect(P.relit(P.adopted(lit(), 50_000))).toMatchObject({ slept: false, darkSince: undefined });
  });

  test("a reloaded shell on the lock screen adopts nothing", () => {
    const lockScreen = P.reported(P.initialPower, { locked: true, idle: false }, 0);
    expect(P.adopted(lockScreen, 50_000)).toBe(lockScreen);
  });
});
