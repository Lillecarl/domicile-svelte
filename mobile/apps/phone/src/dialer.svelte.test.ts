import { Err } from "@cprussin/option-result";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { accept, appendCalls, CallLine, CallOutcome, CallState, FakeModem, memoryFiles } from "@domicile-svelte/modem";
import { expect, test } from "bun:test";

import { Dialer } from "./dialer.svelte";
import { EARPIECE_PROFILE, FakeSound, SPEAKER_PROFILE } from "./fake-sound";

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

test("a call answered on the locked phone gets the sound card's call mode at the unlock", async () => {
  const { fake, desktop } = lockable();
  const dialer = new Dialer(desktop);
  const stop = dialer.start();
  await wait(10);
  fake.locked = true;
  const path = fake.ring("+46700000001");
  await wait(20);
  await accept(fake, { path, line: CallLine.Modem });
  await wait(20);
  expect(dialer.problem).toBeUndefined();
  fake.locked = false;
  fake.ring("+46700000002");
  await wait(20);
  expect(fake.log.filter(({ member }) => member === "SelectMode").map(({ body }) => body)).toEqual([[1]]);
  stop();
});

test("an imsd call plays on the earpiece, Speaker and Mute move the card, and the end puts both back", async () => {
  const fake = new FakeModem({ step: 5, ims: true });
  const sound = new FakeSound();
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound });
  const stop = dialer.start();
  await wait(10);
  await dialer.dial("90510");
  await wait(30);
  expect(sound.card.profile).toBe(EARPIECE_PROFILE);
  await dialer.toggleSpeaker();
  expect([sound.card.profile, dialer.speaker]).toEqual([SPEAKER_PROFILE, true]);
  await dialer.toggleSpeaker();
  expect([sound.card.profile, dialer.speaker]).toEqual([EARPIECE_PROFILE, false]);
  await dialer.toggleMute();
  expect([sound.muted, dialer.muted]).toEqual([true, true]);
  await dialer.hangup(dialer.current!);
  await wait(20);
  stop();
  expect([sound.card.profile, sound.muted, dialer.speaker, dialer.muted]).toEqual([
    SPEAKER_PROFILE,
    false,
    false,
    false,
  ]);
  expect(dialer.problem).toBeUndefined();
});

test("a call on the modem leaves the card's profile to callaudiod", async () => {
  const fake = new FakeModem({ step: 5 });
  const sound = new FakeSound();
  const dialer = new Dialer({ bus: fake, files: memoryFiles(), sound });
  const stop = dialer.start();
  await wait(10);
  await dialer.dial("90510");
  await wait(30);
  await dialer.toggleSpeaker();
  stop();
  expect(sound.card.profile).toBe(SPEAKER_PROFILE);
  expect(fake.log.some(({ member }) => member === "EnableSpeaker")).toBe(true);
});
