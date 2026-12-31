/** What the shell's own screen recording takes besides the picture, kept for the next one. */
import { type CastSource, PortalAnswer } from "@domicile-desktop/sdk/portal";

/** Where the choices are kept. */
export const RECORDING = "recording.takes";

export type Takes = {
  /** What the desktop plays. */
  readonly sound: boolean;
  /** The default microphone. */
  readonly microphone: boolean;
};

/** A microphone hears the room, so it is on only when a person turned it on. */
export const DEFAULT_TAKES: Takes = { sound: true, microphone: false };

/** The kept choices in `text`; one that is missing or unreadable is the default. */
export const takesOf = (text: string | null): Takes => {
  let kept: unknown;
  try {
    kept = JSON.parse(text ?? "null");
  } catch {
    // Not JSON: nothing this shell wrote.
    return DEFAULT_TAKES;
  }
  const { sound, microphone } = (typeof kept === "object" && kept !== null ? kept : {}) as Record<string, unknown>;
  return {
    sound: typeof sound === "boolean" ? sound : DEFAULT_TAKES.sound,
    microphone: typeof microphone === "boolean" ? microphone : DEFAULT_TAKES.microphone,
  };
};

/** The picker's answer that records `sources` with what `takes` says. */
export const recordingOf = (sources: readonly CastSource[], { sound, microphone }: Takes): PortalAnswer =>
  PortalAnswer.ScreenCast(
    sources,
    // Mixed into the sound: many players play one track of a file only.
    { microphone: microphone ? { node: undefined, ownTrack: false } : undefined },
    !sound,
  );
