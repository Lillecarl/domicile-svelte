import { CallLine, CallOutcome, CallState, FakeModem, memoryFiles } from "@domicile-svelte/modem";
import { expect, test } from "bun:test";

import { Dialer } from "./dialer.svelte";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("a call over imsd is logged though imsd forgets it as it ends, and leaves callaudiod alone", async () => {
  const fake = new FakeModem({ step: 5, ims: true });
  const dialer = new Dialer({ bus: fake, files: memoryFiles() });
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
  const dialer = new Dialer({ bus: fake, files: memoryFiles() });
  const stop = dialer.start();
  await wait(10);
  await dialer.dial("112");
  stop();
  expect(fake.log.some(({ member }) => member === "CreateCall")).toBe(true);
  expect(fake.log.some(({ member }) => member === "Dial")).toBe(false);
});
