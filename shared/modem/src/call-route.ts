/**
 * Where an imsd call plays. imsd plays and records through PipeWire like any
 * app, so the card stays on its HiFi verb: the Voice Call verb routes the
 * modem's own audio DSP, which imsd does not use. Where the earpiece and the
 * loudspeaker share one PCM, as on the Fairphone 4, UCM lists them as
 * conflicting devices and PipeWire offers each in its own profile, not as two
 * ports of one sink. So the switch is a profile switch.
 */
import type { Audio, AudioCard } from "@domicile-desktop/system-audio/audio";

/** A card's profiles for a call on the earpiece and on the loudspeaker. */
export type CallRoute = {
  card: string;
  earpiece: string;
  speaker: string;
  /** The profile to go back to after the call. */
  before: string;
};

/**
 * A profile name as PipeWire's ACP builds it from UCM: a verb, then its
 * devices in parentheses. Matches `HiFi (Earpiece, Mic)`, with `verb` "HiFi"
 * and `devices` "Earpiece, Mic"; rejects `pro-audio`, which has no device list.
 */
const PROFILE = /^(?<verb>.+) \((?<devices>.+)\)$/;

/** While callaudiod has the card on this verb, the card is the modem's. */
const MODEM_VERB = "Voice Call";

const parts = (name: string) => {
  const groups = PROFILE.exec(name)?.groups;
  return groups === undefined ? undefined : { verb: groups.verb, devices: groups.devices?.split(", ") ?? [] };
};

const routeOf = (card: AudioCard): CallRoute | undefined => {
  const now = card.profile;
  const verb = now === undefined ? undefined : parts(now)?.verb;
  if (now === undefined || verb === undefined || verb === MODEM_VERB) {
    return undefined;
  }
  const withDevice = (device: string) =>
    card.profiles.find(({ name }) => {
      const profile = parts(name);
      return profile?.verb === verb && profile.devices.includes(device);
    })?.name;
  const earpiece = withDevice("Earpiece");
  const speaker = withDevice("Speaker");
  if (earpiece === undefined || speaker === undefined) {
    return undefined;
  }
  // A call that ended without its restore leaves the earpiece on, and media then plays to it.
  return { card: card.id, earpiece, speaker, before: now === earpiece ? speaker : now };
};

/** The first card that can move a call between earpiece and loudspeaker, if any. */
export const callRoute = (audio: Pick<Audio, "cards">): CallRoute | undefined =>
  audio.cards.map(routeOf).find((route) => route !== undefined);
