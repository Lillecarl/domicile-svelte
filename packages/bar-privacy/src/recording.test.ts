import { describe, expect, test } from "bun:test";

import { recordingApps } from "./recording";

const device = (id: string, monitor: boolean) => ({
  id,
  name: id,
  description: id,
  volume: 1,
  muted: false,
  default: false,
  monitor,
  ports: [],
  port: undefined,
});
const stream = (application: string, from: string | undefined, title?: string) => ({
  id: `stream:${application}`,
  application,
  title,
  volume: 1,
  muted: false,
  device: from,
});

const inputs = [device("source:mic", false), device("source:speaker.monitor", true)];

describe("recordingApps", () => {
  test("names each app recording a microphone once", () => {
    const recording = [
      stream("Chromium", "source:mic"),
      stream("Chromium", "source:mic"),
      stream("arecord", "source:mic"),
    ];
    expect(recordingApps({ inputs, recording })).toEqual(["Chromium", "arecord"]);
  });

  test("not a recording of an output's monitor, nor one with no known device", () => {
    const recording = [
      stream("obs", "source:speaker.monitor"),
      stream("lost", undefined),
      stream("gone", "source:old"),
    ];
    expect(recordingApps({ inputs, recording })).toEqual([]);
  });

  test("an app with no name goes by its stream title", () => {
    expect(recordingApps({ inputs, recording: [stream("", "source:mic", "Voice memo")] })).toEqual(["Voice memo"]);
  });
});
