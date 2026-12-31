// Where the phone's calls play. The shell does it, not the Phone app: it runs
// the whole session, on the locked phone and with no Phone window too.

import type { Domicile } from "@domicile-desktop/sdk/shell";
import type { Audio } from "@domicile-desktop/system-audio/audio";
import {
  AudioMode,
  audioProblem,
  type Call,
  CallLine,
  type CallSound,
  type CallSwitches,
  needsAudio,
  onProfile,
  putOnSpeaker,
  selectMode,
  SWITCHES_OFF,
  switchesOf,
  watchSwitches,
} from "@domicile-svelte/modem";
import { acrossLocks, failed, InOrder } from "@domicile-svelte/svelte";
import { untrack } from "svelte";

import { heldFrom, holdsAny, type Step, stepsFor } from "./call-audio";
import { shownOverLock } from "./incoming";

/** Where what the calls hold is kept: a shell that restarts in a call still puts it back. */
export const HELD = "phone.callAudio";

export type CallAudioDesk = {
  readonly speaker: boolean;
  readonly muted: boolean;
  /** The shown call goes to the loudspeaker, or back to the earpiece. */
  toggleSpeaker: () => void;
};

const fail = failed("[phone] call audio");

/** Routes `calls` to the earpiece and the card back after, and tells of the shown call's switches. */
export const callAudio = (
  domicile: Pick<Domicile, "dbus" | "session">,
  sound: CallSound,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  calls: () => readonly Call[],
): CallAudioDesk => {
  let held = $state.raw(heldFrom(storage.getItem(HELD)));
  let audio = $state.raw<Audio>();
  let modem = $state.raw<CallSwitches>();
  const turns = new InOrder();
  const line = $derived(shownOverLock(calls())?.line);
  const switches = $derived(line === undefined ? SWITCHES_OFF : switchesOf(line, { sound: audio, modem }));

  /** Asks for `step`: what went wrong, if anything. */
  const ask = async (step: Step): Promise<string | undefined> => {
    switch (step.kind) {
      case "note":
        return undefined;
      case "mode":
        return (await selectMode(domicile.dbus, step.call ? AudioMode.Call : AudioMode.Default)).match({
          Ok: () => undefined,
          Err: ({ message }) => message,
        });
      case "profile":
        return (await sound.setProfile(step.card, step.profile)).match({ Ok: () => undefined, Err: audioProblem });
      case "unmute":
        return (await sound.setMuted(step.microphone, false)).match({ Ok: () => undefined, Err: audioProblem });
    }
  };
  const doStep = async (step: Step): Promise<boolean> => {
    const problem = await ask(step);
    if (problem !== undefined) {
      fail(problem);
      return false;
    }
    if (step.kind === "profile" && audio !== undefined) {
      audio = onProfile(audio, step.card, step.profile);
    }
    held = step.then(held);
    if (holdsAny(held)) {
      storage.setItem(HELD, JSON.stringify(held));
    } else {
      storage.removeItem(HELD);
    }
    return true;
  };
  const settle = async (): Promise<void> => {
    let steps = stepsFor(held, calls(), audio);
    while (steps.length > 0) {
      let all = true;
      for (const step of steps) {
        all = (await doStep(step)) && all;
      }
      if (!all) {
        // Due again at the next change: of the calls, of the sound, or the unlock.
        return;
      }
      steps = stepsFor(held, calls(), audio);
    }
  };
  const look = () => void turns.run(settle).catch(fail);

  // From the first ring, so that the card is known as the call is answered.
  const watching = $derived(calls().length > 0 || holdsAny(held));
  $effect(() => {
    if (!watching) {
      return;
    }
    const stop = sound.watch((now) => (audio = now));
    return () => {
      stop();
      audio = undefined;
    };
  });
  const onModem = $derived(needsAudio(calls(), CallLine.Modem));
  $effect(() => {
    if (!onModem) {
      return;
    }
    const stop = acrossLocks(domicile.session, watchSwitches(domicile.dbus))((now) => (modem = now));
    return () => {
      stop();
      modem = undefined;
    };
  });
  // The effects talk to the desk: a step is a call to it.
  $effect(() => {
    void calls();
    void audio;
    untrack(look);
  });
  $effect(() => domicile.session.on("lockchange", look));

  return {
    get speaker() {
      return switches.speaker;
    },
    get muted() {
      return switches.muted;
    },
    toggleSpeaker: () => {
      if (line !== undefined) {
        void putOnSpeaker({ bus: domicile.dbus, sound }, line, { sound: audio, modem }, !switches.speaker).then(
          (done) =>
            done.match({
              Ok: (switched) => ({ sound: audio, modem } = switched({ sound: audio, modem })),
              Err: failed("[phone] speaker"),
            }),
        );
      }
    },
  };
};
