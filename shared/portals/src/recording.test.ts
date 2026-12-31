import { CastSource, PortalAnswer } from "@domicile-desktop/sdk/portal";
import { expect, test } from "bun:test";

import { DEFAULT_TAKES, recordingOf, takesOf } from "./recording";

const screen = CastSource.Monitor({ name: "DSI-1", description: "", size: [432, 936] });

test("each choice is kept, and one that is unreadable is the default", () => {
  expect(takesOf('{"sound":false,"microphone":true}')).toEqual({ sound: false, microphone: true });
  expect(takesOf('{"sound":"no","microphone":true}')).toEqual({ sound: true, microphone: true });
  for (const text of [null, "", "null", "7", "{"]) {
    expect(takesOf(text)).toEqual(DEFAULT_TAKES);
  }
});

test("the microphone is off until it is turned on", () => {
  expect(DEFAULT_TAKES).toEqual({ sound: true, microphone: false });
});

test("the sound and the microphone are recorded apart from each other", () => {
  const microphone = { node: undefined, ownTrack: false };
  expect(recordingOf([screen], { sound: true, microphone: false })).toEqual(PortalAnswer.ScreenCast([screen]));
  expect(recordingOf([screen], { sound: true, microphone: true })).toEqual(
    PortalAnswer.ScreenCast([screen], { microphone }),
  );
  expect(recordingOf([screen], { sound: false, microphone: true })).toEqual(
    PortalAnswer.ScreenCast([screen], { microphone }, true),
  );
  expect(recordingOf([screen], { sound: false, microphone: false })).toEqual(
    PortalAnswer.ScreenCast([screen], {}, true),
  );
});
