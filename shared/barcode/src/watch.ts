/** What `watchCodes` needs of a `<video>`. */
export type Frames = {
  requestVideoFrameCallback(callback: () => void): number;
  cancelVideoFrameCallback(handle: number): void;
};

/**
 * Read the codes in each new frame of `video` until the returned stop is
 * called. A read starts only after the last one ended, so a slow decoder
 * skips frames instead of stacking reads. A failed read ends the watch.
 */
export const watchCodes = <Source extends Frames, Code>(
  detector: { detect(image: NoInfer<Source>): Promise<Code[]> },
  video: Source,
  onCodes: (codes: Code[]) => void,
  onError: (error: unknown) => void,
): (() => void) => {
  let stopped = false;
  let handle: number | undefined;
  const next = () => {
    handle = video.requestVideoFrameCallback(() => {
      handle = undefined;
      detector.detect(video).then(
        (codes) => {
          if (stopped) return;
          if (codes.length > 0) onCodes(codes);
          if (!stopped) next();
        },
        (error: unknown) => {
          if (!stopped) onError(error);
        },
      );
    });
  };
  next();
  return () => {
    stopped = true;
    if (handle !== undefined) video.cancelVideoFrameCallback(handle);
  };
};
