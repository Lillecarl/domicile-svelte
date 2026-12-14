import { describe, expect, test } from "bun:test";

import { type FocusFacts, focusStep } from "./focus-step";

const facts = (over: Partial<FocusFacts> = {}): FocusFacts => ({
  overview: false,
  shellDrawn: () => false,
  frameOf: () => undefined,
  ...over,
});

const focus = (key: string) => ({ kind: "focus" as const, key, warp: false });

describe("focusStep", () => {
  test("the overview keeps the keyboard whatever is owed", () => {
    for (const owed of [focus("a"), { kind: "shell" as const }, { kind: "release" as const }]) {
      expect(focusStep(owed, facts({ overview: true }))).toEqual({ kind: "overview" });
    }
  });

  test("release and shell pass through", () => {
    expect(focusStep({ kind: "release" }, facts())).toEqual({ kind: "release" });
    expect(focusStep({ kind: "shell" }, facts())).toEqual({ kind: "shell" });
  });

  test("a window the shell draws gives the shell the keyboard", () => {
    expect(focusStep(focus("own:x"), facts({ shellDrawn: () => true, frameOf: () => "now" }))).toEqual({
      kind: "shell",
    });
  });

  test("a native window takes it from the compositor", () => {
    expect(focusStep(focus("app-1"), facts())).toEqual({ kind: "native", key: "app-1" });
  });

  test("a page takes it through its frame, as the frame can", () => {
    for (const frame of ["now", "later", "gone"] as const) {
      expect(focusStep(focus("p"), facts({ frameOf: () => frame }))).toEqual({ kind: "page", key: "p", frame });
    }
  });
});
