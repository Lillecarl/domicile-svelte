import { describe, expect, test } from "bun:test";

import { cameraToward, facingOf } from "./camera-toward";

const BACK = "Built-in Back Camera";
const FRONT = "Built-in Front Camera";

/** Cameras in the engine's order; their names show from the first open on, or from the start. */
const phone = (labels: readonly string[], allowed = false) => {
  const live = new Set<string>();
  const opened: string[] = [];
  const cameras = {
    enumerateDevices: () =>
      Promise.resolve(
        labels.map((label, at) => ({
          kind: "videoinput",
          label: allowed ? label : "",
          deviceId: allowed ? `id${at.toString()}` : "",
        })) as unknown as MediaDeviceInfo[],
      ),
    getUserMedia: ({ video }: MediaStreamConstraints = {}) => {
      allowed = true;
      const { deviceId } = video as { deviceId?: { exact: string } };
      const label = labels[deviceId === undefined ? 0 : Number(deviceId.exact.slice(2))] ?? "";
      live.add(label);
      opened.push(label);
      const track = { label, stop: () => live.delete(label) };
      return Promise.resolve({ getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream);
    },
  };
  return { cameras, live, opened };
};

describe("cameraToward", () => {
  test("the back camera, whichever the engine lists first, and no other stays open", async () => {
    for (const labels of [
      [BACK, FRONT],
      [FRONT, BACK],
    ]) {
      const { cameras, live } = phone(labels);
      await cameraToward("environment", {}, cameras);
      expect([...live]).toEqual([BACK]);
    }
  });

  test("once the names are known only the right one is opened", async () => {
    const { cameras, opened } = phone([FRONT, BACK], true);
    await cameraToward("environment", {}, cameras);
    await cameraToward("user", {}, cameras);
    expect(opened).toEqual([BACK, FRONT]);
  });

  test("a camera that does not say, or the only one there is, will do", async () => {
    for (const label of ["USB Webcam", FRONT]) {
      const { cameras, live, opened } = phone([label]);
      await cameraToward("environment", {}, cameras);
      expect([...live]).toEqual([label]);
      expect(opened).toEqual([label]);
    }
  });
});

test("a name says which way only with a word of its own", () => {
  expect([BACK, "Rear camera", FRONT, "Backlit Cam", ""].map(facingOf)).toEqual([
    "environment",
    "environment",
    "user",
    undefined,
    undefined,
  ]);
});
