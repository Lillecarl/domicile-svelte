import { Ok } from "@cprussin/option-result";
import { type DbusCall, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import { answerSim, type ModemBus } from "./client";
import { MODEM, MODEM_3GPP, modemOf } from "./mm";
import {
  type SimAsk,
  simAskOf,
  SimChange,
  simChangeAsk,
  SimCode,
  simEntered,
  simLockOf,
  simProblemOf,
  SimStep,
  simStepOf,
  simTriesOf,
} from "./sim";

const pin: SimAsk = { sim: "/sim/0", code: SimCode.Pin, left: 3 };
const puk: SimAsk = { sim: "/sim/0", code: SimCode.Puk, left: 10 };

test("a SIM asks for its PIN or its PUK, with the tries of that one", () => {
  const retries = { "2": 3, "3": 1, "4": 10 };
  expect(simAskOf(2, retries, "/sim/0")).toEqual(pin);
  expect(simAskOf(4, retries, "/sim/0")).toEqual(puk);
  expect(simAskOf(2, {}, "/sim/0")).toEqual({ ...pin, left: undefined });
});

test("no lock, a lock on PIN2, an operator's lock and no SIM ask for nothing", () => {
  expect(simAskOf(1, {}, "/sim/0")).toBeUndefined();
  expect(simAskOf(3, {}, "/sim/0")).toBeUndefined();
  expect(simAskOf(8, {}, "/sim/0")).toBeUndefined();
  expect(simAskOf(2, {}, "/")).toBeUndefined();
  expect(simAskOf(undefined, undefined, undefined)).toBeUndefined();
});

test("a PIN goes to the SIM as it is, and one of no possible length costs no try", () => {
  expect(simStepOf(pin, {})).toBe(SimStep.Pin);
  expect(simEntered(pin, {}, "0042")).toEqual({ entry: {}, answer: { code: "0042" } });
  expect(simEntered(pin, {}, "004")).toEqual({ entry: { problem: "A PIN has 4 to 8 digits" } });
  expect(simEntered(pin, {}, "")).toEqual({ entry: { problem: "A PIN has 4 to 8 digits" } });
});

test("a PUK goes with a new PIN, typed twice", () => {
  const first = simEntered(puk, {}, "12345678");
  expect(simStepOf(puk, first.entry)).toBe(SimStep.NewPin);
  const second = simEntered(puk, first.entry, "4321");
  expect(simStepOf(puk, second.entry)).toBe(SimStep.RepeatPin);
  expect(second.answer).toBeUndefined();
  expect(simEntered(puk, second.entry, "4321")).toEqual({ entry: {}, answer: { code: "12345678", fresh: "4321" } });
});

test("another PIN the second time starts over at the new PIN, and keeps the PUK", () => {
  const { entry, answer } = simEntered(puk, { code: "12345678", fresh: "4321" }, "4322");
  expect(answer).toBeUndefined();
  expect(entry).toEqual({ code: "12345678", problem: "The PINs are not the same" });
  expect(simStepOf(puk, entry)).toBe(SimStep.NewPin);
  expect(simEntered(puk, {}, "1234").entry).toEqual({ problem: "A PUK has 8 digits" });
  expect(simEntered(puk, { code: "12345678" }, "12").entry).toEqual({
    code: "12345678",
    problem: "A PIN has 4 to 8 digits",
  });
});

const lock = { sim: "/sim/0", on: true, left: 3 };

test("an open SIM has its PIN on or off, and one that waits for a code has neither", () => {
  const retries = { "2": 3, "4": 10 };
  expect(simLockOf(1, retries, "/sim/0", 1)).toEqual(lock);
  // PIN2 has a lock of its own, and a phone needs none of it.
  expect(simLockOf(3, retries, "/sim/0", 3)).toEqual(lock);
  expect(simLockOf(1, {}, "/sim/0", 2)).toEqual({ sim: "/sim/0", on: false, left: undefined });
  expect(simLockOf(2, retries, "/sim/0", 1)).toBeUndefined();
  expect(simLockOf(4, retries, "/sim/0", 1)).toBeUndefined();
  expect(simLockOf(0, retries, "/sim/0", 1)).toBeUndefined();
  expect(simLockOf(1, retries, "/", 1)).toBeUndefined();
  expect(simLockOf(1, retries, "/sim/0", undefined)).toBeUndefined();
});

test("turning the PIN on or off takes it once", () => {
  const off = simChangeAsk(lock, SimChange.TurnOff);
  expect(simStepOf(off, {})).toBe(SimStep.Pin);
  expect(simEntered(off, {}, "0042")).toEqual({ entry: {}, answer: { code: "0042" } });
  expect(simEntered(off, {}, "1")).toEqual({ entry: { problem: "A PIN has 4 to 8 digits" } });
});

test("another PIN takes the one in use, then the new one twice", () => {
  const change = simChangeAsk(lock, SimChange.Another);
  const first = simEntered(change, {}, "0042");
  expect(first.answer).toBeUndefined();
  expect(simStepOf(change, first.entry)).toBe(SimStep.NewPin);
  const second = simEntered(change, first.entry, "2580");
  expect(simStepOf(change, second.entry)).toBe(SimStep.RepeatPin);
  expect(simEntered(change, second.entry, "2580")).toEqual({ entry: {}, answer: { code: "0042", fresh: "2580" } });
});

test("a refused change is a wrong PIN, or says what did not happen", () => {
  const change = simChangeAsk(lock, SimChange.Another);
  const wrong = "org.freedesktop.ModemManager1.Error.MobileEquipment.IncorrectPassword: Couldn't change PIN";
  expect(simProblemOf(change, { kind: SystemErrorKind.Dbus, message: wrong })).toBe("Wrong PIN");
  expect(simProblemOf(change, { kind: SystemErrorKind.Locked, message: "locked" })).toBe(
    "Couldn't change the SIM's PIN",
  );
  expect(simProblemOf(simChangeAsk(lock, SimChange.TurnOff), { kind: SystemErrorKind.Locked, message: "" })).toBe(
    "Couldn't turn the SIM's PIN off",
  );
});

test("a refusal is a wrong code, or something else", () => {
  const error = (name: string) => ({
    kind: SystemErrorKind.Dbus as const,
    message: `org.freedesktop.ModemManager1.Error.${name}: Couldn't verify PIN`,
  });
  expect(simProblemOf(pin, error("MobileEquipment.IncorrectPassword"))).toBe("Wrong PIN");
  // The third wrong one.
  expect(simProblemOf(pin, error("MobileEquipment.SimPuk"))).toBe("Wrong PIN");
  expect(simProblemOf(puk, error("MobileEquipment.IncorrectPassword"))).toBe("Wrong PUK");
  expect(simProblemOf(pin, error("Core.WrongState"))).toBe("Couldn't unlock the SIM");
  expect(simProblemOf(pin, { kind: SystemErrorKind.Locked, message: "locked" })).toBe("Couldn't unlock the SIM");
});

test("the last try says what it costs", () => {
  expect(simTriesOf(pin)).toBe("3 tries left");
  expect(simTriesOf({ ...pin, left: 1 })).toBe("Last try. After that the SIM asks for its PUK.");
  expect(simTriesOf({ ...puk, left: 1 })).toBe("Last try. After that the SIM never works again.");
  expect(simTriesOf({ ...pin, left: undefined })).toBe("");
});

test("the modem carries what its SIM asks for", () => {
  const modem = {
    State: { signature: "i", value: 2 },
    Sim: { signature: "o", value: "/sim/0" },
    UnlockRequired: { signature: "u", value: 2 },
    UnlockRetries: { signature: "a{uu}", value: { "2": 3, "4": 10 } },
  };
  expect(modemOf({ "/m/0": { [MODEM]: modem } })?.simAsk).toEqual(pin);
  // A right PIN: the state stays Locked until the modem has started again.
  const opened = { ...modem, UnlockRequired: { signature: "u", value: 1 } };
  const gpp = { EnabledFacilityLocks: { signature: "u", value: 1 } };
  const read = modemOf({ "/m/0": { [MODEM]: opened, [MODEM_3GPP]: gpp } });
  expect(read?.simAsk).toBeUndefined();
  expect(read?.simLock).toEqual(lock);
});

test("a PIN and a PUK go to the SIM, not to the modem", async () => {
  const asked: string[] = [];
  const bus: Pick<ModemBus, "call"> = {
    call: async ({ path, interface: iface, member, signature, body }: DbusCall) => {
      asked.push(`${path} ${iface}.${member} ${signature} ${JSON.stringify(body)}`);
      return Ok({ signature: "", body: [] });
    },
  };
  await answerSim(bus, pin, { code: "0042" });
  await answerSim(bus, puk, { code: "12345678", fresh: "4321" });
  await answerSim(bus, simChangeAsk(lock, SimChange.TurnOn), { code: "0042" });
  await answerSim(bus, simChangeAsk(lock, SimChange.TurnOff), { code: "0042" });
  await answerSim(bus, simChangeAsk(lock, SimChange.Another), { code: "0042", fresh: "2580" });
  expect(asked).toEqual([
    '/sim/0 org.freedesktop.ModemManager1.Sim.SendPin s ["0042"]',
    '/sim/0 org.freedesktop.ModemManager1.Sim.SendPuk ss ["12345678","4321"]',
    '/sim/0 org.freedesktop.ModemManager1.Sim.EnablePin sb ["0042",true]',
    '/sim/0 org.freedesktop.ModemManager1.Sim.EnablePin sb ["0042",false]',
    '/sim/0 org.freedesktop.ModemManager1.Sim.ChangePin ss ["0042","2580"]',
  ]);
});
