import { describe, expect, test } from "bun:test";

import { byDay, type Shot, shotOf, takenAt } from "./library";

const at = (y: number, mo: number, d: number, h = 12, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s).getTime();

describe("when a file was taken", () => {
  test("a camera's name says it, to the second", () => {
    expect(takenAt("IMG_20261228_231502.jpg", 0)).toBe(at(2026, 12, 28, 23, 15, 2));
    expect(takenAt("VID_20261201_080000.mp4", 0)).toBe(at(2026, 12, 1, 8));
    expect(takenAt("PXL_20250704_101112345.jpg", 0)).toBe(at(2025, 7, 4, 10, 11, 12));
  });

  test("any other name, or an impossible date, takes the file's time", () => {
    expect(takenAt("sunset.jpg", 42)).toBe(42);
    expect(takenAt("IMG_20261340_000000.jpg", 42)).toBe(42);
  });
});

describe("what the library shows", () => {
  test("photos and videos, not other files", () => {
    expect(shotOf("/h/Pictures/a.png", 5)).toEqual({
      path: "/h/Pictures/a.png",
      name: "a.png",
      kind: "image",
      taken: 5,
    });
    expect(shotOf("/h/Videos/b.webm", 6)?.kind).toBe("video");
    expect(shotOf("/h/Music/c.mp3", 7)).toBeUndefined();
    expect(shotOf("/h/Pictures/d.pdf", 8)).toBeUndefined();
    expect(shotOf("/h/Pictures/e.ppm", 9)).toBeUndefined();
  });
});

describe("by day", () => {
  const now = at(2026, 12, 28, 23);
  const shot = (name: string, taken: number): Shot => ({ path: `/h/${name}`, name, kind: "image", taken });

  test("newest first, a group per day, today and yesterday by name", () => {
    const days = byDay(
      [
        shot("old.jpg", at(2026, 11, 3, 9)),
        shot("morning.jpg", at(2026, 12, 28, 8)),
        shot("night.jpg", at(2026, 12, 28, 22)),
        shot("late.jpg", at(2026, 12, 27, 23, 59)),
      ],
      now,
      "en-GB",
    );
    expect(days.map((day) => day.label)).toEqual(["Today", "Yesterday", "Tuesday, 3 November 2026"]);
    expect(days[0]?.shots.map((each) => each.name)).toEqual(["night.jpg", "morning.jpg"]);
    expect(days.flatMap((day) => day.shots).map((each) => each.name)).toEqual([
      "night.jpg",
      "morning.jpg",
      "late.jpg",
      "old.jpg",
    ]);
  });

  test("no shots, no days", () => {
    expect(byDay([], now, "en-GB")).toEqual([]);
  });
});
