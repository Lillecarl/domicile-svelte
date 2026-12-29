/**
 * A ModemManager and a callaudiod in memory, behind the same D-Bus calls: for
 * tests, and for trying the apps without a SIM or a network. Nothing here
 * reaches a modem. Its `log` holds every call it was asked.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import {
  type DbusBody,
  type DbusCall,
  type DbusSignal,
  Listened,
  type Listening,
  type SystemError,
  SystemErrorKind,
} from "@domicile-desktop/sdk/system";
import { after } from "@domicile-svelte/svelte";

import {
  CALL,
  CallDirection,
  CallState,
  CallStateReason,
  MESSAGING,
  MODEM,
  MODEM_3GPP,
  ModemState,
  ROOT,
  SERVICE,
  SMS,
  SmsPduType,
  SmsState,
  VOICE,
} from "./mm";
import { G3, G4, G5, type Modes } from "./modes";

const MODEM_PATH = `${ROOT}/Modem/0`;

// 3G to 5G in every mix, as the FP4 offers them, each preferring none or one of its own.
const MIXES = [G3, G4, G5, G3 | G4, G3 | G5, G4 | G5, G3 | G4 | G5];
const SUPPORTED: readonly Modes[] = MIXES.flatMap((allowed) =>
  [0, G3, G4, G5]
    .filter((preferred) => preferred === 0 || (allowed !== preferred && (allowed & preferred) !== 0))
    .map((preferred) => ({ allowed, preferred })),
);

type Text = { state: SmsState; pduType: SmsPduType; number: string; text: string; timestamp: string };
type Voice = { state: CallState; reason: CallStateReason; direction: CallDirection; number: string };

const v = (signature: string, value: unknown) => ({ signature, value });

export type FakeOptions = {
  /** How long a step of a call takes, such as dialling to ringing, in ms. */
  step?: number;
  registered?: boolean;
};

export class FakeModem implements Pick<Dbus, "call" | "match"> {
  readonly log: DbusCall[] = [];
  registered: boolean;
  #texts = new Map<string, Text>();
  #calls = new Map<string, Voice>();
  #next = 0;
  #modes: Modes = { allowed: G3 | G4 | G5, preferred: G5 };
  #step: number;
  #listeners = new Set<ReadableStreamDefaultController<Listened<DbusSignal>>>();

  constructor({ step = 1500, registered = true }: FakeOptions = {}) {
    this.#step = step;
    this.registered = registered;
  }

