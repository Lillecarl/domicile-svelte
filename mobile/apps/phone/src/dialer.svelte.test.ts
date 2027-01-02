import { Err } from "@cprussin/option-result";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import {
  appendCalls,
  CallLine,
  CallOutcome,
  CallState,
  EARPIECE_PROFILE,
  FakeModem,
  FakeSound,
  memoryFiles,
  SPEAKER_PROFILE,
} from "@domicile-svelte/modem";
import { expect, test } from "bun:test";

import { Dialer } from "./dialer.svelte";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("a call over imsd is logged though imsd forgets it as it ends, and leaves callaudiod alone", async () => {
  const fake = new FakeModem({ step: 5, ims: true });
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound: new FakeSound() });
  const stop = dialer.start();
  await wait(10);
  expect(dialer.ims).toBe(true);
  await dialer.dial("90510");
  await wait(30);
  const call = dialer.current;
  expect(call?.line).toBe(CallLine.Ims);
  expect(call?.state).toBe(CallState.Active);
  await dialer.hangup(call!);
  await wait(20);
  stop();
  expect(dialer.log).toHaveLength(1);
  expect(dialer.log[0]).toMatchObject({ number: "90510", incoming: false, outcome: CallOutcome.Answered });
  expect(fake.log.some(({ destination }) => destination === "org.mobian_project.CallAudio")).toBe(false);
  expect(fake.log.some(({ member }) => member === "DeleteCall" || member === "CreateCall")).toBe(false);
});

test("an emergency number goes to ModemManager though imsd is registered", async () => {
  const fake = new FakeModem({ step: 5, ims: true });
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound: new FakeSound() });
  const stop = dialer.start();
  await wait(10);
  await dialer.dial("112");
  stop();
  expect(fake.log.some(({ member }) => member === "CreateCall")).toBe(true);
  expect(fake.log.some(({ member }) => member === "Dial")).toBe(false);
});

/** A phone whose desk a test locks: the modem says the calls alone, and no file is read or written. */
const lockable = () => {
  const fake = new FakeModem({ step: 5 });
  const files = memoryFiles();
  const refused = Err<never, SystemError>({ kind: SystemErrorKind.Locked, message: "locked" });
  const guarded = {
    ...files,
    readText: async (path: string) => (fake.locked ? refused : files.readText(path)),
    createDir: async (path: string) => (fake.locked ? refused : files.createDir(path)),
    write: async (path: string, data: string) => (fake.locked ? refused : files.write(path, data)),
  };
  return { fake, files, desktop: { bus: fake, files: guarded as never, sound: new FakeSound() } };
};

test("a call that ends on the locked phone is the shell's to log, and shows once it did", async () => {
  const { fake, files, desktop } = lockable();
  const dialer = new Dialer(desktop);
  const stop = dialer.start();
  await wait(10);
  fake.locked = true;
  const missed = fake.ring("+46700000001");
  await wait(20);
  fake.farHangup(missed);
  await wait(20);
  expect(dialer.problem).toBeUndefined();

  fake.locked = false;
  const entry = {
    id: "shell",
    number: "+46700000001",
    incoming: true,
    at: "2026-12-31T04:00:00.000Z",
    outcome: CallOutcome.Missed,
    seconds: 0,
  };
  await appendCalls(files, [entry]);
  await wait(20);
  expect(dialer.log).toEqual([entry]);

  // The next one ends unlocked: the app adds it to what the shell wrote.
  const next = fake.ring("+46700000003");
  await wait(20);
  fake.farHangup(next);
  await wait(20);
  expect(dialer.log.map(({ number }) => number)).toEqual(["+46700000001", "+46700000003"]);
  expect(fake.log.filter(({ member }) => member === "DeleteCall").map(({ body }) => body?.[0])).toEqual(
    expect.arrayContaining([missed, next]),
  );
  stop();
});

test("a second call is answered beside the first, which waits on hold and comes back", async () => {
  const fake = new FakeModem({ step: 1 });
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound: new FakeSound() });
  const stop = dialer.start();
  await wait(10);
  const shown = () => [dialer.current?.path, dialer.current?.state, dialer.other?.path, dialer.other?.state];
  const first = fake.ring("+46700000001");
  await wait(20);
  await dialer.answer(dialer.current!);
  await wait(20);
  const second = fake.ring("+46700000002");
  await wait(20);
  expect(shown()).toEqual([second, CallState.Waiting, first, CallState.Active]);
  await dialer.answer(dialer.current!);
  await wait(20);
  expect(shown()).toEqual([second, CallState.Active, first, CallState.Held]);
  await dialer.swap();
  await wait(20);
  expect(shown()).toEqual([first, CallState.Active, second, CallState.Held]);
  await dialer.hangup(dialer.current!);
  await wait(20);
  expect(shown()).toEqual([second, CallState.Held, undefined, undefined]);
  await dialer.swap();
  await wait(20);
  expect(shown()).toEqual([second, CallState.Active, undefined, undefined]);
  expect(dialer.problem).toBeUndefined();
  stop();
});

