import { describe as group, expect, spyOn, test } from "bun:test";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { describe, failed } from "./failure";

group("describe", () => {
  test("a desk error names its kind and message", () => {
    expect(describe({ kind: SystemErrorKind.NotFound, message: "no such window" })).toBe("NotFound: no such window");
  });

  test("an Error names its class and message", () => {
    expect(describe(new TypeError("bad"))).toBe("TypeError: bad");
  });

  test("other values read as JSON, and strings as themselves", () => {
    expect(describe({ a: 1 })).toBe('{"a":1}');
    expect(describe("plain")).toBe("plain");
    expect(describe(undefined)).toBe("undefined");
  });

  test("a value JSON cannot hold still reads as something", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(describe(loop)).toBe("[object Object]");
  });
});

test("failed logs every part in words, and answers undefined", () => {
  const log = spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const answer = failed("[windows] no still of", { id: 2 })({ kind: SystemErrorKind.Other, message: "gone" });
    expect(answer).toBeUndefined();
    expect(log).toHaveBeenCalledWith("[windows] no still of", '{"id":2}', "Other: gone");
  } finally {
    log.mockRestore();
  }
});
