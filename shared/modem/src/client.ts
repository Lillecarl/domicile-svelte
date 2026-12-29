/**
 * ModemManager over the system bus: the modem, its texts and calls, kept
 * current, and what can be asked of them. ModemManager's polkit policy lets
 * the active session's user text and call (Messaging and Voice are
 * auth_self_keep, and ModemManager answers the session's user without a
 * prompt as built here); no call here needs a polkit agent.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { watchService } from "@domicile-svelte/svelte";

import type { Modes } from "./modes";
import {
  CALL,
  type Call,
  callOf,
  MESSAGING,
  MODEM,
  type Modem,
  modemOf,
  objectsOf,
  propertiesOf,
  ROOT,
  SERVICE,
  SMS,
  type Sms,
  smsOf,
  VOICE,
} from "./mm";

/** The bus calls the client makes: the desktop's `dbus`, or a FakeModem. */
export type ModemBus = Pick<Dbus, "call" | "match">;

/** How long a refused watch or read waits before it asks again. */
const RETRY_MS = 3000;

/** What ModemManager holds now. */
export type ModemSnapshot = {
  /** Undefined while there is no modem, such as while ModemManager starts. */
  modem: Modem | undefined;
  texts: readonly Sms[];
  calls: readonly Call[];
};

const failed = (message: string): SystemError => ({ kind: SystemErrorKind.Other, message });

const call = (
  bus: ModemBus,
  path: string,
  iface: string,
  member: string,
  signature = "",
  body: readonly unknown[] = [],
) => bus.call({ bus: Bus.System, destination: SERVICE, path, interface: iface, member, signature, body });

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

/** ModemManager's modem now; undefined while there is none. */
const readModemOnly = async (bus: ModemBus): Promise<Result<{ modem: Modem | undefined }, SystemError>> =>
  (await call(bus, ROOT, "org.freedesktop.DBus.ObjectManager", "GetManagedObjects")).andThen(({ body }) => {
    const objects = objectsOf(body);
    return objects === undefined
      ? Err(failed("ModemManager answered GetManagedObjects with something else"))
      : Ok({ modem: modemOf(objects) });
  });

const callsOf = async (bus: ModemBus, modem: Modem): Promise<Result<Call[], SystemError>> =>
  modem.voice ? await each(bus, await call(bus, modem.path, VOICE, "ListCalls"), CALL, callOf) : Ok([]);

/** ModemManager's modem, texts and calls now. */
export const readModem = async (bus: ModemBus): Promise<Result<ModemSnapshot, SystemError>> =>
  (await readModemOnly(bus)).match({
    Err: async (error) => Err(error),
    Ok: async ({ modem }) => {
      if (modem === undefined) {
        return Ok({ modem, texts: [], calls: [] });
      }
      const texts = modem.messaging
        ? await each(bus, await call(bus, modem.path, MESSAGING, "List"), SMS, smsOf)
        : Ok<Sms[], SystemError>([]);
      const calls = await callsOf(bus, modem);
      return texts.andThen((t) => calls.map((c): ModemSnapshot => ({ modem, texts: t, calls: c })));
    },
  });

/**
 * ModemManager's calls now, and nothing of its texts: what a locked desk
 * still reads (domicile's lock screen readouts), so a call shows over the lock.
 */
export const readCalls = async (bus: ModemBus): Promise<Result<Call[], SystemError>> =>
  (await readModemOnly(bus)).match({
    Err: async (error) => Err(error),
    Ok: async ({ modem }) => (modem === undefined ? Ok([]) : await callsOf(bus, modem)),
  });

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
    read: () => readModem(bus),
    onValue: onModem,
    onRefused: (error) => onModem(Err(error)),
    // A read refused now, as while the desk is locked, is read again:
    // nothing may signal for a long while after.
    failed: (snapshot) => snapshot.isErr(),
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
    read: () => readCalls(bus),
    onValue: onCalls,
    onRefused: (error) => onCalls(Err(error)),
    failed: (calls) => calls.isErr(),
    tag: "calls",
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

/** Call `number`, answering the call's path once it dials. */
export const dial = async (bus: ModemBus, modem: string, number: string): Promise<Result<string, SystemError>> =>
  (await call(bus, modem, VOICE, "CreateCall", "a{sv}", [{ number: string(number) }])).match({
    Err: async (error) => Err(error),
    Ok: async ({ body: [path] }) => {
      if (typeof path !== "string") {
        return Err(failed("ModemManager answered CreateCall with no call"));
      }
      const started = await call(bus, path, CALL, "Start");
      if (started.isErr()) {
        await deleteCall(bus, modem, path);
      }
      return started.map(() => path);
    },
  });

export const accept = async (bus: ModemBus, path: string): Done => done(await call(bus, path, CALL, "Accept"));

export const hangup = async (bus: ModemBus, path: string): Done => done(await call(bus, path, CALL, "Hangup"));

/** Send keypad tones, such as for a voice menu. */
export const sendTones = async (bus: ModemBus, path: string, tones: string): Done =>
  done(await call(bus, path, CALL, "SendDtmf", "s", [tones]));

/**
 * Let the modem use `modes`, a mix from its SupportedModes. The modem
 * registers again, so data and calls drop for a few seconds.
 */
export const setModes = async (bus: ModemBus, modem: string, { allowed, preferred }: Modes): Done =>
  done(await call(bus, modem, MODEM, "SetCurrentModes", "(uu)", [[allowed, preferred]]));

/** Forget a finished call: the call log keeps it. */
export const deleteCall = async (bus: ModemBus, modem: string, path: string): Done =>
  done(await call(bus, modem, VOICE, "DeleteCall", "o", [path]));
