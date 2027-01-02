/**
 * ModemManager over the system bus: the modem, its texts and calls, kept
 * current, and what can be asked of them. ModemManager's polkit policy lets
 * the active session's user text and call (Messaging and Voice are
 * auth_self_keep, and ModemManager answers the session's user without a
 * prompt as built here); no call here needs a polkit agent.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type DbusSignal, ListenedKind, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { failed as logFailure, fromListening, watchService } from "@domicile-svelte/svelte";
import { on } from "svelte/events";

import { IMS, IMS_PATH, IMS_SERVICE, imsCallsOf, imsRegisteredOf, isEmergency } from "./ims";
import type { Modes } from "./modes";
import {
  CALL,
  type Call,
  CallLine,
  CallState,
  callOf,
  MESSAGING,
  MODEM,
  type Modem,
  modemOf,
  objectsOf,
  propertiesOf,
  ROOT,
  SERVICE,
  SIM,
  SMS,
  type Sms,
  smsOf,
  VOICE,
} from "./mm";
import { type SimAnswer, type SimAsk, SimChange, SimCode } from "./sim";

/** The bus calls the client makes: the desktop's `dbus`, or a FakeModem. */
export type ModemBus = Pick<Dbus, "call" | "match">;

/** How long a refused watch or read waits before it asks again. */
const RETRY_MS = 3000;
/**
 * How long an app's page waits for the unlock, which nothing tells it, before
 * it asks again. Each question of a locked desk wakes polkit. The page asks
 * at once when it is shown or gets the keys.
 */
