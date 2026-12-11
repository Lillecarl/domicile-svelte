import { expect, test } from "bun:test";

import { evaluate, shown } from "./calc";

test("arithmetic follows precedence and parentheses", () => {
  expect(evaluate("2+3*4")).toBe(14);
  expect(evaluate("(2+3)*4")).toBe(20);
  expect(evaluate("2^3^2")).toBe(512);
  expect(evaluate("-2^2")).toBe(-4);
  expect(evaluate("10 % 3")).toBe(1);
  expect(evaluate("7 ÷ 2 × 4")).toBe(14);
  expect(evaluate("2**10")).toBe(1024);
});

test("functions and constants", () => {
  expect(evaluate("sqrt 16")).toBe(4);
  expect(evaluate("sqrt(2)^2")).toBeCloseTo(2);
  expect(evaluate("2*pi")).toBeCloseTo(6.2832, 4);
  expect(evaluate("log 1000")).toBe(3);
});

test("a lone number, a word or a broken sum is no sum", () => {
  expect(evaluate("42")).toBeUndefined();
  expect(evaluate("firefox")).toBeUndefined();
  expect(evaluate("e")).toBeUndefined();
  expect(evaluate("pi")).toBeUndefined();
  expect(evaluate("constructor+1")).toBeUndefined();
  expect(evaluate("2+")).toBeUndefined();
  expect(evaluate("(2+3")).toBeUndefined();
  expect(evaluate("1/0")).toBeUndefined();
  expect(evaluate("2 3")).toBeUndefined();
  expect(evaluate("")).toBeUndefined();
});

test("results show to 12 significant digits", () => {
  expect(shown(0.1 + 0.2)).toBe("0.3");
  expect(shown(1 / 3)).toBe("0.333333333333");
  expect(shown(1e21)).toBe("1e+21");
});
