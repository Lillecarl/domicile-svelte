import { describe, expect, test } from "bun:test";

import { Capturing } from "@domicile-desktop/sdk/portal";

import { chordRecord, clockOf, recordedAt, recordingsOf } from "./recording";

const recording = (id: number, recordedMs = 0, runningSinceMs: number | null = 1_000) =>
  Capturing.Recording(
    { id, appId: "" },
    {
      sources: [],
      file: `/tmp/${id}.webm`,
      recordedMs,
      runningSinceMs: runningSinceMs ?? undefined,
    },
  );
const cast = Capturing.ScreenCast({ id: 9, appId: "obs" }, { sources: [] });

describe("recording", () => {
  test("only the shell's own recordings count", () => {
    expect(recordingsOf([cast, recording(1)]).map(({ id }) => id)).toEqual([1]);
  });

  test("the chord starts a recording when none runs", () => {
    expect(chordRecord([])).toBe("start");
    expect(chordRecord([cast])).toBe("start");
  });

  test("the chord stops every running recording, an app's cast left alone", () => {
    expect(chordRecord([cast, recording(1), recording(2)])).toEqual({ stop: [1, 2] });
  });

  test("time recorded counts the running stretch, not the pause", () => {
    expect(recordedAt(recording(1, 5_000, 10_000), 12_500)).toBe(7_500);
    expect(recordedAt(recording(1, 5_000, null), 99_000)).toBe(5_000);
    expect(recordedAt(recording(1, 0, 10_000), 9_000)).toBe(0);
  });

  test("a duration reads as a recorder's clock", () => {
    expect(clockOf(7_400)).toBe("0:07");
    expect(clockOf(750_000)).toBe("12:30");
    expect(clockOf(3_723_000)).toBe("1:02:03");
  });
});