  /** A text from `number` comes in. */
  receive(number: string, text: string, at = new Date()): string {
    const path = `${ROOT}/SMS/${this.#next++}`;
    this.#texts.set(path, {
      state: SmsState.Received,
      pduType: SmsPduType.Deliver,
      number,
      text,
      timestamp: at.toISOString(),
    });
    this.#signal(MODEM_PATH, MESSAGING, "Added", "ob", [path, true]);
    return path;
  }

  /** `number` calls this phone. */
  ring(number: string): string {
    const path = `${ROOT}/Call/${this.#next++}`;
    this.#calls.set(path, {
      state: CallState.RingingIn,
      reason: CallStateReason.IncomingNew,
      direction: CallDirection.Incoming,
      number,
    });
    this.#signal(MODEM_PATH, VOICE, "CallAdded", "o", [path]);
    return path;
  }

  /** The far end hangs up `path`. */
  farHangup(path: string): void {
    this.#set(path, CallState.Terminated, CallStateReason.Terminated);
  }

  async call(call: DbusCall): Promise<Result<DbusBody, SystemError>> {
    this.log.push(call);
    const answer = this.#answer(call);
    return answer instanceof Error
      ? Err({ kind: SystemErrorKind.Dbus, message: answer.message })
      : Ok({ signature: "", body: answer });
  }

  async match(): Promise<Result<Listening<Listened<DbusSignal>>, SystemError>> {
    let controller: ReadableStreamDefaultController<Listened<DbusSignal>> | undefined;
    const items = new ReadableStream<Listened<DbusSignal>>({
      start: (c) => {
        controller = c;
        this.#listeners.add(c);
      },
    });
    let end: (value: Result<"stopped", SystemError>) => void = () => undefined;
    const ended = new Promise<Result<"stopped", SystemError>>((resolve) => {
      end = resolve;
    });
    return Ok({
      items,
      stop: () => {
        if (controller !== undefined) {
          this.#listeners.delete(controller);
          controller.close();
        }
        end(Ok("stopped"));
      },
      ended,
    });
  }

  #signal(path: string, iface: string, member: string, signature: string, body: unknown[]): void {
    const signal: DbusSignal = { sender: ":1.1", path, interface: iface, member, signature, body };
    for (const listener of this.#listeners) {
      listener.enqueue(Listened.Heard(signal));
    }
  }

  #set(path: string, state: CallState, reason: CallStateReason): void {
    const voice = this.#calls.get(path);
    if (voice === undefined || voice.state === CallState.Terminated) {
      return;
    }
    const old = voice.state;
    voice.state = state;
    voice.reason = reason;
    this.#signal(path, CALL, "StateChanged", "iiu", [old, state, reason]);
  }

  #answer({ destination, path, interface: iface, member, body = [] }: DbusCall): unknown[] | Error {
    if (destination === "org.mobian_project.CallAudio") {
      return [true];
    }
    if (destination !== SERVICE) {
      return new Error(`org.freedesktop.DBus.Error.ServiceUnknown: ${destination}`);
    }
    const [first] = body;
    switch (`${iface}.${member}`) {
      case "org.freedesktop.DBus.ObjectManager.GetManagedObjects":
        return [
          {
            [MODEM_PATH]: {
              [MODEM]: {
                State: v("i", this.registered ? ModemState.Registered : ModemState.Searching),
                SignalQuality: v("(ub)", [this.registered ? 70 : 0, true]),
                OwnNumbers: v("as", []),
                CurrentModes: v("(uu)", [this.#modes.allowed, this.#modes.preferred]),
                SupportedModes: v(
                  "a(uu)",
                  SUPPORTED.map(({ allowed, preferred }) => [allowed, preferred]),
                ),
              },
              [MODEM_3GPP]: { OperatorName: v("s", this.registered ? "Fake" : "") },
              [MESSAGING]: {},
              [VOICE]: { EmergencyOnly: v("b", !this.registered) },
            },
          },
        ];
      case "org.freedesktop.DBus.Properties.GetAll":
        return this.#properties(path, String(first));
      case `${MESSAGING}.List`:
        return [[...this.#texts.keys()]];
      case `${MESSAGING}.Create`: {
        const fields = first as Record<string, { value: string }>;
        const created = `${ROOT}/SMS/${this.#next++}`;
        this.#texts.set(created, {
          state: SmsState.Stored,
          pduType: SmsPduType.Submit,
          number: fields["number"]?.value ?? "",
          text: fields["text"]?.value ?? "",
          timestamp: "",
        });
        return [created];
      }
      case `${SMS}.Send`: {
        const text = this.#texts.get(path);
        if (text === undefined) {
          return new Error("org.freedesktop.ModemManager1.Error.Core.NotFound");
        }
        if (!this.registered) {
          return new Error("org.freedesktop.ModemManager1.Error.Core.WrongState: not registered");
        }
        text.state = SmsState.Sent;
        return [];
      }
      case `${MESSAGING}.Delete`:
        this.#texts.delete(String(first));
        this.#signal(MODEM_PATH, MESSAGING, "Deleted", "o", [first]);
        return [];
      case `${VOICE}.ListCalls`:
        return [[...this.#calls.keys()]];
      case `${VOICE}.CreateCall`: {
        const fields = first as Record<string, { value: string }>;
        const created = `${ROOT}/Call/${this.#next++}`;
        this.#calls.set(created, {
          state: CallState.Unknown,
          reason: CallStateReason.Unknown,
          direction: CallDirection.Outgoing,
          number: fields["number"]?.value ?? "",
        });
        this.#signal(MODEM_PATH, VOICE, "CallAdded", "o", [created]);
        return [created];
      }
      case `${CALL}.Start`: {
        if (!this.registered) {
          return new Error("org.freedesktop.ModemManager1.Error.Core.Unauthorized: emergency calls only");
        }
        this.#set(path, CallState.Dialing, CallStateReason.OutgoingStarted);
        after(this.#step, () => this.#set(path, CallState.RingingOut, CallStateReason.OutgoingStarted));
        after(this.#step * 3, () => this.#set(path, CallState.Active, CallStateReason.Accepted));
        return [];
      }
      case `${CALL}.Accept`:
        this.#set(path, CallState.Active, CallStateReason.Accepted);
        return [];
      case `${CALL}.Hangup`:
        this.#set(path, CallState.Terminated, CallStateReason.Terminated);
        return [];
      case `${CALL}.SendDtmf`:
        return [];
      case `${MODEM}.SetCurrentModes`: {
        const [allowed, preferred] = Array.isArray(first) ? first : [];
        const mix = SUPPORTED.find((each) => each.allowed === allowed && each.preferred === preferred);
        if (mix === undefined) {
          return new Error("org.freedesktop.ModemManager1.Error.Core.Unsupported: not in SupportedModes");
        }
        this.#modes = mix;
        return [];
      }
      case `${VOICE}.DeleteCall`:
        this.#calls.delete(String(first));
        this.#signal(MODEM_PATH, VOICE, "CallDeleted", "o", [first]);
        return [];
      default:
        return new Error(`org.freedesktop.DBus.Error.UnknownMethod: ${iface}.${member}`);
    }
  }

  #properties(path: string, iface: string): unknown[] | Error {
    const text = this.#texts.get(path);
    if (iface === SMS && text !== undefined) {
      return [
        {
          State: v("u", text.state),
          PduType: v("u", text.pduType),
          Number: v("s", text.number),
          Text: v("s", text.text),
          Timestamp: v("s", text.timestamp),
        },
      ];
    }
    const voice = this.#calls.get(path);
    if (iface === CALL && voice !== undefined) {
      return [
        {
          State: v("i", voice.state),
          StateReason: v("u", voice.reason),
          Direction: v("u", voice.direction),
          Number: v("s", voice.number),
        },
      ];
    }
    return new Error(`org.freedesktop.DBus.Error.UnknownObject: ${path}`);
  }
}
