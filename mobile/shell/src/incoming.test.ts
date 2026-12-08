import { describe, expect, test } from "bun:test";

import { type Call, CallDirection, CallState, CallStateReason } from "@domicile-svelte/modem";

import { newRing, ringingIn } from "./incoming";

const call = (path: string, state: CallState): Call => ({
  path,
  state,
  reason: CallStateReason.Unknown,
  direction: CallDirection.Incoming,
  number: "+46700000001",
});

describe("incoming calls", () => {
  test("only calls ringing in count", () => {
    expect(ringingIn([call("/a", CallState.RingingIn), call("/b", CallState.Active)])).toEqual(new Set(["/a"]));
  });

  test("a call that starts ringing is new; one still ringing is not", () => {
    expect(newRing(new Set(), new Set(["/a"]))).toBe(true);
    expect(newRing(new Set(["/a"]), new Set(["/a"]))).toBe(false);
    expect(newRing(new Set(["/a"]), new Set())).toBe(false);
  });
});
