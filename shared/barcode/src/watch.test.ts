import { expect, test } from "bun:test";

import { watchCodes } from "./watch";

/** A video whose frames the test hands out one by one. */
const fakeVideo = () => {
  const waiting = new Map<number, () => void>();
  let handles = 0;
  return {
    waiting,
    requestVideoFrameCallback: (callback: () => void) => {
      handles += 1;
      waiting.set(handles, callback);
      return handles;
    },
    cancelVideoFrameCallback: (handle: number) => void waiting.delete(handle),
    /** Show the next frame to whoever waits on one. */
    frame: async () => {
      const callbacks = [...waiting.values()];
      waiting.clear();
      for (const callback of callbacks) callback();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
};

test("each frame is read once the last read is done, and codes go to the caller", async () => {
  const video = fakeVideo();
  const reads: string[][] = [["ignored"], [], ["[Interface]"]];
  let reading = 0;
  const found: string[][] = [];
  const stop = watchCodes(
    {
      detect: async (image: typeof video) => {
        expect(image).toBe(video);
        reading += 1;
        return reads.shift() ?? [];
      },
    },
    video,
    (codes) => found.push(codes),
    (error) => expect(error).toBeUndefined(),
  );
  expect(video.waiting.size).toBe(1);
  await video.frame();
  await video.frame();
  await video.frame();
  expect(reading).toBe(3);
  expect(found).toEqual([["ignored"], ["[Interface]"]]);
  stop();
  expect(video.waiting.size).toBe(0);
});

test("a read that ends after the stop reports nothing and asks for no frame", async () => {
  const video = fakeVideo();
  let finish: (codes: string[]) => void = () => undefined;
  const found: string[][] = [];
  const stop = watchCodes(
    { detect: (_image: typeof video) => new Promise<string[]>((resolve) => (finish = resolve)) },
    video,
    (codes) => found.push(codes),
    () => undefined,
  );
  await video.frame();
  stop();
  finish(["late"]);
  await Promise.resolve();
  expect(found).toEqual([]);
  expect(video.waiting.size).toBe(0);
});

test("a failed read goes to onError and ends the watch", async () => {
  const video = fakeVideo();
  const errors: unknown[] = [];
  watchCodes(
    {
      detect: async (_image: typeof video): Promise<string[]> => {
        throw new Error("no module");
      },
    },
    video,
    () => undefined,
    (error) => errors.push(error),
  );
  await video.frame();
  expect(errors).toEqual([new Error("no module")]);
  expect(video.waiting.size).toBe(0);
});
