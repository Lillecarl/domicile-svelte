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

  test("a repeat changes nothing", () => {
    const start = lit();
    expect(P.reported(start, { locked: false, idle: false }, 5)).toBe(start);
  });

  test("the key locks a lit screen", () => {
    expect(P.pressed(lit(), 10_000)).toMatchObject({ slept: true, owed: ["lock", "sleep"] });
  });

  test("the key lights a screen the shell darkened", () => {
    expect(P.pressed({ ...lit(), slept: true }, 10_000)).toMatchObject({ slept: false, owed: ["wake"] });
  });

  test("the press that ended idle blanking does not lock", () => {
    const idle = P.reported(lit(), { locked: false, idle: true }, 100);
    const woke = P.reported(idle, { locked: false, idle: false }, 5_000);
    expect(P.pressed(woke, 5_000 + P.IDLE_WAKE_MS - 1).owed).toEqual(["wake"]);
    expect(P.pressed(woke, 5_000 + P.IDLE_WAKE_MS).owed).toEqual(["lock", "sleep"]);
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
    expect(P.touched(asleep)).toMatchObject({ slept: false, owed: ["lock", "sleep"] });
    const awake = lit();
    expect(P.touched(awake)).toBe(awake);
  });

  test("told drops what was done, not what came after", () => {
    const owed = P.pressed(lit(), 10_000);
    const more = P.woken(owed);
    expect(paid(more, owed.owed.length).owed).toEqual(["wake"]);
  });
});
