import { Err } from "@cprussin/option-result";
import {
  type DbusSignal,
  type Listened,
  type Listening,
  type SystemError,
  SystemErrorKind,
} from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import {
  accept,
  dial,
  hangup,
  type ModemBus,
  readCalls,
  readModem,
  sendText,
  setModes,
  watchCalls,
  watchModem,
} from "./client";
import { contactFor, parseVcards } from "./contacts";
import { G3, G4, G5 } from "./modes";
import { FakeModem } from "./fake";
import { accessOf, CALL, ROOT, VOICE } from "./mm";
import {
  CallOutcome,
  conversations,
  duration,
  isoTime,
  MessageState,
  parseMessages,
  readAll,
  recordOf,
  settled,
  withReceived,
} from "./logs";
import { CallDirection, CallState, CallStateReason, isReceived, ModemState, SmsPduType, SmsState, smsOf } from "./mm";
import { dialable, numberKey, sameNumber } from "./numbers";

test("a number is dialled as digits, with 00 as +", () => {
  expect(dialable("+46 70-123 45 67")).toBe("+46701234567");
  expect(dialable("0046 70 123")).toBe("+4670123");
  expect(dialable("(070) 123 45")).toBe("07012345");
  expect(dialable("*100#")).toBe("*100#");
});

test("national and international spellings are one number", () => {
  expect(sameNumber("+46701234567", "070-123 45 67")).toBe(true);
  expect(sameNumber("+46701234567", "+46701234568")).toBe(false);
  expect(sameNumber("112", "+46112")).toBe(false);
  expect(sameNumber("Hallon", "hallon")).toBe(true);
  expect(numberKey("+46701234567")).toBe(numberKey("0701234567"));
  expect(numberKey("Hallon")).toBe("hallon");
});

test("an SMS object reads as a text, as ModemManager wrote one on the phone", () => {
  // GetAll on a created SMS, 2026-12-08, from the FP4 (number changed).
  const sms = smsOf("/org/freedesktop/ModemManager1/SMS/0", {
    State: { signature: "u", value: 0 },
    PduType: { signature: "u", value: 2 },
    Number: { signature: "s", value: "+46000000000" },
    Text: { signature: "s", value: "protocoltest" },
    Timestamp: { signature: "s", value: "" },
  });
  expect(sms).toEqual({
    path: "/org/freedesktop/ModemManager1/SMS/0",
    state: SmsState.Unknown,
    pduType: SmsPduType.Submit,
    number: "+46000000000",
    text: "protocoltest",
    timestamp: "",
  });
  expect(isReceived(sms)).toBe(false);
});

test("vCards give names and numbers, folded lines and groups too", () => {
  const vcf = [
    "BEGIN:VCARD",
    "VERSION:4.0",
    "FN:Ada Lo",
    " velace",
    "item1.TEL;TYPE=cell:+46 70 123 45 67",
    "TEL;VALUE=uri:tel:+4687654321",
    "END:VCARD",
    "BEGIN:VCARD",
    "N:Doe;Jane;;;",
    "TEL:0701111111",
    "END:VCARD",
  ].join("\r\n");
  const contacts = parseVcards(vcf);
  expect(contacts).toEqual([
    { name: "Ada Lovelace", numbers: ["+46 70 123 45 67", "+4687654321"] },
    { name: "Jane Doe", numbers: ["0701111111"] },
  ]);
  expect(contactFor(contacts, "+46701234567")?.name).toBe("Ada Lovelace");
  expect(contactFor(contacts, "+46701111111")?.name).toBe("Jane Doe");
  expect(contactFor(contacts, "+46709999999")).toBeUndefined();
});

test("texts that came in join the log once, and group by number", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  const sms = {
    path: "/sms/1",
    state: SmsState.Received,
    pduType: SmsPduType.Deliver,
    number: "+46701234567",
    text: "hi",
    timestamp: "2026-12-08T11:00:00+00:00",
  };
  const sent = {
    id: "out:1",
    number: "0701234567",
    text: "yo",
    at: "2026-12-08T11:30:00Z",
    state: MessageState.Sent,
    read: true,
  };
  const once = withReceived([sent], [sms], now);
  expect(withReceived(once, [sms], now)).toEqual(once);
  const [conversation, ...rest] = conversations(once);
  expect(rest).toEqual([]);
  expect(conversation?.messages.map(({ text }) => text)).toEqual(["hi", "yo"]);
  expect(conversation?.unread).toBe(1);
  expect(conversations(readAll(once, conversation?.key ?? ""))[0]?.unread).toBe(0);
});

