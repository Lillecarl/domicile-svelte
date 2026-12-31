import { expect, test } from "bun:test";

import { follow, type Following, hungUp } from "./following";
import { CallOutcome } from "./logs";
import { type Call, CallDirection, CallLine, CallState, CallStateReason } from "./mm";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 31, 4, 0, seconds));
const call = (state: CallState, path = "/Call/1"): Call => ({
  path,
  line: CallLine.Modem,
  state,
  reason: CallStateReason.Unknown,
  direction: CallDirection.Incoming,
  number: "+46700000001",
});
const NONE: Following = new Map();

test("a call that is answered and ends is logged with the time talked", () => {
  const ringing = follow(NONE, [call(CallState.RingingIn)], at(0));
  const active = follow(ringing.following, [call(CallState.Active)], at(5));
  const over = follow(active.following, [call(CallState.Terminated)], at(35));
  expect([...ringing.ended, ...active.ended]).toEqual([]);
  expect(over.ended.map(({ record }) => record)).toMatchObject([
    { incoming: true, outcome: CallOutcome.Answered, seconds: 30, at: at(0).toISOString() },
  ]);
  expect(follow(over.following, [call(CallState.Terminated)], at(40)).ended).toEqual([]);
});

test("a call that goes away while it rings is missed, and declined if this phone hung up", () => {
  const { following } = follow(NONE, [call(CallState.RingingIn)], at(0));
  const outcome = (of: Following) => follow(of, [], at(9)).ended.map(({ record }) => record.outcome);
  expect(outcome(following)).toEqual([CallOutcome.Missed]);
  expect(outcome(hungUp(following, call(CallState.RingingIn)))).toEqual([CallOutcome.Declined]);
});

test("a call first seen as it ended is not logged", () => {
  expect(follow(NONE, [call(CallState.Terminated)], at(0))).toEqual({ following: NONE, ended: [] });
});
