/**
 * A sound server in memory with the Fairphone 4's card: the earpiece and the
 * loudspeaker in separate HiFi profiles, and one microphone.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import { Asked } from "@domicile-desktop/system-audio/asked";
import type { Audio, AudioCard } from "@domicile-desktop/system-audio/audio";
import { AudioError } from "@domicile-desktop/system-audio/audio-error";

import type { CallSound } from "./call-sound";

export const SPEAKER_PROFILE = "HiFi (Mic, Speaker)";
export const EARPIECE_PROFILE = "HiFi (Earpiece, Mic)";
export const MICROPHONE = "alsa_input.platform-sound.HiFi__Mic__source";

const done = (): Result<Asked, AudioError> => Ok(Asked.Done);

const choice = (name: string) => ({ name, description: name, available: true });

export class FakeSound implements CallSound {
  card: AudioCard = {
    id: "alsa_card.platform-sound",
    description: "sound",
    profiles: [SPEAKER_PROFILE, EARPIECE_PROFILE, "Voice Call (Earpiece, Mic)", "pro-audio", "off"].map(choice),
    profile: SPEAKER_PROFILE,
  };
  muted = false;
  /** Whether the desk is locked, and refuses the microphone's mute (domicile docs/LOCK.md). */
  locked = false;
  /** Whether changes are told only by `report`, as a busy phone's server tells them late. */
  late = false;
  readonly #listeners = new Set<(audio: Audio) => void>();

  #audio(): Audio {
    const microphone = {
      id: MICROPHONE,
      description: "Mic",
      volume: 1,
      muted: this.muted,
      default: true,
      monitor: false,
      ports: [],
      port: undefined,
    };
    return { outputs: [], inputs: [microphone], playback: [], recording: [], cards: [this.card], meters: new Map() };
  }

  #changed(): void {
    if (!this.late) {
      this.report();
    }
  }

  report(): void {
    const audio = this.#audio();
    this.#listeners.forEach((listener) => listener(audio));
  }

  watch = (onAudio: (audio: Audio) => void): (() => void) => {
    this.#listeners.add(onAudio);
    queueMicrotask(() => onAudio(this.#audio()));
    return () => this.#listeners.delete(onAudio);
  };

  setProfile = async (card: string, profile: string) => {
    if (card === this.card.id) {
      this.card = { ...this.card, profile };
      this.#changed();
    }
    return done();
  };

  setMuted = async (id: string, muted: boolean): Promise<Result<Asked, AudioError>> => {
    if (this.locked) {
      return Err(AudioError.Refused("locked"));
    }
    if (id === MICROPHONE) {
      this.muted = muted;
      this.#changed();
    }
    return done();
  };
}
