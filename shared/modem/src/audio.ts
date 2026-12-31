/**
 * Call audio through callaudiod on the session bus: it switches the sound
 * card's UCM verb to "Voice Call" for a call and back after, and sets the
 * speaker and the microphone. D-Bus starts it on the first call.
 */
import type { Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { watchProperties } from "@domicile-desktop/sdk/desktop/dbus-properties";
import { Bus, type SystemError } from "@domicile-desktop/sdk/system";
import { fromListening, type Watch } from "@domicile-svelte/svelte";

const SERVICE = "org.mobian_project.CallAudio";
const PATH = "/org/mobian_project/CallAudio";

/** callaudiod's CallAudioMode. */
export enum AudioMode {
  Default = 0,
  Call = 1,
}

/** callaudiod's CallAudioSpeakerState for a call on the loudspeaker; 0 is off, and 255 not known. */
const SPEAKER_ON = 1;
/** callaudiod's CallAudioMicState for a muted microphone; 1 is open, and 255 not known. */
const MIC_OFF = 0;

/** What a call's Speaker and Mute are switched to. */
export type CallSwitches = { readonly speaker: boolean; readonly muted: boolean };
export const SWITCHES_OFF: CallSwitches = { speaker: false, muted: false };

type Done = Promise<Result<"done", SystemError>>;

const call = async (dbus: Pick<Dbus, "call">, member: string, signature: string, value: unknown): Done =>
  (
    await dbus.call({
      bus: Bus.Session,
      destination: SERVICE,
      path: PATH,
      interface: SERVICE,
      member,
      signature,
      body: [value],
    })
  ).map(() => "done" as const);

export const selectMode = (dbus: Pick<Dbus, "call">, mode: AudioMode): Done => call(dbus, "SelectMode", "u", mode);
export const enableSpeaker = (dbus: Pick<Dbus, "call">, on: boolean): Done => call(dbus, "EnableSpeaker", "b", on);
/** The switches of the modem's calls. */
export const watchSwitches =
  (dbus: Pick<Dbus, "call" | "match">): Watch<CallSwitches> =>
  (onValue) =>
    fromListening(
      () => watchProperties(dbus, { bus: Bus.Session, destination: SERVICE, path: PATH, interface: SERVICE }),
      "the call's switches",
    )((properties) =>
      onValue({
        speaker: properties["SpeakerState"]?.value === SPEAKER_ON,
        muted: properties["MicState"]?.value === MIC_OFF,
      }),
    );
export const muteMic = (dbus: Pick<Dbus, "call">, mute: boolean): Done => call(dbus, "MuteMic", "b", mute);
