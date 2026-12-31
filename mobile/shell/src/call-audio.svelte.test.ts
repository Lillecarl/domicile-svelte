import {
  accept,
  type Call,
  CallLine,
  EARPIECE_PROFILE,
  FakeModem,
  FakeSound,
  hangup,
  readCalls,
  SPEAKER_PROFILE,
} from "@domicile-svelte/modem";
import { beforeEach, expect, test } from "bun:test";
import { flushSync } from "svelte";

import { type CallAudioDesk, callAudio, HELD } from "./call-audio.svelte";
import { settle } from "./rotation-fixture";

const FRIEND = "+46700000001";

beforeEach(() => localStorage.clear());

/** A shell on `sound` and `modem`, which may have been there before it. */
const shell = async (modem = new FakeModem({ step: 5, ims: true }), sound = new FakeSound()) => {
  let changed: () => void = () => undefined;
  const session = { locked: false, on: (_: string, fn: () => void) => ((changed = fn), () => undefined) };
  let calls = $state.raw<readonly Call[]>([]);
  let desk: CallAudioDesk | undefined;
  const stop = $effect.root(() => {
    desk = callAudio({ dbus: modem, session } as never, sound, localStorage, () => calls);
  });
  const read = async () => {
    calls = (await readCalls(modem)).unwrapOr([]);
    for (let turn = 0; turn < 3; turn++) {
      flushSync();
      await settle();
    }
  };
  await read();
  return {
    modem,
    sound,
    stop,
    read,
    desk: desk!,
    lock: (locked: boolean) => {
      session.locked = locked;
      modem.locked = locked;
      sound.locked = locked;
      changed();
      return read();
    },
    /** `number` calls over `line`, and is answered. */
    talk: async (line: CallLine) => {
      const path = line === CallLine.Ims ? modem.ringOverIms(FRIEND) : modem.ring(FRIEND);
      await read();
      await accept(modem, { path, line });
      await read();
      return { path, line };
    },
    end: async (call: { path: string; line: CallLine }) => {
      await hangup(modem, call);
      await read();
    },
  };
};

test("an imsd call answered on the locked phone plays on the earpiece, and the card goes back after", async () => {
  const { sound, lock, talk, end, desk, stop } = await shell();
  await lock(true);
  const call = await talk(CallLine.Ims);
  expect([sound.card.profile, desk.speaker]).toEqual([EARPIECE_PROFILE, false]);
  desk.toggleSpeaker();
  await settle();
  expect([sound.card.profile, desk.speaker]).toEqual([SPEAKER_PROFILE, true]);
  desk.toggleSpeaker();
  await settle();
  expect(sound.card.profile).toBe(EARPIECE_PROFILE);
  await end(call);
  expect([sound.card.profile, desk.speaker]).toEqual([SPEAKER_PROFILE, false]);
  expect(localStorage.getItem(HELD)).toBeNull();
  stop();
});

test("a second press counts though the sound server has not told of the first", async () => {
  const { sound, talk, end, desk, stop } = await shell();
  const call = await talk(CallLine.Ims);
  sound.late = true;
  desk.toggleSpeaker();
  await settle();
  expect([sound.card.profile, desk.speaker]).toEqual([SPEAKER_PROFILE, true]);
  desk.toggleSpeaker();
  await settle();
  expect([sound.card.profile, desk.speaker]).toEqual([EARPIECE_PROFILE, false]);
  sound.late = false;
  await end(call);
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  stop();
});

test("a call still ringing moves nothing", async () => {
  const { modem, sound, read, stop } = await shell();
  modem.ringOverIms(FRIEND);
  await read();
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  stop();
});

test("a modem's call on the locked phone has callaudiod's call mode, and its loudspeaker shows", async () => {
  const { modem, sound, lock, talk, end, desk, stop } = await shell();
  await lock(true);
  const call = await talk(CallLine.Modem);
  expect(modem.callAudio.AudioMode).toBe(1);
  desk.toggleSpeaker();
  await settle();
  expect([modem.callAudio.SpeakerState, desk.speaker]).toEqual([1, true]);
  await end(call);
  expect(modem.callAudio.AudioMode).toBe(0);
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  stop();
});

test("a mute that an imsd call leaves is undone, on a locked phone at the unlock", async () => {
  const { sound, lock, talk, end, stop } = await shell();
  const call = await talk(CallLine.Ims);
  await sound.setMuted("alsa_input.platform-sound.HiFi__Mic__source", true);
  await lock(true);
  await end(call);
  expect([sound.card.profile, sound.muted]).toEqual([SPEAKER_PROFILE, true]);
  await lock(false);
  expect(sound.muted).toBe(false);
  expect(localStorage.getItem(HELD)).toBeNull();
  stop();
});

test("a microphone muted before the call stays so", async () => {
  const sound = new FakeSound();
  sound.muted = true;
  const { talk, end, stop } = await shell(undefined, sound);
  await end(await talk(CallLine.Ims));
  expect(sound.muted).toBe(true);
  stop();
});

test("a shell that starts after the call ended puts the card back", async () => {
  const first = await shell();
  const call = await first.talk(CallLine.Ims);
  first.stop();
  await hangup(first.modem, call);
  const { sound, stop } = await shell(first.modem, first.sound);
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  stop();
});

test("an imsd call takes the card again after the modem's call beside it", async () => {
  const { sound, talk, end, stop } = await shell();
  const over = await talk(CallLine.Ims);
  const beside = await talk(CallLine.Modem);
  // As callaudiod does at the end of its call.
  await sound.setProfile(sound.card.id, SPEAKER_PROFILE);
  await end(beside);
  expect(sound.card.profile).toBe(EARPIECE_PROFILE);
  await end(over);
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  stop();
});
