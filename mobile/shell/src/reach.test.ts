import { expect, test } from "bun:test";

import { lost, type Moment, offNetwork, PATIENCE, type Reach, reached, readReach, unreachable } from "./reach";

const HOUR = 3_600_000;
const START = 1000 * HOUR;
/** `time`, on a phone whose two clocks run alike. */
const at = (time: number): Moment => ({ time, tick: time - 900 * HOUR });
const up: Reach = reached(readReach(null), at(START));

test("a registration that stays lost is warned of, and not before imsd had time to start again", () => {
  const down = lost(up, at(START + HOUR));
  expect(unreachable(up, at(START + HOUR))).toBe(false);
  expect(unreachable(down, at(START + HOUR + PATIENCE - 1))).toBe(false);
  expect(unreachable(down, at(START + HOUR + PATIENCE))).toBe(true);
});

test("an imsd that starts and dies over and over counts from the first time", () => {
  const down = lost(up, at(START));
  expect(lost(down, at(START + PATIENCE))).toBe(down);
});

test("the warning ends as imsd registers", () => {
  const back = reached(lost(up, at(START)), at(START + HOUR));
  expect(unreachable(back, at(START + 9 * HOUR))).toBe(false);
});

test("a phone with no network is not warned of", () => {
  expect(unreachable(offNetwork(lost(up, at(START)), at(START + 1)), at(START + HOUR))).toBe(false);
  const quiet = offNetwork(readReach(null), at(START));
  expect(offNetwork(quiet, at(START + 1))).toBe(quiet);
});

test("a network that comes back without imsd starts the wait anew", () => {
  const back = lost(offNetwork(up, at(START)), at(START + HOUR));
  expect(unreachable(back, at(START + HOUR + 1))).toBe(false);
  expect(unreachable(back, at(START + HOUR + PATIENCE))).toBe(true);
});

test("a phone that never had imsd, or has it no more, is not warned of", () => {
  expect(unreachable(lost(readReach(null), at(START)), at(START + HOUR))).toBe(false);
  expect(unreachable(lost(readReach(String(START)), at(START + HOUR)), at(START + 23 * HOUR))).toBe(true);
  expect(unreachable(lost(readReach(String(START)), at(START + HOUR)), at(START + 24 * HOUR))).toBe(false);
});

test("days of one registration that nothing told of count to its end", () => {
  const down = lost(up, at(START + 72 * HOUR));
  expect(unreachable(down, at(START + 73 * HOUR))).toBe(true);
});

test("the kept time changes once an hour while registered", () => {
  expect(reached(up, at(START + HOUR - 1))).toBe(up);
  expect(reached(up, at(START + HOUR)).registeredAt).toBe(START + HOUR);
});

test("what is no time in storage is none", () => {
  for (const kept of [null, "", "soon", "-5"]) expect(readReach(kept)).toEqual({ registered: false });
});

test("a clock that is set right as the phone starts is no wait", () => {
  const down = lost(readReach(String(START)), { time: START - 9 * HOUR, tick: 0 });
  expect(unreachable(down, { time: START + HOUR, tick: 1000 })).toBe(false);
  expect(unreachable(down, { time: START + HOUR, tick: PATIENCE })).toBe(true);
});
