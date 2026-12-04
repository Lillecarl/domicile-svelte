import { describe, expect, test } from "bun:test";
import { givesFocusBack, keyboardLeaves } from "./close";

describe("keyboardLeaves", () => {
  test("a window that still has the keyboard before the shell takes it is no leaving", () => {
    const left = keyboardLeaves();
    expect(left("term")).toBe(false);
  });

  test("a window that takes the keyboard after the shell held it is", () => {
    const left = keyboardLeaves();
    expect(left(undefined)).toBe(false);
    expect(left("term")).toBe(true);
  });

  test("the shell keeping the keyboard is no leaving", () => {
    const left = keyboardLeaves();
    expect(left(undefined)).toBe(false);
    expect(left(undefined)).toBe(false);
  });
});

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