test("a second call over imsd waits; answered, imsd holds the first, and Swap and Resume go to imsd", async () => {
  const fake = new FakeModem({ step: 1, ims: true });
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound: new FakeSound() });
  const stop = dialer.start();
  await wait(10);
  const shown = () => [dialer.current?.path, dialer.current?.state, dialer.other?.path, dialer.other?.state];
  const first = fake.ringOverIms("+46700000001");
  await wait(20);
  await dialer.answer(dialer.current!);
  await wait(20);
  const second = fake.ringOverIms("+46700000002");
  await wait(20);
  expect(shown()).toEqual([second, CallState.Waiting, first, CallState.Active]);
  await dialer.answer(dialer.current!);
  await wait(20);
  expect(shown()).toEqual([second, CallState.Active, first, CallState.Held]);
  const imsd = (member: string) =>
    fake.log.filter((each) => each.member === member && each.path === "/net/catcrafts/IMS1");
  expect(imsd("HoldAndAccept")).toHaveLength(1);
  expect(fake.log.some(({ member, body }) => member === "Accept" && body?.[0] === second)).toBe(false);
  await dialer.swap();
  await wait(20);
  expect(shown()).toEqual([first, CallState.Active, second, CallState.Held]);
  expect(imsd("HoldAndAccept")).toHaveLength(2);

  // The one on ends: the held one stays held until Resume.
  await dialer.hangup(dialer.current!);
  await wait(20);
  expect(shown()).toEqual([second, CallState.Held, undefined, undefined]);
  await dialer.swap();
  await wait(20);
  expect(shown()).toEqual([second, CallState.Active, undefined, undefined]);
  expect(imsd("HoldAndAccept")).toHaveLength(3);

  // The one on ends by itself: a waiting one rings as a plain call.
  const third = fake.ringOverIms("+46700000003");
  await wait(20);
  expect(shown()).toEqual([third, CallState.Waiting, second, CallState.Active]);
  fake.farHangupOverIms(second);
  await wait(20);
  expect(shown()).toEqual([third, CallState.RingingIn, undefined, undefined]);
  expect(dialer.problem).toBeUndefined();
  stop();
});

test("in an imsd call Speaker and Mute switch the card, and show what another switched", async () => {
  const fake = new FakeModem({ step: 5, ims: true });
  const sound = new FakeSound();
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound });
  const stop = dialer.start();
  await wait(10);
  await dialer.dial("90510");
  await wait(30);
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  // As the shell does, which routes the call.
  await sound.setProfile(sound.card.id, EARPIECE_PROFILE);
  expect(dialer.speaker).toBe(false);
  await dialer.toggleSpeaker();
  expect([sound.card.profile, dialer.speaker]).toEqual([SPEAKER_PROFILE, true]);
  await dialer.toggleSpeaker();
  expect([sound.card.profile, dialer.speaker]).toEqual([EARPIECE_PROFILE, false]);
  await dialer.toggleMute();
  expect([sound.muted, dialer.muted]).toEqual([true, true]);
  await dialer.hangup(dialer.current!);
  await wait(20);
  expect([dialer.speaker, dialer.muted, dialer.problem]).toEqual([false, false, undefined]);
  // The shell puts the card back.
  expect(sound.card.profile).toBe(EARPIECE_PROFILE);
  stop();
});

test("an imsd that can, mutes and records its own call, and the buttons show what it says", async () => {
  const fake = new FakeModem({ step: 1, ims: true, imsSwitches: true });
  const sound = new FakeSound();
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound });
  const stop = dialer.start();
  await wait(10);
  await dialer.dial("90510");
  await wait(20);
  const shown = () => [dialer.muted, dialer.current?.recording];
  expect(shown()).toEqual([false, false]);
  await dialer.toggleMute();
  await dialer.toggleRecording(dialer.current!);
  await wait(10);
  expect(shown()).toEqual([true, true]);
  // The microphone itself stays open: another app may use it.
  expect(sound.muted).toBe(false);
  await dialer.toggleMute();
  await dialer.toggleRecording(dialer.current!);
  await wait(10);
  expect(shown()).toEqual([false, false]);
  await dialer.toggleRecording({ ...dialer.current!, path: "ims-call-gone" });
  expect(dialer.problem).toStartWith("The recording did not start:");
  stop();
});

test("in a call on the modem Speaker and Mute are callaudiod's", async () => {
  const fake = new FakeModem({ step: 5 });
  const sound = new FakeSound();
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound });
  const stop = dialer.start();
  await wait(10);
  expect(fake.log.some(({ destination }) => destination === "org.mobian_project.CallAudio")).toBe(false);
  await dialer.dial("90510");
  await wait(30);
  await dialer.toggleSpeaker();
  await dialer.toggleMute();
  await wait(5);
  expect([dialer.speaker, dialer.muted]).toEqual([true, true]);
  expect(fake.callAudio).toMatchObject({ SpeakerState: 1, MicState: 0 });
  stop();
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  expect(fake.log.some(({ member }) => member === "SelectMode")).toBe(false);
});
