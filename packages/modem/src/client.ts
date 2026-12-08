/**
 * ModemManager over the system bus: the modem, its texts and calls, kept
 * current, and what can be asked of them. ModemManager's polkit policy lets
 * the active session's user text and call (Messaging and Voice are
 * auth_self_keep, and ModemManager answers the session's user without a
 * prompt as built here); no call here needs a polkit agent.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, ListenedKind, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

import {
  CALL,
  type Call,
  callOf,
  MESSAGING,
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

/** ModemManager's modem, texts and calls now. */
export const readModem = async (bus: ModemBus): Promise<Result<ModemSnapshot, SystemError>> =>
  (await call(bus, ROOT, "org.freedesktop.DBus.ObjectManager", "GetManagedObjects")).match({
    Err: async (error) => Err(error),
    Ok: async ({ body }) => {
      const objects = objectsOf(body);
      if (objects === undefined) {
        return Err(failed("ModemManager answered GetManagedObjects with something else"));
      }
      const modem = modemOf(objects);
      if (modem === undefined) {
        return Ok({ modem, texts: [], calls: [] });
      }
      const texts = modem.messaging
        ? await each(bus, await call(bus, modem.path, MESSAGING, "List"), SMS, smsOf)
        : Ok<Sms[], SystemError>([]);
      const calls = modem.voice
        ? await each(bus, await call(bus, modem.path, VOICE, "ListCalls"), CALL, callOf)
        : Ok<Call[], SystemError>([]);
      return texts.andThen((t) => calls.map((c): ModemSnapshot => ({ modem, texts: t, calls: c })));
    },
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
): (() => void) => {
  let stopped = false;
  let stop = () => undefined as void;
  let retry: ReturnType<typeof setTimeout> | undefined;
  // Signals come in bursts, as a call changes state and properties together:
  // one read at a time, and one more after it for whatever came meanwhile.
  let reading = false;
  let again = false;
  const read = async () => {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    do {
      again = false;
      const snapshot = await readModem(bus);
      if (!stopped) {
        onModem(snapshot);
        // A read refused now, as while the desk is locked, is read again:
        // nothing may signal for a long while after.
        if (snapshot.isErr() && retry === undefined) {
          retry = setTimeout(() => {
            retry = undefined;
            void read();
          }, retryMs);
        }
      }
    } while (again && !stopped);
    reading = false;
  };
  const listen = async (): Promise<void> => {
    const matched = await bus.match({ bus: Bus.System, sender: SERVICE });
    await matched.match({
      Err: async (error) => {
        if (!stopped) {
          onModem(Err(error));
        }
      },
      Ok: async (listening) => {
        stop = listening.stop;
        if (stopped) {
          listening.stop();
          return;
        }
        const reader = listening.items.getReader();
        void read();
        for (let next = await reader.read(); !next.done && !stopped; next = await reader.read()) {
          if (next.value.kind === ListenedKind.Missed || next.value.kind === ListenedKind.Heard) {
            void read();
          }
        }
      },
    });
  };
  // A refused or ended watch, as one asked for while the desk is locked,
  // listens again: an app that gave up would show no modem until reopened.
  void (async () => {
    while (!stopped) {
      await listen().catch((error: unknown) => console.error("[modem] watching ModemManager", error));
      if (!stopped) {
        await new Promise((resolve) => setTimeout(resolve, retryMs));
      }
    }
  })();
  return () => {
    stopped = true;
    clearTimeout(retry);
    stop();
  };
};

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

/** Forget a finished call: the call log keeps it. */
export const deleteCall = async (bus: ModemBus, modem: string, path: string): Done =>
  done(await call(bus, modem, VOICE, "DeleteCall", "o", [path]));
