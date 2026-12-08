import type { Audio } from "@domicile-desktop/system-audio/audio";

/**
 * The apps recording from an input, such as a microphone, each named once
 * in first-seen order. A stream from an output's monitor records what plays,
 * not the room, and does not count.
 */
export const recordingApps = (audio: Pick<Audio, "inputs" | "recording">): string[] => {
  const microphones = new Set(audio.inputs.filter(({ monitor }) => !monitor).map(({ id }) => id));
  const apps = audio.recording
    .filter(({ device }) => device !== undefined && microphones.has(device))
    .map(({ application, title }) => application || title || "An app");
  return [...new Set(apps)];
};
