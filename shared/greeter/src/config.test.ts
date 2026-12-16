import { expect, test } from "bun:test";

import { parseConfig, sessionEnv } from "./config";

test("a command alone is enough", () => {
  expect(parseConfig('{"command":["domicile","/etc/shell.js"]}')).toEqual({
    command: ["domicile", "/etc/shell.js"],
    env: [],
    username: undefined,
    debugEnv: [],
  });
});

test("debugEnv is checked, and joins the session's environment only in debug mode", () => {
  expect(() => parseConfig('{"command":["x"],"debugEnv":"A=1"}')).toThrow(/debugEnv/);
  const config = parseConfig('{"command":["x"],"env":["A=1"],"debugEnv":["DEBUG=1"]}');
  expect(sessionEnv(config, false)).toEqual(["A=1"]);
  expect(sessionEnv(config, true)).toEqual(["A=1", "DEBUG=1"]);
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
