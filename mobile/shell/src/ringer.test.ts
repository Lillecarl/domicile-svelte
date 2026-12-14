import { describe, expect, test } from "bun:test";

import * as R from "./ringer";

describe("ringer", () => {
  test("a ring owes a start", () => {
    expect(R.rang(R.initialRinger)).toMatchObject({
      phase: { kind: "starting", token: 0 },
      owed: [{ kind: "start", token: 0 }],
    });
  });

  test("a second ring while starting starts nothing", () => {
    const once = R.rang(R.initialRinger);
    expect(R.rang(once)).toBe(once);
  });

  test("the start's id rings until hushed", () => {
    const ringing = R.started(R.rang({ ...R.initialRinger }), 0, 7);
    expect(ringing.phase).toEqual({ kind: "ringing", id: 7 });
    expect(R.hushed(ringing)).toMatchObject({
      phase: { kind: "idle" },
      owed: [
        { kind: "start", token: 0 },
        { kind: "end", id: 7 },
      ],
    });
  });

  test("a start that answers after the hang-up owes its end", () => {
    const hung = R.hushed(R.rang(R.initialRinger));
    expect(hung.phase).toEqual({ kind: "idle" });
    expect(R.started(hung, 0, 7).owed.at(-1)).toEqual({ kind: "end", id: 7 });
  });

  test("an old start answering during a new ring ends only itself", () => {
    const second = R.rang(R.hushed(R.rang(R.initialRinger)));
    expect(second.phase).toEqual({ kind: "starting", token: 1 });
    const late = R.started(second, 0, 7);
    expect(late.phase).toEqual({ kind: "starting", token: 1 });
    expect(late.owed.at(-1)).toEqual({ kind: "end", id: 7 });
    expect(R.started(late, 1, 8).phase).toEqual({ kind: "ringing", id: 8 });
  });

  test("a failed start goes back to idle", () => {
    expect(R.started(R.rang(R.initialRinger), 0, undefined).phase).toEqual({ kind: "idle" });
  });
});
