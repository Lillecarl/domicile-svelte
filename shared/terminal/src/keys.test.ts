import { describe, expect, it } from "bun:test";

import { arrow, NOTHING_HELD, typedWith } from "./keys";

describe("typedWith", () => {
  it("types a key as it is with nothing held", () => {
    expect(typedWith("c", NOTHING_HELD)).toBe("c");
  });

  it("turns a letter into its control character under Ctrl, either case", () => {
    expect(typedWith("c", { ctrl: true, alt: false })).toBe("\x03");
    expect(typedWith("D", { ctrl: true, alt: false })).toBe("\x04");
  });

  it("maps the punctuation Ctrl reaches, and leaves the rest", () => {
    const ctrl = { ctrl: true, alt: false };
    expect(typedWith("[", ctrl)).toBe("\x1b");
    expect(typedWith("?", ctrl)).toBe("\x7f");
    expect(typedWith(" ", ctrl)).toBe("\x00");
    expect(typedWith("1", ctrl)).toBe("1");
  });

  it("sends ESC first under Alt, after Ctrl's mapping", () => {
    expect(typedWith("b", { ctrl: false, alt: true })).toBe("\x1bb");
    expect(typedWith("x", { ctrl: true, alt: true })).toBe("\x1b\x18");
  });

  it("passes a paste through untouched", () => {
    expect(typedWith("ls -l", { ctrl: true, alt: true })).toBe("ls -l");
  });
});

describe("arrow", () => {
  it("sends CSI in normal mode and SS3 in application cursor mode", () => {
    expect(arrow("up", false)).toBe("\x1b[A");
    expect(arrow("left", true)).toBe("\x1bOD");
  });
});
