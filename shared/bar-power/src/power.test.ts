import { describe, expect, test } from "bun:test";

import { ACTIONS, actionsFor } from "./power";

const ids = (query: string) => actionsFor(query).map(({ id }) => id);

describe("actionsFor", () => {
  test("a blank query finds none", () => {
    expect(ids("")).toEqual([]);
    expect(ids("  ")).toEqual([]);
  });
  test("labels and aliases, by word start", () => {
    expect(ids("reboot")).toEqual(["restart"]);
    expect(ids("shut")).toEqual(["poweroff"]);
    expect(ids("off")).toEqual(["poweroff"]);
    expect(ids("lo")).toEqual(["lock", "logout"]);
    expect(ids("log out")).toEqual(["logout"]);
  });
  test("a word inside another word does not match", () => {
    expect(ids("ock")).toEqual([]);
  });
});

describe("ACTIONS", () => {
  test("only the session-ending ones count down", () => {
    expect(ACTIONS.filter(({ countdown }) => countdown).map(({ id }) => id)).toEqual(["logout", "restart", "poweroff"]);
  });
});
