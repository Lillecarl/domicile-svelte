import { type Capturing, CapturingKind } from "@domicile-desktop/sdk/portal";

export type Recording = Extract<Capturing, { kind: CapturingKind.Recording }>;

/** The shell's own screen recordings among the running captures. */
export const recordingsOf = (captures: readonly Capturing[]): Recording[] =>
  captures.filter((capture): capture is Recording => capture.kind === CapturingKind.Recording);

/**
 * What the record chord does: stop the running recordings, or start one when
 * none runs. A chord that only starts left the person no way they could find
 * to end it (#85).
 */
export const chordRecord = (captures: readonly Capturing[]): { stop: number[] } | "start" => {
  const running = recordingsOf(captures);
  return running.length === 0 ? "start" : { stop: running.map(({ id }) => id) };
};

/** How long it has recorded at `nowMs`, pauses left out. */
export const recordedAt = (recording: Recording, nowMs: number): number =>
  recording.recordedMs + (recording.runningSinceMs === undefined ? 0 : Math.max(0, nowMs - recording.runningSinceMs));

/** A duration as a phone's recorder shows it: "0:07", "12:30", "1:02:03". */
export const clockOf = (ms: number): string => {
  const total = Math.floor(ms / 1000);
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const two = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
};
