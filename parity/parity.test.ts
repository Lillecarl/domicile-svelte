import { describe, expect, test } from "bun:test";

import { commitsOf, packagesIn, type Parity, problemsOf, stale, unlisted } from "./parity";

const parity = (feature: Parity["feature"]): Parity => ({
  source: { repo: "", checkout: "", ref: "", path: "m", checked: "", checked_on: "" },
  feature,
});

describe("packagesIn", () => {
  test("finds each directory with a package.json under the path", () => {
    expect(
      packagesIn(
        [
          "m/bar/package.json",
          "m/bar/src/x.ts",
          "m/bar-modules/clock/package.json",
          "m/bar/node_modules/y/package.json",
          "other/package.json",
        ],
        "m",
      ),
    ).toEqual(["bar", "bar-modules/clock"]);
  });
});

describe("unlisted and stale", () => {
  const listed = parity([
    { package: "bar", feature: "Bar", status: "done" },
    { package: "portal-dialogs", feature: "Dialogs", status: "done" },
    { package: "gone", feature: "Gone", status: "todo" },
  ]);
  const upstream = ["bar", "portal-dialogs/print", "portal-dialogs/usb", "wallpaper"];

  test("a parent entry covers the packages under it", () => {
    expect(unlisted(listed, upstream)).toEqual(["wallpaper"]);
  });

  test("an entry with no package upstream is stale", () => {
    expect(stale(listed, upstream)).toEqual(["gone"]);
  });
});

describe("problemsOf", () => {
  test("a skip or partial needs notes, a todo an issue, and a status must be known", () => {
    expect(
      problemsOf(
        parity([
          { package: "a", feature: "A", status: "skip" },
          { package: "b", feature: "B", status: "partial", notes: "half" },
          { package: "c", feature: "C", status: "maybe" as "open" },
          { package: "d", feature: "D", status: "todo" },
          { package: "e", feature: "E", status: "todo", issue: 1 },
        ]),
      ),
    ).toEqual(["a: A: a skip needs notes", 'c: C: unknown status "maybe"', "d: D: a todo needs an issue"]);
  });
});

describe("commitsOf", () => {
  test("reads each commit and the packages it touched", () => {
    const log =
      "\u0000abc\t2026-11-30\tFix the clock\n\nm/bar-modules/clock/src/x.ts\ndocs/y.md\n" +
      "\u0000def\t2026-11-29\tDocs only\n\ndocs/z.md\n";
    expect(commitsOf(log, "m", ["bar", "bar-modules/clock"])).toEqual([
      { hash: "abc", date: "2026-11-30", subject: "Fix the clock", packages: ["bar-modules/clock"] },
      { hash: "def", date: "2026-11-29", subject: "Docs only", packages: [] },
    ]);
  });
});