const LOCKED_RETRY_MS = 30_000;
const shown = (nudge: () => void): (() => void) => {
  if (typeof window === "undefined") return () => undefined;
  const stops = [
    on(window, "focus", nudge),
    on(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") nudge();
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
};

/** What ModemManager holds now. */
export type ModemSnapshot = {
  /** Undefined while there is no modem, such as while ModemManager starts. */
  modem: Modem | undefined;
  texts: readonly Sms[];
  /** ModemManager's calls, then imsd's. */
  calls: readonly Call[];
  /** Whether imsd is registered with the network's IMS, so calls go through it. */
  ims: boolean;
};

const failed = (message: string): SystemError => ({ kind: SystemErrorKind.Other, message });

const call = (
  bus: Pick<ModemBus, "call">,
  path: string,
  iface: string,
  member: string,
  signature = "",
  body: readonly unknown[] = [],
) => bus.call({ bus: Bus.System, destination: SERVICE, path, interface: iface, member, signature, body });

const ims = (bus: ModemBus, member: string, signature = "", body: readonly unknown[] = []) =>
  bus.call({ bus: Bus.System, destination: IMS_SERVICE, path: IMS_PATH, interface: IMS, member, signature, body });

/** imsd's signals, matched as a locked desk allows: by sender, path and interface. */
const IMS_SIGNALS = { sender: IMS_SERVICE, path: IMS_PATH, interface: IMS } as const;

/** Names that come to the bus and leave it, matched as a locked desk allows: any less is refused there. */
const NAMES = {
  sender: "org.freedesktop.DBus",
  path: "/org/freedesktop/DBus",
  interface: "org.freedesktop.DBus",
  member: "NameOwnerChanged",
} as const;

/**
 * Whether `signal` can change the calls. ModemManager tells of the signal's
 * strength every two seconds, and imsd leaves the bus as it dies and says
 * nothing else of that.
 */
const tellsOfCalls = ({ interface: iface, member, body: [subject] }: DbusSignal): boolean => {
  switch (member) {
    case "PropertiesChanged":
      return subject === CALL || subject === VOICE;
    case NAMES.member:
      return iface !== NAMES.interface || subject === IMS_SERVICE;
    default:
      return true;
  }
};
/** Whether `signal` can change what the modem, its texts and its calls are. */
const tellsOfModem = (signal: DbusSignal): boolean => signal.member !== NAMES.member || tellsOfCalls(signal);

/** A refusal that says there are no imsd calls to show: no imsd here, or a locked desk that may not ask it. */
const expectedRefusal = (error: SystemError): boolean =>
  error.kind === SystemErrorKind.Locked ||
  (error.kind === SystemErrorKind.Dbus &&
    (error.message.startsWith("org.freedesktop.DBus.Error.ServiceUnknown") ||
      error.message.startsWith("org.freedesktop.DBus.Error.NameHasNoOwner")));

const reportIms = logFailure("[calls] imsd");

/** imsd's calls; none when it does not answer, so ModemManager's calls still show. */
const readImsCalls = async (bus: ModemBus): Promise<Call[]> =>
  (await ims(bus, "GetCalls")).match({
    Ok: ({ body }) => imsCallsOf(body),
    Err: (error) => {
      if (!expectedRefusal(error)) {
        reportIms(error);
      }
      return [];
    },
  });

/** Whether imsd is registered; undefined where a locked desk may not ask. */
const askImsRegistered = async (bus: ModemBus): Promise<boolean | undefined> =>
  (await ims(bus, "GetStatus")).match({
    Ok: ({ body }) => imsRegisteredOf(body),
    Err: ({ kind }) => (kind === SystemErrorKind.Locked ? undefined : false),
  });
const readImsRegistered = async (bus: ModemBus): Promise<boolean> => (await askImsRegistered(bus)) ?? false;

const paths = (body: readonly unknown[]): string[] => {
  const [list] = body;
  return Array.isArray(list) ? list.filter((each): each is string => typeof each === "string") : [];
};

const properties = async (bus: ModemBus, path: string, iface: string) =>
  (await call(bus, path, "org.freedesktop.DBus.Properties", "GetAll", "s", [iface])).andThen(({ body }) => {
    const read = propertiesOf(body);
    return read === undefined ? Err(failed(`${path} answered GetAll with something else`)) : Ok(read);
  });

/** Each object at `listed`, read with `of`; one that went away while read is left out. */
const each = async <T extends NonNullable<unknown>>(
  bus: ModemBus,
  listed: Result<{ body: unknown[] }, SystemError>,
  iface: string,
  of: (path: string, properties: Readonly<Record<string, unknown>>) => T,
): Promise<Result<T[], SystemError>> =>
  listed.match({
    Err: async (error) => Err(error),
    Ok: async ({ body }) => {
      const read = await Promise.all(
        paths(body).map(async (path) => (await properties(bus, path, iface)).map((props) => of(path, props))),
      );
      return Ok(read.flatMap((one) => one.match({ Ok: (value) => [value], Err: () => [] })));
    },
  });

/**
 * Calls `onText` with the path of each text as the network brings it, and
 * again as it changes: a long one comes in parts. A locked desk hears these
 * signals too, and they say nothing of the text.
 */
export const hearTexts = (bus: ModemBus, onText: (path: string) => void): (() => void) => {
  const came = new Set<string>();
  return fromListening(
    () => bus.match({ bus: Bus.System, sender: SERVICE }),
    "texts",
  )((heard) => {
    if (heard.kind !== ListenedKind.Heard) return;
    const { path, interface: iface, member, body } = heard.item;
    const [text, received] = body;
    if (iface === MESSAGING && member === "Added" && received === true && typeof text === "string") {
      came.add(text);
      onText(text);
    } else if (member === "PropertiesChanged" && came.has(path)) {
      onText(path);
    }
  });
};

/** What says that imsd's registration changed. */
export type ImsNews = "registered" | "dropped" | "gone";

/**
 * Calls `onNews` as imsd registers, loses its registration or leaves the bus,
 * which it does as it dies and says nothing else of. A locked desk hears
 * these too.
 */
export const hearIms = (bus: ModemBus, onNews: (news: ImsNews) => void): (() => void) => {
  const stops = [
    fromListening(
      () => bus.match({ bus: Bus.System, ...IMS_SIGNALS }),
      "imsd",
    )((heard) => {
      if (heard.kind === ListenedKind.Heard && heard.item.member === "RegistrationChanged") {
        onNews(heard.item.body[0] === true ? "registered" : "dropped");
      }
    }),
    fromListening(
      () => bus.match({ bus: Bus.System, ...NAMES }),
      "imsd's name",
    )((heard) => {
      if (heard.kind !== ListenedKind.Heard) return;
      const [name, , owner] = heard.item.body;
      if (name === IMS_SERVICE && owner === "") onNews("gone");
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
};

/** The text at `path`; an `Err` where a locked desk may not read it. */
export const readText = async (bus: ModemBus, path: string): Promise<Result<Sms, SystemError>> =>
  (await properties(bus, path, SMS)).map((read) => smsOf(path, read));

/** ModemManager's modem now; undefined while there is none. */
const readModemOnly = async (bus: ModemBus): Promise<Result<{ modem: Modem | undefined }, SystemError>> =>
  (await call(bus, ROOT, "org.freedesktop.DBus.ObjectManager", "GetManagedObjects")).andThen(({ body }) => {
    const objects = objectsOf(body);
    return objects === undefined
      ? Err(failed("ModemManager answered GetManagedObjects with something else"))
      : Ok({ modem: modemOf(objects) });
  });

const modemCallsOf = async (bus: ModemBus, modem: Modem | undefined): Promise<Result<Call[], SystemError>> =>
  modem?.voice === true ? await each(bus, await call(bus, modem.path, VOICE, "ListCalls"), CALL, callOf) : Ok([]);

const callsOf = async (bus: ModemBus, modem: Modem | undefined): Promise<Result<Call[], SystemError>> => {
  const [fromModem, fromIms] = await Promise.all([modemCallsOf(bus, modem), readImsCalls(bus)]);
  return fromModem.map((m) => [...m, ...fromIms]);
};

/** ModemManager's modem, texts and calls now. */
export const readModem = async (bus: ModemBus): Promise<Result<ModemSnapshot, SystemError>> =>
  (await readModemOnly(bus)).match({
    Err: async (error) => Err(error),
    Ok: async ({ modem }) => {
      const [texts, calls, registered] = await Promise.all([
        modem?.messaging === true
          ? each(bus, await call(bus, modem.path, MESSAGING, "List"), SMS, smsOf)
          : Ok<Sms[], SystemError>([]),
        callsOf(bus, modem),
        readImsRegistered(bus),
      ]);
      return texts.andThen((t) => calls.map((c): ModemSnapshot => ({ modem, texts: t, calls: c, ims: registered })));
    },
  });

/**
 * ModemManager's and imsd's calls now, and nothing of the texts: what a
 * locked desk still reads (domicile's lock screen readouts), so a call shows
 * over the lock.
 */
export const readCalls = async (bus: ModemBus): Promise<Result<Call[], SystemError>> =>
  (await readModemOnly(bus)).match({
    Err: async (error) => Err(error),
    Ok: async ({ modem }) => await callsOf(bus, modem),
  });

const isRefusedByLock = (read: Result<NonNullable<unknown>, SystemError>): boolean =>
  read.match({ Ok: () => false, Err: ({ kind }) => kind === SystemErrorKind.Locked });

/**
 * Calls `onModem` with what ModemManager holds now and after each change it
 * signals, and returns a function that stops. An `Err` is a D-Bus failure,
 * such as ModemManager not running.
 */
export const watchModem = (
  bus: ModemBus,
  onModem: (snapshot: Result<ModemSnapshot, SystemError>) => void,
  retryMs = RETRY_MS,
): (() => void) =>
  watchService({
    dbus: bus,
    sender: SERVICE,
    also: [IMS_SIGNALS, NAMES],
    read: () => readModem(bus),
    onValue: onModem,
    onRefused: (error) => onModem(Err(error)),
    // Locked, it reads nothing whatever is told.
    relevant: (signal, last) => tellsOfModem(signal) && !(last !== undefined && isRefusedByLock(last)),
    nudged: shown,
    // A read refused now is read again: nothing may signal for a long while after.
    again: (snapshot) => (isRefusedByLock(snapshot) ? Math.max(retryMs, LOCKED_RETRY_MS) : snapshot.isErr()),
    tag: "modem",
    retryMs,
  });

/** As {@link watchModem}, with the calls alone: it keeps reading while the desk is locked. */
export const watchCalls = (
  bus: ModemBus,
  onCalls: (calls: Result<Call[], SystemError>) => void,
  retryMs = RETRY_MS,
): (() => void) =>
  watchService({
    dbus: bus,
    sender: SERVICE,
    also: [IMS_SIGNALS, NAMES],
    read: () => readCalls(bus),
    onValue: onCalls,
    onRefused: (error) => onCalls(Err(error)),
    relevant: tellsOfCalls,
    again: (calls) => calls.isErr(),
    tag: "calls",
    retryMs,
  });

/** What the Phone app follows: {@link ModemSnapshot} without the texts, which a locked desk may not read. */
export type LineSnapshot = Pick<ModemSnapshot, "modem" | "calls"> & {
  /** As in {@link ModemSnapshot}; undefined while the desk is locked, which tells no more than the calls. */
  ims: boolean | undefined;
};

/** The modem and the calls now, and whether imsd is registered. */
export const readLine = async (bus: ModemBus): Promise<Result<LineSnapshot, SystemError>> =>
  (await readModemOnly(bus)).match({
    Err: async (error) => Err(error),
    Ok: async ({ modem }) => {
      const [calls, registered] = await Promise.all([callsOf(bus, modem), askImsRegistered(bus)]);
      return calls.map((c): LineSnapshot => ({ modem, calls: c, ims: registered }));
    },
  });

const isLockedLine = (line: Result<LineSnapshot, SystemError>): boolean =>
  line.match({ Ok: ({ ims: known }) => known === undefined, Err: ({ kind }) => kind === SystemErrorKind.Locked });

/** As {@link watchModem}, for the Phone app: it goes on while the desk is locked, and reads again after. */
export const watchLine = (
  bus: ModemBus,
  onLine: (line: Result<LineSnapshot, SystemError>) => void,
  retryMs = RETRY_MS,
): (() => void) =>
  watchService({
    dbus: bus,
    sender: SERVICE,
    also: [IMS_SIGNALS, NAMES],
    read: () => readLine(bus),
    onValue: onLine,
    onRefused: (error) => onLine(Err(error)),
    relevant: (signal, last) =>
      last !== undefined && isLockedLine(last) ? tellsOfCalls(signal) : tellsOfModem(signal),
    nudged: shown,
    again: (line) => (isLockedLine(line) ? Math.max(retryMs, LOCKED_RETRY_MS) : line.isErr()),
    tag: "line",
    retryMs,
  });

type Done = Promise<Result<"done", SystemError>>;
const done = <T extends NonNullable<unknown>>(answer: Result<T, SystemError>) => answer.map(() => "done" as const);

const string = (value: string) => ({ signature: "s", value });

/**
 * Send `text` to `number`, and answer once the network took it. The text is
 * deleted from ModemManager either way: the message log keeps it.
 */
export const sendText = async (bus: ModemBus, modem: string, number: string, text: string): Done =>
  (await call(bus, modem, MESSAGING, "Create", "a{sv}", [{ number: string(number), text: string(text) }])).match({
    Err: async (error) => Err(error),
    Ok: async ({ body: [path] }) => {
      if (typeof path !== "string") {
        return Err(failed("ModemManager answered Create with no text"));
      }
      const sent = await call(bus, path, SMS, "Send");
      await deleteText(bus, modem, path);
      return done(sent);
    },
  });

/** Delete a text from ModemManager, and from the modem's store. */
export const deleteText = async (bus: ModemBus, modem: string, path: string): Done =>
  done(await call(bus, modem, MESSAGING, "Delete", "o", [path]));

/** Who carries a call to `number`: imsd while it is registered, else ModemManager. */
export const lineFor = (number: string, imsRegistered: boolean): CallLine =>
  imsRegistered && !isEmergency(number) ? CallLine.Ims : CallLine.Modem;

/** Call `number` on `line`, answering the call's path once it dials. */
export const dial = async (
  bus: ModemBus,
  modem: string,
  number: string,
  line = CallLine.Modem,
): Promise<Result<string, SystemError>> =>
  line === CallLine.Ims
    ? (await ims(bus, "Dial", "s", [number])).andThen(({ body: [uni] }) =>
        typeof uni === "string" ? Ok(uni) : Err(failed("imsd answered Dial with no call")),
      )
    : await dialModem(bus, modem, number);

const dialModem = async (bus: ModemBus, modem: string, number: string): Promise<Result<string, SystemError>> =>
  (await call(bus, modem, VOICE, "CreateCall", "a{sv}", [{ number: string(number) }])).match({
    Err: async (error) => Err(error),
    Ok: async ({ body: [path] }) => {
      if (typeof path !== "string") {
        return Err(failed("ModemManager answered CreateCall with no call"));
      }
      const started = await call(bus, path, CALL, "Start");
      if (started.isErr()) {
        await deleteCall(bus, modem, { path, line: CallLine.Modem });
      }
      return started.map(() => path);
    },
  });

/** Which call: what each action needs of a {@link Call}. */
export type CallRef = Pick<Call, "path" | "line">;

/**
 * Holds the call that is on, and takes the one that waits, or else the held
 * one: the answer to a second call, and the way back to the first. `line` is
 * the line of those calls: imsd holds and swaps its own.
 */
export const holdAndAccept = async (bus: ModemBus, line: CallLine = CallLine.Modem): Done =>
  line === CallLine.Ims
    ? done(await ims(bus, "HoldAndAccept"))
    : (await readModemOnly(bus)).match({
        Err: async (error) => Err(error),
        Ok: async ({ modem }) =>
          modem === undefined
            ? Err(failed("there is no modem"))
            : done(await call(bus, modem.path, VOICE, "HoldAndAccept")),
      });

/**
 * Answers a call. ModemManager's and imsd's own Accept refuse one that waits
 * behind another: that one is answered by holding the call it waits behind.
 */
export const accept = async (bus: ModemBus, { path, line, state }: CallRef & Partial<Pick<Call, "state">>): Done =>
  state === CallState.Waiting
    ? holdAndAccept(bus, line)
    : done(line === CallLine.Ims ? await ims(bus, "Accept", "s", [path]) : await call(bus, path, CALL, "Accept"));

export const hangup = async (bus: ModemBus, { path, line }: CallRef): Done =>
  done(line === CallLine.Ims ? await ims(bus, "HangUp", "s", [path]) : await call(bus, path, CALL, "Hangup"));

/** Has imsd send silence in place of the microphone in this call alone. The call says so once it does. */
export const muteImsCall = async (bus: ModemBus, { path }: CallRef, muted: boolean): Done =>
  done(await ims(bus, "SetMuted", "sb", [path, muted]));

/** Has imsd write both sides of this call to a file, or end the file. The call says so once it does. */
export const recordImsCall = async (bus: ModemBus, { path }: CallRef, on: boolean): Done =>
  done(await ims(bus, "SetRecording", "sb", [path, on]));

/** Send keypad tones, such as for a voice menu. */
export const sendTones = async (bus: ModemBus, { path, line }: CallRef, tones: string): Done =>
  done(
    line === CallLine.Ims
      ? await ims(bus, "SendDtmf", "ss", [path, tones])
      : await call(bus, path, CALL, "SendDtmf", "s", [tones]),
  );

/**
 * Let the modem use `modes`, a mix from its SupportedModes. The modem
 * registers again, so data and calls drop for a few seconds.
 */
export const setModes = async (bus: ModemBus, modem: string, { allowed, preferred }: Modes): Done =>
  done(await call(bus, modem, MODEM, "SetCurrentModes", "(uu)", [[allowed, preferred]]));

/**
 * Give the SIM the code that `ask` is about, with the PIN to set if there is
 * one. A wrong code costs a try. After the right one for a SIM that was shut,
 * the modem starts again, and finds its network some seconds later.
 */
export const answerSim = async (
  bus: Pick<ModemBus, "call">,
  { sim, code: asked, change }: SimAsk,
  { code, fresh = "" }: SimAnswer,
): Done => {
  const send = (member: string, signature: string, body: unknown[]) => call(bus, sim, SIM, member, signature, body);
  switch (change) {
    case SimChange.TurnOn:
    case SimChange.TurnOff:
      return done(await send("EnablePin", "sb", [code, change === SimChange.TurnOn]));
    case SimChange.Another:
      return done(await send("ChangePin", "ss", [code, fresh]));
    case undefined:
      return done(await (asked === SimCode.Pin ? send("SendPin", "s", [code]) : send("SendPuk", "ss", [code, fresh])));
  }
};

/** Forget a finished call: the call log keeps it. imsd forgets its own calls as they end. */
export const deleteCall = async (bus: ModemBus, modem: string, { path, line }: CallRef): Done =>
  line === CallLine.Ims ? Ok("done") : done(await call(bus, modem, VOICE, "DeleteCall", "o", [path]));

/** Lets the modem at `modem` forget the calls that ended: it keeps each until then. */
export const forgetEnded = async (bus: ModemBus, modem: string, calls: readonly Call[]): Promise<void> => {
  for (const each of calls.filter(({ state }) => state === CallState.Terminated)) {
    await deleteCall(bus, modem, each);
  }
};
