/**
 * Speaker and Mute of a call, on either line, for each screen that shows them.
 * Their state is the sound's own: callaudiod's for the modem's calls, and the
 * card's profile and the microphone's mute for imsd's. So what one screen
 * switches the other shows, and neither tells the other. Where a call plays
 * from its start to its end is the shell's (mobile/shell/src/call-audio.svelte.ts).
 */
import { Err, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import type { Audio, AudioDevice } from "@domicile-desktop/system-audio/audio";
import { type AudioError, AudioErrorKind } from "@domicile-desktop/system-audio/audio-error";
import type { SoundServer } from "@domicile-desktop/system-audio/sound-server";

import { type CallSwitches, enableSpeaker, muteMic, SWITCHES_OFF } from "./audio";
import { callRoute } from "./call-route";
import { type Call, CallLine, CallState, isLive } from "./mm";

export type CallSound = Pick<SoundServer, "watch" | "setProfile" | "setMuted">;

/** The sound server's state, and callaudiod's switches; undefined until each is known. */
export type CallAudio = { sound: Audio | undefined; modem: CallSwitches | undefined };

/** Whether a call on `line` needs call audio: any live one, but one still ringing in. */
export const needsAudio = (calls: readonly Call[], line: CallLine): boolean =>
  calls.some((call) => call.line === line && isLive(call) && call.state !== CallState.RingingIn);

export const microphoneOf = (audio: Audio | undefined): AudioDevice | undefined =>
  audio?.inputs.find((input) => input.default && !input.monitor);

export const audioProblem = (error: AudioError): string =>
  error.kind === AudioErrorKind.Refused ? error.message : `${AudioErrorKind[error.kind]}`;

/** What Speaker and Mute show for a call on `line`. */
export const switchesOf = (line: CallLine, { sound, modem }: CallAudio): CallSwitches => {
  if (line === CallLine.Modem) {
    return modem ?? SWITCHES_OFF;
  }
  const route = sound && callRoute(sound);
  const profile = sound?.cards.find(({ id }) => id === route?.card)?.profile;
  return {
    speaker: route !== undefined && profile === route.speaker,
    muted: microphoneOf(sound)?.muted ?? false,
  };
};

/** `sound` with `card` on `profile`. */
export const onProfile = (sound: Audio, card: string, profile: string): Audio => ({
  ...sound,
  cards: sound.cards.map((each) => (each.id === card ? { ...each, profile } : each)),
});

type Desk = { bus: Pick<Dbus, "call">; sound: CallSound };

/**
 * What an accepted switch makes of the state. The sound server tells of it only
 * later, and a second press before that must not ask for the same again.
 */
export type Switched = (now: CallAudio) => CallAudio;
type Done = Promise<Result<Switched, string>>;

const modemSwitched =
  (change: Partial<CallSwitches>): Switched =>
  (now) => ({ ...now, modem: { ...(now.modem ?? SWITCHES_OFF), ...change } });
const soundSwitched =
  (change: (sound: Audio) => Audio): Switched =>
  (now) => ({ ...now, sound: now.sound && change(now.sound) });

/** Puts a call on `line` on the loudspeaker, or back to the earpiece. */
export const putOnSpeaker = async ({ bus, sound }: Desk, line: CallLine, audio: CallAudio, on: boolean): Done => {
  if (line === CallLine.Modem) {
    return (await enableSpeaker(bus, on)).map(() => modemSwitched({ speaker: on })).mapErr(({ message }) => message);
  }
  const route = audio.sound && callRoute(audio.sound);
  if (route === undefined) {
    return Err("this phone has no earpiece to switch from");
  }
  const profile = on ? route.speaker : route.earpiece;
  return (await sound.setProfile(route.card, profile))
    .map(() => soundSwitched((now) => onProfile(now, route.card, profile)))
    .mapErr(audioProblem);
};

/** Mutes the microphone in a call on `line`, or opens it. */
export const muteCall = async ({ bus, sound }: Desk, line: CallLine, audio: CallAudio, muted: boolean): Done => {
  if (line === CallLine.Modem) {
    return (await muteMic(bus, muted)).map(() => modemSwitched({ muted })).mapErr(({ message }) => message);
  }
  const microphone = microphoneOf(audio.sound);
  if (microphone === undefined) {
    return Err("there is no microphone");
  }
  return (await sound.setMuted(microphone.id, muted))
    .map(() =>
      soundSwitched((now) => ({
        ...now,
        inputs: now.inputs.map((each) => (each.id === microphone.id ? { ...each, muted } : each)),
      })),
    )
    .mapErr(audioProblem);
};
