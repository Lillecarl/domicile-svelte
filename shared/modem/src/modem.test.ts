import { Err, Ok } from "@cprussin/option-result";
import {
  Bus,
  type DbusSignal,
  Listened,
  type Listening,
  type SystemError,
  SystemErrorKind,
} from "@domicile-desktop/sdk/system";
import { sleep } from "@domicile-svelte/svelte";
import { expect, test } from "bun:test";

import {
  accept,
  deleteCall,
  dial,
  hangup,
  hearIms,
  hearTexts,
  lineFor,
  type ModemBus,
  readCalls,
  readModem,
  readText,
  sendText,
  setModes,
  watchCalls,
  watchLine,
  watchModem,
} from "./client";
import { contactFor, parseVcards } from "./contacts";
import { G3, G4, G5 } from "./modes";
import { FakeModem } from "./fake";
import { IMS, IMS_PATH, IMS_SERVICE, imsCallsOf, imsRegisteredOf } from "./ims";
import { accessOf, CALL, type Call, CallLine, ROOT, VOICE } from "./mm";
import {
  CallOutcome,
  conversations,
  duration,
  isoTime,
  MessageState,
  missingFrom,
  parseMessages,
  readAll,
  recordOf,
  settled,
  unreadIn,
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

test("two texts of one length from one number in one second are two", () => {
  const sms = {
    path: "/sms/1",
    state: SmsState.Received,
    pduType: SmsPduType.Deliver,
    number: "+46701234567",
    text: "lunch today",
    timestamp: "2026-12-08T11:00:00+01",
  };
  const now = new Date("2026-12-08T12:00:00Z");
  const log = withReceived(withReceived([], [sms], now), [{ ...sms, path: "/sms/2", text: "or tomorrow" }], now);
  expect(log.map(({ text }) => text)).toEqual(["lunch today", "or tomorrow"]);
  expect(new Set(log.map(({ id }) => id)).size).toBe(2);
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
  expect(withReceived([], [sms, sms], now)).toHaveLength(1);
  // Of an entry whose id has another form, as a kept log can hold.
  const kept = withReceived([], [sms], now).map((each) => ({ ...each, id: "in:other" }));
  expect(withReceived(kept, [sms], now)).toEqual(kept);
  const [conversation, ...rest] = conversations(once);
  expect(rest).toEqual([]);
  expect(conversation?.messages.map(({ text }) => text)).toEqual(["hi", "yo"]);
  expect(conversation?.unread).toBe(1);
  expect(conversations(readAll(once, conversation?.key ?? ""))[0]?.unread).toBe(0);
});

test("what another log has is not missing from it, under another id too", () => {
  const entry = (id: string, text: string) => ({
    id,
    number: "+46701234567",
    text,
    at: "2026-12-08T11:00:00Z",
    state: MessageState.Received,
    read: false,
  });
  const log = [{ ...entry("in:other", "hi"), number: "0701234567", read: true }, entry("b", "yo")];
  const kept = [
    entry("in:2026-12-08T11:00:00Z:+46701234567:hi", "hi"),
    entry("b", "yo"),
    entry("c", "new"),
    entry("c", "new"),
  ];
  expect(missingFrom(log, kept).map(({ id }) => id)).toContain("c");
  expect(missingFrom(log, kept).filter(({ id }) => id === "c")).toHaveLength(1);
  expect(missingFrom(log, kept).some(({ id }) => id === "b")).toBe(false);
  expect(unreadIn(log)).toBe(1);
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
    line: CallLine.Modem,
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
  const read = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [], ims: false });
  expect(read.modem?.state).toBe(ModemState.Registered);
  expect(read.texts.map(({ text }) => text)).toEqual(["hello"]);

  const modem = read.modem?.path ?? "";
  expect((await sendText(fake, modem, "+46700000000", "test")).isOk()).toBe(true);
  const after = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [], ims: false });
  expect(after.texts.map(({ text }) => text)).toEqual(["hello"]);
  expect(fake.log.map(({ member }) => member)).toContain("Send");
});

test("the client reads the modes and sets those the modem supports", async () => {
  const fake = new FakeModem({ step: 1 });
  const read = async () =>
    (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [], ims: false }).modem;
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
  const after = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [], ims: false });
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
  await hangup(fake, { path, line: CallLine.Modem });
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
  expect((await accept(locked, { path: ringing, line: CallLine.Modem })).isOk()).toBe(true);
  expect((await readCalls(locked)).unwrapOr([])[0]?.state).toBe(CallState.Active);
});

test("a locked desk hears that a text came, and may not read it", async () => {
  const fake = new FakeModem({ step: 1 });
  const locked = lockedDesk(fake);
  const heard: string[] = [];
  const stop = hearTexts(locked, (path) => heard.push(path));
  await sleep(5);
  const path = fake.receive("+46701234567", "hello");
  fake.ring("+46701234567");
  await sleep(5);
  stop();
  fake.receive("+46701234567", "after the stop");
  await sleep(5);
  expect(heard).toEqual([path]);
  expect((await readText(locked, path)).isErr()).toBe(true);
  expect((await readText(fake, path)).map(({ number, text }) => [number, text]).unwrapOr([])).toEqual([
    "+46701234567",
    "hello",
  ]);
});

