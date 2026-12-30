import { describe, expect, test } from "bun:test";

import { forget, grantLines, granted, keepsAnswers, parseGrants, remember } from "./grants.svelte";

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

describe("remember", () => {
  test("adds to what an origin had, and leaves the old grants alone", () => {
    const before = parseGrants([`${CAMERA} microphone`]);
    const after = remember(before, `${CAMERA}/`, ["camera"]);
    expect(granted(after, CAMERA, ["camera", "microphone"])).toBe(true);
    expect(granted(before, CAMERA, ["camera"])).toBe(false);
  });
});

describe("forget", () => {
  test("takes one permission and keeps the rest", () => {
    const after = forget(parseGrants([`${CAMERA} camera microphone`]), `${CAMERA}/`, ["camera"]);
    expect(granted(after, CAMERA, ["camera"])).toBe(false);
    expect(granted(after, CAMERA, ["microphone"])).toBe(true);
  });

  test("drops an origin left with nothing", () => {
    const after = forget(parseGrants([`${CAMERA} camera`, "https://meet.example camera"]), CAMERA, ["camera"]);
    expect(grantLines(after)).toEqual(["https://meet.example camera"]);
  });
});

describe("grantLines", () => {
  test("read back as the same grants", () => {
    const lines = [`${CAMERA} camera microphone`, "https://meet.example notifications"];
    expect(grantLines(parseGrants([...lines, "", `${CAMERA}/ camera`]))).toEqual(lines);
  });
});

describe("keepsAnswers", () => {
  test("for sites, not for app pages", () => {
    expect(keepsAnswers("https://meet.example")).toBe(true);
    expect(keepsAnswers("chrome-extension://abc")).toBe(true);
    expect(keepsAnswers(CAMERA)).toBe(false);
  });
});