test("a text left sending by a run that ended counts as failed", () => {
  const log = [{ id: "a", number: "1", text: "x", at: "", state: MessageState.Sending, read: true }];
  expect(settled(log)[0]?.state).toBe(MessageState.Failed);
});

test("a log file that is no list is refused, so nothing writes over it", () => {
  expect(parseMessages("{")).toBeUndefined();
  expect(parseMessages("{}")).toBeUndefined();
  expect(parseMessages('[{"id":1}]')).toEqual([]);
});

test("calls are logged by how they ended", () => {
  const started = new Date("2026-12-08T12:00:00Z");
  const answered = new Date("2026-12-08T12:00:05Z");
  const ended = new Date("2026-12-08T12:01:10Z");
  const incoming = {
    path: "/c/1",
    state: CallState.Terminated,
    reason: CallStateReason.Terminated,
    direction: CallDirection.Incoming,
    number: "+46701234567",
  };
  expect(recordOf(incoming, started, answered, ended, false)).toMatchObject({
    outcome: CallOutcome.Answered,
    seconds: 65,
    incoming: true,
  });
  expect(recordOf(incoming, started, undefined, ended, false).outcome).toBe(CallOutcome.Missed);
  expect(recordOf(incoming, started, undefined, ended, true).outcome).toBe(CallOutcome.Declined);
  const outgoing = { ...incoming, direction: CallDirection.Outgoing };
  expect(recordOf(outgoing, started, undefined, ended, false).outcome).toBe(CallOutcome.Unanswered);
  expect(duration(65)).toBe("1:05");
  expect(duration(3723)).toBe("1:02:03");
});

test("the client reads the modem, sends a text and forgets it", async () => {
  const fake = new FakeModem({ step: 1 });
  fake.receive("+46701234567", "hello");
  const read = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [] });
  expect(read.modem?.state).toBe(ModemState.Registered);
  expect(read.texts.map(({ text }) => text)).toEqual(["hello"]);

  const modem = read.modem?.path ?? "";
  expect((await sendText(fake, modem, "+46700000000", "test")).isOk()).toBe(true);
  const after = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [] });
  expect(after.texts.map(({ text }) => text)).toEqual(["hello"]);
  expect(fake.log.map(({ member }) => member)).toContain("Send");
});

test("the client reads the modes and sets those the modem supports", async () => {
  const fake = new FakeModem({ step: 1 });
  const read = async () => (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [] }).modem;
  const modem = await read();
  expect(modem?.modes).toEqual({ allowed: G3 | G4 | G5, preferred: G5 });
  expect(modem?.supportedModes).toContainEqual({ allowed: G4 | G5, preferred: G4 });

  expect((await setModes(fake, modem?.path ?? "", { allowed: G4 | G5, preferred: G4 })).isOk()).toBe(true);
  expect((await read())?.modes).toEqual({ allowed: G4 | G5, preferred: G4 });
  expect((await setModes(fake, modem?.path ?? "", { allowed: G3, preferred: G5 })).isErr()).toBe(true);
});

test("with no network a text fails and no call starts", async () => {
  const fake = new FakeModem({ step: 1, registered: false });
  const modem = "/org/freedesktop/ModemManager1/Modem/0";
  expect((await sendText(fake, modem, "+46700000000", "test")).isErr()).toBe(true);
  expect((await dial(fake, modem, "+46700000000")).isErr()).toBe(true);
  const after = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [] });
  expect(after.texts).toEqual([]);
  expect(after.calls).toEqual([]);
});

test("a dialled call rings, goes active and hangs up, and the watch sees each", async () => {
  const fake = new FakeModem({ step: 5 });
  const seen: CallState[] = [];
  const stop = watchModem(fake, (snapshot) =>
    snapshot.match({
      Ok: ({ calls }) => {
        const state = calls[0]?.state;
        if (state !== undefined && seen.at(-1) !== state) {
          seen.push(state);
        }
      },
      Err: () => undefined,
    }),
  );
  const path = (await dial(fake, "/org/freedesktop/ModemManager1/Modem/0", "+46700000000")).unwrapOr("");
  await new Promise((resolve) => setTimeout(resolve, 40));
  await hangup(fake, path);
  await new Promise((resolve) => setTimeout(resolve, 10));
  stop();
  expect(seen).toEqual([CallState.Dialing, CallState.RingingOut, CallState.Active, CallState.Terminated]);
});

