import { expect, test } from "bun:test";

import { parseConfig } from "./config";

test("a command alone is enough", () => {
  expect(parseConfig('{"command":["domicile","/etc/shell.js"]}')).toEqual({
    command: ["domicile", "/etc/shell.js"],
    env: [],
    username: undefined,
  });
});

test("a missing or empty command is refused", () => {
  expect(() => parseConfig("{}")).toThrow(/command/);
  expect(() => parseConfig('{"command":[]}')).toThrow(/command/);
  expect(() => parseConfig('{"command":"domicile"}')).toThrow(/command/);
});

test("env and username are checked", () => {
  expect(() => parseConfig('{"command":["x"],"env":"A=1"}')).toThrow(/env/);
  expect(() => parseConfig('{"command":["x"],"username":7}')).toThrow(/username/);
  expect(parseConfig('{"command":["x"],"env":["A=1"],"username":"alice"}').username).toBe("alice");
});
