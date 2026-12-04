import { describe, expect, test } from "bun:test";
import { givesFocusBack } from "./close";

describe("givesFocusBack", () => {
  test("a popup that closes itself gives the keyboard back", () => {
    expect(givesFocusBack({ kind: "closed itself" })).toBe(true);
  });

  test("a popup closed with Escape gives the keyboard back", () => {
    expect(givesFocusBack({ kind: "escape" })).toBe(true);
  });

  test("a press elsewhere keeps the focus where the press put it", () => {
    expect(givesFocusBack({ kind: "press", on: "APP" })).toBe(false);
  });

  test("a focus moved to another page keeps it there", () => {
    expect(givesFocusBack({ kind: "focus elsewhere" })).toBe(false);
  });

  test("the trigger closing the popup gives the keyboard back", () => {
    expect(givesFocusBack({ kind: "trigger" })).toBe(true);
  });
});