test("imsd is heard to register, to be dropped and to die, in matches a locked desk allows", async () => {
  const fake = new FakeModem({ step: 1 });
  const matches: unknown[] = [];
  const tell: ((member: string, body: unknown[]) => void)[] = [];
  const heard: string[] = [];
  const stop = hearIms(
    {
      call: fake.call.bind(fake),
      match: async (wanted) => {
        matches.push(wanted);
        const items = new ReadableStream<Listened<DbusSignal>>({
          start: (controller) => {
            tell.push((member, body) =>
              controller.enqueue(
                Listened.Heard({ sender: ":1.1", path: "/", interface: "x", member, signature: "", body }),
              ),
            );
          },
        });
        return Ok({ items, stop: () => undefined, ended: new Promise(() => undefined) });
      },
    },
    (news) => heard.push(news),
  );
  await sleep(5);
  expect(matches).toEqual([
    { bus: Bus.System, sender: IMS_SERVICE, path: IMS_PATH, interface: IMS },
    {
      bus: Bus.System,
      sender: "org.freedesktop.DBus",
      path: "/org/freedesktop/DBus",
      interface: "org.freedesktop.DBus",
      member: "NameOwnerChanged",
    },
  ]);
  const [imsd, names] = tell;
  imsd?.("CallDeleted", ["ims-call-1"]);
  imsd?.("RegistrationChanged", [true]);
  await sleep(1);
  imsd?.("RegistrationChanged", [false]);
  await sleep(1);
  names?.("NameOwnerChanged", ["org.other", ":1.4", ""]);
  names?.("NameOwnerChanged", [IMS_SERVICE, "", ":1.5"]);
  names?.("NameOwnerChanged", [IMS_SERVICE, ":1.5", ""]);
  await sleep(1);
  stop();
  expect(heard).toEqual(["registered", "dropped", "gone"]);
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

/** `fake` as a locked desk with domicile's lock-imsd lane: GetCalls, Accept and HangUp of imsd too. */
const lockedImsDesk = (fake: FakeModem): ModemBus => {
  const modem = lockedDesk(fake);
  return {
    call: async (request) =>
      request.destination === IMS_SERVICE && ["GetCalls", "Accept", "HangUp"].includes(request.member)
        ? fake.call(request)
        : modem.call(request),
    match: fake.match.bind(fake),
  };
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("imsd's calls read as calls on the IMS line, numbered as ModemManager numbers states", () => {
  const v = (value: string) => ({ signature: "s", value });
  const body = [
    [
      {
        uni: v("ims-call-1"),
        number: v("90510"),
        state: v("alerting"),
        reason: v("outgoing"),
        direction: v("outgoing"),
      },
      {
        uni: v("ims-call-2"),
        number: v("+46701740605"),
        state: v("incoming"),
        reason: v("incoming"),
        direction: v("incoming"),
      },
      { number: v("no name") },
    ],
  ];
  expect(imsCallsOf(body)).toEqual([
    {
      path: "ims-call-1",
      line: CallLine.Ims,
      state: CallState.RingingOut,
      reason: CallStateReason.OutgoingStarted,
      direction: CallDirection.Outgoing,
      number: "90510",
    },
    {
      path: "ims-call-2",
      line: CallLine.Ims,
      state: CallState.RingingIn,
      reason: CallStateReason.IncomingNew,
      direction: CallDirection.Incoming,
      number: "+46701740605",
    },
  ]);
  expect(imsRegisteredOf([{ registered: { signature: "b", value: true } }])).toBe(true);
  expect(imsRegisteredOf([{}])).toBe(false);
});

test("calls go over imsd while it is registered, emergency calls never", () => {
  expect(lineFor("90510", true)).toBe(CallLine.Ims);
  expect(lineFor("90510", false)).toBe(CallLine.Modem);
  expect(lineFor("112", true)).toBe(CallLine.Modem);
  expect(lineFor(" 9 1 1", true)).toBe(CallLine.Modem);
});

test("with no imsd the modem reads as before, its calls and no IMS", async () => {
  const fake = new FakeModem({ step: 1 });
  const ringing = fake.ring("+46701740605");
  const read = (await readModem(fake)).unwrapOr({ modem: undefined, texts: [], calls: [], ims: true });
  expect(read.ims).toBe(false);
  expect(read.calls.map(({ path, line }) => [path, line])).toEqual([[ringing, CallLine.Modem]]);
});

test("a call over imsd rings, goes active and hangs up; the watch hears imsd by its lock match", async () => {
  const fake = new FakeModem({ step: 5, ims: true });
  const matches: unknown[] = [];
  const bus: ModemBus = {
    call: fake.call.bind(fake),
    match: async (match) => {
      matches.push(match);
      return fake.match();
    },
  };
  const seen: CallState[] = [];
  let registered = false;
  const stop = watchModem(bus, (snapshot) =>
    snapshot.match({
      Ok: ({ calls, ims }) => {
        registered = ims;
        const state = calls[0]?.state;
        if (state !== undefined && seen.at(-1) !== state) {
          seen.push(state);
        }
      },
      Err: () => undefined,
    }),
  );
  await wait(5);
  expect(registered).toBe(true);
  const uni = (await dial(bus, "/org/freedesktop/ModemManager1/Modem/0", "90510", CallLine.Ims)).unwrapOr("");
  expect(uni).toStartWith("ims-call-");
  await wait(40);
  expect((await hangup(bus, { path: uni, line: CallLine.Ims })).isOk()).toBe(true);
  await wait(10);
  stop();
  expect(seen).toEqual([CallState.Dialing, CallState.RingingOut, CallState.Active]);
  expect((await readCalls(bus)).unwrapOr([{} as never])).toEqual([]);
  expect(matches).toContainEqual(expect.objectContaining({ sender: IMS_SERVICE, path: IMS_PATH, interface: IMS }));
  expect(matches).not.toContainEqual(expect.objectContaining({ sender: IMS_SERVICE, member: expect.anything() }));
  // imsd forgets its own calls; nothing goes to ModemManager for one.
  expect(
    (await deleteCall(bus, "/org/freedesktop/ModemManager1/Modem/0", { path: uni, line: CallLine.Ims })).isOk(),
  ).toBe(true);
  expect(fake.log.some(({ member }) => member === "DeleteCall")).toBe(false);
});

test("an imsd that does not answer hides none of ModemManager's calls", async () => {
  const fake = new FakeModem({ step: 1, ims: true });
  fake.ringOverIms("+46701740605");
  const ringing = fake.ring("+46701740606");
  const bus: ModemBus = {
    call: async (request) =>
      request.destination === IMS_SERVICE
        ? Err({ kind: SystemErrorKind.Dbus, message: "org.freedesktop.DBus.Error.NoReply: no answer" })
        : fake.call(request),
    match: fake.match.bind(fake),
  };
  expect((await readCalls(bus)).unwrapOr([]).map(({ path }) => path)).toEqual([ringing]);
});

test("a call whose imsd dies ends, and nothing is asked in between", async () => {
  const fake = new FakeModem({ step: 1, ims: true });
  fake.ringOverIms("+46701740605");
  let calls: readonly Call[] = [];
  const stop = watchCalls(fake, (read) => (calls = read.unwrapOr([])), 5);
  await sleep(20);
  expect(calls).toHaveLength(1);
  const before = fake.log.length;
  await sleep(20);
  expect(fake.log).toHaveLength(before);
  fake.imsdDies();
  await sleep(20);
  stop();
  expect(calls).toEqual([]);
});

test("the signal's strength is news to the modem's watch alone", async () => {
  const fake = new FakeModem({ step: 1 });
  let modems = 0;
  let calls = 0;
  const stops = [watchModem(fake, () => (modems += 1), 5), watchCalls(fake, () => (calls += 1), 5)];
  await sleep(20);
  const before = { modems, calls };
  fake.signalChanges();
  await sleep(20);
  for (const stop of stops) stop();
  expect(modems).toBeGreaterThan(before.modems);
  expect(calls).toBe(before.calls);
});

test("the pages of Phone and Messages ask a locked desk nothing while they wait for the unlock", async () => {
  const fake = new FakeModem({ step: 1, ims: true });
  fake.locked = true;
  let asked = 0;
  const bus: ModemBus = {
    call: async (request) => ((asked += 1), await fake.call(request)),
    match: fake.match.bind(fake),
  };
  const lines: (boolean | undefined)[] = [];
  const stops = [
    watchModem(bus, () => undefined, 5),
    watchLine(bus, (line) => lines.push(line.match({ Ok: ({ ims }) => ims, Err: () => undefined })), 5),
  ];
  await sleep(20);
  const before = asked;
  fake.signalChanges();
  await sleep(30);
  expect(asked).toBe(before);
  // A call is news to Phone on a locked desk too.
  fake.ringOverIms("+46701740605");
  await sleep(20);
  for (const stop of stops) stop();
  expect(asked).toBeGreaterThan(before);
  expect(new Set(lines)).toEqual(new Set([undefined]));
});

test("a locked desk sees an IMS call ring in and answers it; without the lane it still reads the modem's", async () => {
  const fake = new FakeModem({ step: 1, ims: true });
  const uni = fake.ringOverIms("+46701740605");
  const ringing = fake.ring("+46701740606");
  const lanes = (await readCalls(lockedImsDesk(fake))).unwrapOr([]);
  expect(lanes.map(({ path, line, state }) => [path, line, state])).toEqual([
    [ringing, CallLine.Modem, CallState.RingingIn],
    [uni, CallLine.Ims, CallState.RingingIn],
  ]);
  expect((await accept(lockedImsDesk(fake), { path: uni, line: CallLine.Ims })).isOk()).toBe(true);
  const noLane = (await readCalls(lockedDesk(fake))).unwrapOr([]);
  expect(noLane.map(({ path }) => path)).toEqual([ringing]);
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
