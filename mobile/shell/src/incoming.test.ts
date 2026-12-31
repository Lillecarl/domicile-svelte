import { describe, expect, test } from "bun:test";

import {
  type Call,
  CallDirection,
  CallLine,
  CallState,
  CallStateReason,
  type Sms,
  SmsPduType,
  SmsState,
} from "@domicile-svelte/modem";

import { inCall, newRing, newTexts, ringingIn, senderOf, shownOverLock, textKey } from "./incoming";

const call = (path: string, state: CallState): Call => ({
  path,
  line: CallLine.Modem,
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

  test("one that waits behind a call counts too, and one of ours that waits does not", () => {
    const waiting = call("/b", CallState.Waiting);
    expect(ringingIn([call("/a", CallState.Active), waiting])).toEqual(new Set(["/b"]));
    expect(ringingIn([{ ...waiting, direction: CallDirection.Outgoing }])).toEqual(new Set());
    expect(inCall([waiting])).toBe(false);
  });

  test("a call is on once dialed or answered, not while it rings in", () => {
    expect(inCall([call("/a", CallState.RingingIn)])).toBe(false);
    expect(inCall([call("/a", CallState.Active)])).toBe(true);
    expect(inCall([call("/a", CallState.Dialing), call("/b", CallState.Terminated)])).toBe(true);
    expect(inCall([call("/b", CallState.Terminated)])).toBe(false);
  });

  test("a call that starts ringing is new; one still ringing is not", () => {
    expect(newRing(new Set(), new Set(["/a"]))).toBe(true);
    expect(newRing(new Set(["/a"]), new Set(["/a"]))).toBe(false);
    expect(newRing(new Set(["/a"]), new Set())).toBe(false);
  });

  test("the lock screen shows a ringing call before one in progress, and no ended one", () => {
    const active = call("/a", CallState.Active);
    const ringing = call("/b", CallState.RingingIn);
    expect(shownOverLock([active, ringing])).toBe(ringing);
    expect(shownOverLock([active, call("/c", CallState.Terminated)])).toBe(active);
    expect(shownOverLock([call("/c", CallState.Terminated)])).toBeUndefined();
    expect(shownOverLock([])).toBeUndefined();
    const held = call("/d", CallState.Held);
    expect(shownOverLock([held, active])).toBe(active);
    expect(shownOverLock([held, call("/e", CallState.Waiting), active])?.path).toBe("/e");
    expect(shownOverLock([held])).toBe(held);
  });
});

describe("incoming texts", () => {
  test("a received text not seen before is new", () => {
    const texts = [
      sms("/a", SmsState.Received),
      { ...sms("/b", SmsState.Received), text: "yo" },
      sms("/c", SmsState.Receiving),
      sms("/d", SmsState.Sent, SmsPduType.Submit),
    ];
    expect(newTexts(new Set(texts.slice(0, 1).map(textKey)), texts).map(({ path }) => path)).toEqual(["/b"]);
  });

  test("ModemManager started again: a new text on an old path is new, an old one on a new path is not", () => {
    const old = { ...sms("/SMS/0", SmsState.Received), text: "old" };
    const seen = new Set([textKey(old)]);
    const after = [
      { ...old, path: "/SMS/1" },
      { ...sms("/SMS/0", SmsState.Received), text: "new" },
    ];
    expect(newTexts(seen, after).map(({ text }) => text)).toEqual(["new"]);
  });

  test("the sender is the contact's name, else the number", () => {
    const contacts = [{ name: "Ada", numbers: ["070-000 00 01"] }];
    expect(senderOf("+46700000001", contacts)).toBe("Ada");
    expect(senderOf("+46700000002", contacts)).toBe("+46700000002");
  });
});
