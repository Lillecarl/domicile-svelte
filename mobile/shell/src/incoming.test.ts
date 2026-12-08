import { describe, expect, test } from "bun:test";

import {
  type Call,
  CallDirection,
  CallState,
  CallStateReason,
  type Sms,
  SmsPduType,
  SmsState,
} from "@domicile-svelte/modem";

import { newRing, newTexts, ringingIn, senderOf } from "./incoming";

const call = (path: string, state: CallState): Call => ({
  path,
  state,
  reason: CallStateReason.Unknown,
  direction: CallDirection.Incoming,
  number: "+46700000001",
});

const sms = (path: string, state: SmsState, pduType = SmsPduType.Deliver): Sms => ({
  path,
  state,
  pduType,
  number: "+46700000001",
  text: "hi",
  timestamp: "",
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

describe("incoming texts", () => {
  test("a received text not seen before is new", () => {
    const texts = [
      sms("/a", SmsState.Received),
      sms("/b", SmsState.Received),
      sms("/c", SmsState.Receiving),
      sms("/d", SmsState.Sent, SmsPduType.Submit),
    ];
    expect(newTexts(new Set(["/a"]), texts).map(({ path }) => path)).toEqual(["/b"]);
  });

  test("the sender is the contact's name, else the number", () => {
    const contacts = [{ name: "Ada", numbers: ["070-000 00 01"] }];
    expect(senderOf("+46700000001", contacts)).toBe("Ada");
    expect(senderOf("+46700000002", contacts)).toBe("+46700000002");
  });
});
