import { describe, expect, test } from "bun:test";

import { granted, parseGrants } from "./grants.svelte";

const CAMERA = "domicile://app-e85772abb3a1b5603f072008c5ab9c39";

describe("granted", () => {
  const grants = parseGrants([
    `${CAMERA} camera microphone`,
    "",
    "https://example.com",
    "  https://meet.example notifications  ",
  ]);

  test("covers what a line names", () => {
    expect(granted(grants, CAMERA, ["camera"])).toBe(true);
    expect(granted(grants, CAMERA, ["camera", "microphone"])).toBe(true);
  });

  test("not a permission the line leaves out", () => {
    expect(granted(grants, CAMERA, ["camera", "location"])).toBe(false);
  });

  test("not another origin, nor a line with no permission", () => {
    expect(granted(grants, "domicile://app-00000000000000000000000000000000", ["camera"])).toBe(false);
    expect(granted(grants, "https://example.com", ["camera"])).toBe(false);
  });

  test("never for an empty request", () => {
    expect(granted(grants, CAMERA, [])).toBe(false);
  });

  test("a trailing slash and spaces do not matter", () => {
    expect(granted(grants, `${CAMERA}/`, ["microphone"])).toBe(true);
    expect(granted(grants, "https://meet.example/", ["notifications"])).toBe(true);
  });
});
