// What the phone's sound owes its calls, as steps to do.
import type { Audio } from "@domicile-desktop/system-audio/audio";
import { type Call, CallLine, callRoute, microphoneOf, needsAudio } from "@domicile-svelte/modem";

/** What the calls hold of the phone's sound, and what to put back after them. */
export type Held = {
  /** callaudiod has the card in call mode, for the modem's calls. */
  readonly modem: boolean;
  /** An imsd call has the card, which was on the profile `before`. */
  readonly ims?: { readonly card: string; readonly before: string } | undefined;
  /** The microphone was open before an imsd call: a mute that the call leaves is undone. */
  readonly microphone: boolean;
};

export const HOLDS_NOTHING: Held = { modem: false, microphone: false };

/** A step, and what is held once it is done. */
export type Step = { readonly then: (held: Held) => Held } & (
  | { readonly kind: "mode"; readonly call: boolean }
  | { readonly kind: "profile"; readonly card: string; readonly profile: string }
  | { readonly kind: "unmute"; readonly microphone: string }
  | { readonly kind: "note" }
);

const letGoOfMicrophone = (held: Held): Held => ({ ...held, microphone: false });
const letGoOfCard = (held: Held): Held => ({ ...held, ims: undefined });

/**
 * The steps from what is `held` to what `calls` need. One that fails stops no
 * other, and is due again at the next look.
 */
export const stepsFor = (held: Held, calls: readonly Call[], audio: Audio | undefined): readonly Step[] => {
  const modem = needsAudio(calls, CallLine.Modem);
  if (modem !== held.modem) {
    // callaudiod moves the same card: an imsd call lets go of it, and takes it again after.
    return [{ kind: "mode", call: modem, then: (now) => ({ ...(modem ? letGoOfCard(now) : now), modem }) }];
  }
  // Before the sound server's first state there is no card to read.
  if (audio === undefined || modem) {
    return [];
  }
  const microphone = microphoneOf(audio);
  if (needsAudio(calls, CallLine.Ims)) {
    if (held.ims !== undefined) {
      return [];
    }
    if (!held.microphone && microphone?.muted === false) {
      return [{ kind: "note", then: (now) => ({ ...now, microphone: true }) }];
    }
    const route = callRoute(audio);
    if (route === undefined) {
      return [];
    }
    const { card, earpiece, before } = route;
    return [{ kind: "profile", card, profile: earpiece, then: (now) => ({ ...now, ims: { card, before } }) }];
  }
  const steps: Step[] = [];
  if (held.microphone && microphone !== undefined) {
    // Before the card: WirePlumber keeps a source's mute by name, so a mute that the switch meets outlives the call.
    steps.push(
      microphone.muted
        ? { kind: "unmute", microphone: microphone.id, then: letGoOfMicrophone }
        : { kind: "note", then: letGoOfMicrophone },
    );
  }
  if (held.ims !== undefined) {
    steps.push({ kind: "profile", card: held.ims.card, profile: held.ims.before, then: letGoOfCard });
  }
  return steps;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** What a shell before this one held, from `text`; nothing where it does not say. */
export const heldFrom = (text: string | null): Held => {
  try {
    const read: unknown = JSON.parse(text ?? "null");
    if (!isRecord(read)) {
      return HOLDS_NOTHING;
    }
    const { modem, ims, microphone } = read;
    return {
      modem: modem === true,
      microphone: microphone === true,
      ims:
        isRecord(ims) && typeof ims["card"] === "string" && typeof ims["before"] === "string"
          ? { card: ims["card"], before: ims["before"] }
          : undefined,
    };
  } catch {
    return HOLDS_NOTHING;
  }
};

/** Whether anything is held, so that the sound server is to be watched. */
export const holdsAny = ({ modem, ims, microphone }: Held): boolean => modem || microphone || ims !== undefined;
