import { expect, test } from "bun:test";

import { lost, offNetwork, PATIENCE, type Reach, reached, readReach, unreachable } from "./reach";

const HOUR = 3_600_000;
const START = 1000 * HOUR;
const up: Reach = reached(readReach(null), START);

test("a registration that stays lost is warned of, and not before imsd had time to start again", () => {
  const down = lost(up, START + HOUR);
  expect(unreachable(up, START + HOUR)).toBe(false);
  expect(unreachable(down, START + HOUR + PATIENCE - 1)).toBe(false);
  expect(unreachable(down, START + HOUR + PATIENCE)).toBe(true);
});

test("an imsd that starts and dies over and over counts from the first time", () => {
  const down = lost(up, START);
  expect(lost(down, START + PATIENCE)).toBe(down);
});

test("the warning ends as imsd registers", () => {
  const back = reached(lost(up, START), START + HOUR);
  expect(unreachable(back, START + 9 * HOUR)).toBe(false);
});

test("a phone with no network is not warned of", () => {
  expect(unreachable(offNetwork(lost(up, START), START + 1), START + HOUR)).toBe(false);
  const quiet = offNetwork(readReach(null), START);
  expect(offNetwork(quiet, START + 1)).toBe(quiet);
});

test("a network that comes back without imsd starts the wait anew", () => {
  const back = lost(offNetwork(up, START), START + HOUR);
  expect(unreachable(back, START + HOUR + 1)).toBe(false);
  expect(unreachable(back, START + HOUR + PATIENCE)).toBe(true);
});

test("a phone that never had imsd, or has it no more, is not warned of", () => {
  expect(unreachable(lost(readReach(null), START), START + HOUR)).toBe(false);
  expect(unreachable(lost(readReach(String(START)), START + HOUR), START + 23 * HOUR)).toBe(true);
  expect(unreachable(lost(readReach(String(START)), START + HOUR), START + 24 * HOUR)).toBe(false);
});

test("days of one registration that nothing told of count to its end", () => {
  const down = lost(up, START + 72 * HOUR);
  expect(unreachable(down, START + 73 * HOUR)).toBe(true);
});

test("the kept time changes once an hour while registered", () => {
  expect(reached(up, START + HOUR - 1)).toBe(up);
  expect(reached(up, START + HOUR).registeredAt).toBe(START + HOUR);
});

test("what is no time in storage is none", () => {
  for (const kept of [null, "", "soon", "-5"]) expect(readReach(kept)).toEqual({ registered: false });
});