test("a watch refused at first, as while the desk is locked, listens again", async () => {
  const fake = new FakeModem({ step: 1 });
  let refusals = 1;
  const bus = {
    call: fake.call.bind(fake),
    match: async () =>
      refusals-- > 0
        ? Err<Listening<Listened<DbusSignal>>, SystemError>({
            kind: SystemErrorKind.Locked,
            message: "the desktop is locked",
          })
        : fake.match(),
  };
  const seen: string[] = [];
  const stop = watchModem(bus, (snapshot) => seen.push(snapshot.match({ Ok: () => "ok", Err: () => "err" })), 5);
  await new Promise((resolve) => setTimeout(resolve, 40));
  stop();
  expect(seen[0]).toBe("err");
  expect(seen).toContain("ok");
});

/**
 * `fake` as a locked desk shows it: only the ModemManager calls domicile's
 * lock screen readouts list (platform/core/host/src/lock_screen_readouts.rs).
 */
const lockedDesk = (fake: FakeModem): ModemBus => ({
  call: async (request) => {
    const { path, interface: iface, member } = request;
    const call = /^\/org\/freedesktop\/ModemManager1\/Call\/\d+$/.test(path);
    const allowed =
      (path === ROOT && member === "GetManagedObjects") ||
      (iface === VOICE && member === "ListCalls") ||
      (call && member === "GetAll" && request.body?.[0] === CALL) ||
      (call && iface === CALL && (member === "Accept" || member === "Hangup"));
    return allowed ? fake.call(request) : Err({ kind: SystemErrorKind.Locked, message: "the desktop is locked" });
  },
  match: fake.match.bind(fake),
});

test("a locked desk reads the calls, not the texts, and answers a call", async () => {
  const fake = new FakeModem({ step: 1 });
  fake.receive("+46701234567", "hello");
  const ringing = fake.ring("+46701234567");
  const locked = lockedDesk(fake);
  expect((await readModem(locked)).isErr()).toBe(true);
  const calls = (await readCalls(locked)).unwrapOr([]);
  expect(calls.map(({ path, state }) => [path, state])).toEqual([[ringing, CallState.RingingIn]]);
  expect((await accept(locked, ringing)).isOk()).toBe(true);
  expect((await readCalls(locked)).unwrapOr([])[0]?.state).toBe(CallState.Active);
});

test("the calls watch sees a call ring in while the desk is locked", async () => {
  const fake = new FakeModem({ step: 1 });
  const seen: CallState[][] = [];
  const stop = watchCalls(lockedDesk(fake), (calls) => seen.push(calls.unwrapOr([]).map(({ state }) => state)), 5);
  await new Promise((resolve) => setTimeout(resolve, 10));
  fake.ring("+46701234567");
  await new Promise((resolve) => setTimeout(resolve, 20));
  stop();
  expect(seen[0]).toEqual([]);
  expect(seen.at(-1)).toEqual([CallState.RingingIn]);
});

test("ModemManager's hour-only zone reads as a time", () => {
  expect(Date.parse("2026-12-08T03:13:40+01")).toBeNaN();
  expect(new Date(isoTime("2026-12-08T03:13:40+01")).toISOString()).toBe("2026-12-08T02:13:40.000Z");
  expect(isoTime("2026-12-08T01:31:37.799Z")).toBe("2026-12-08T01:31:37.799Z");
  expect(isoTime("2026-12-08T03:13:40+05:30")).toBe("2026-12-08T03:13:40+05:30");
});

test("accessOf names the newest technology among the flags", () => {
  expect(accessOf(0)).toBe("");
  expect(accessOf(1 << 14)).toBe("4G");
  expect(accessOf((1 << 14) | (1 << 15))).toBe("5G");
  expect(accessOf(1 << 9)).toBe("H+");
  expect(accessOf(1 << 5)).toBe("3G");
  expect(accessOf(1 << 4)).toBe("E");
  expect(accessOf(1 << 0)).toBe("");
});
