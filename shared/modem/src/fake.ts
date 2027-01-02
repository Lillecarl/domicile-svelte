/**
 * A ModemManager, a callaudiod and, if asked, an imsd in memory, behind the
 * same D-Bus calls: for tests, and for trying the apps without a SIM or a
 * network. Nothing here reaches a modem. Its `log` holds every call it was
 * asked.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import {
  type DbusBody,
  type DbusCall,
  type DbusMatch,
  type DbusSignal,
  Listened,
  type Listening,
  type SystemError,
  SystemErrorKind,
} from "@domicile-desktop/sdk/system";
import { after } from "@domicile-svelte/svelte";

import { IMS, IMS_PATH, IMS_SERVICE } from "./ims";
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
const CALL_AUDIO = "org.mobian_project.CallAudio";
const CALL_AUDIO_PATH = "/org/mobian_project/CallAudio";

// 3G to 5G in every mix, as the FP4 offers them, each preferring none or one of its own.
const MIXES = [G3, G4, G5, G3 | G4, G3 | G5, G4 | G5, G3 | G4 | G5];
const SUPPORTED: readonly Modes[] = MIXES.flatMap((allowed) =>
  [0, G3, G4, G5]
    .filter((preferred) => preferred === 0 || (allowed !== preferred && (allowed & preferred) !== 0))
    .map((preferred) => ({ allowed, preferred })),
);

type Text = { state: SmsState; pduType: SmsPduType; number: string; text: string; timestamp: string };
type Voice = { state: CallState; reason: CallStateReason; direction: CallDirection; number: string };
/** An imsd call: its state and reason as imsd's strings. */
type ImsVoice = { state: string; reason: string; direction: "incoming" | "outgoing"; number: string } & ImsSwitches;
/** What a call of an imsd that has them says of itself. */
type ImsSwitches = { muted?: boolean; recording?: boolean };

/** What a locked desk lets through of all that the fake answers. */
const READOUTS: ReadonlySet<string> = new Set([
  "GetManagedObjects",
  "ListCalls",
  "GetAll",
  "Accept",
  "Hangup",
  "HangUp",
  "GetCalls",
  "SelectMode",
  "HoldAndAccept",
  "HangupAndAccept",
  "HoldAndAccept",
  "EnableSpeaker",
]);

const v = (signature: string, value: unknown) => ({ signature, value });

export type FakeOptions = {
  /** How long a step of a call takes, such as dialling to ringing, in ms. */
  step?: number;
  registered?: boolean;
  /** Whether an imsd runs too, registered while the modem is. */
  ims?: boolean;
  /** Whether that imsd can mute and record a call. */
  imsSwitches?: boolean;
};

export class FakeModem implements Pick<Dbus, "call" | "match"> {
  readonly log: DbusCall[] = [];
  registered: boolean;
  /** Whether the desk is locked, and refuses all but the calls (domicile docs/LOCK.md). */
  locked = false;
  #texts = new Map<string, Text>();
  #calls = new Map<string, Voice>();
  #imsCalls = new Map<string, ImsVoice>();
  #ims: boolean;
  readonly #imsSwitches: ImsSwitches;
  #next = 0;
  #modes: Modes = { allowed: G3 | G4 | G5, preferred: G5 };
  #step: number;
  /** callaudiod's state, as it keeps it. */
  readonly callAudio = { AudioMode: 0, SpeakerState: 0, MicState: 1 };
  #listeners = new Map<ReadableStreamDefaultController<Listened<DbusSignal>>, Partial<DbusMatch>>();

  constructor({ step = 1500, registered = true, ims = false, imsSwitches = false }: FakeOptions = {}) {
    this.#step = step;
    this.registered = registered;
    this.#ims = ims;
    this.#imsSwitches = imsSwitches ? { muted: false, recording: false } : {};
  }

  /** `number` calls this phone over IMS. Behind an IMS call that is on or held, it waits. */
  ringOverIms(number: string): string {
    const uni = `ims-call-${this.#next++}`;
    const on = [...this.#imsCalls.values()].some(({ state }) => state === "active" || state === "held");
    const voice: ImsVoice = {
      state: on ? "waiting" : "incoming",
      reason: "incoming",
      direction: "incoming",
      number,
      ...this.#imsSwitches,
    };
    this.#imsCalls.set(uni, voice);
    this.#signal(IMS_PATH, IMS, "CallAdded", "sa{sv}", [uni, this.#imsCall(uni, voice)]);
    return uni;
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

  /** `number` calls this phone. Behind a call that is on, it waits. */
  ring(number: string): string {
    const path = `${ROOT}/Call/${this.#next++}`;
    const on = [...this.#calls.values()].some(({ state }) => state === CallState.Active || state === CallState.Held);
    this.#calls.set(path, {
      state: on ? CallState.Waiting : CallState.RingingIn,
      reason: CallStateReason.IncomingNew,
      direction: CallDirection.Incoming,
      number,
    });
    this.#signal(MODEM_PATH, VOICE, "CallAdded", "o", [path]);
    return path;
  }

  /** imsd dies with its calls: the bus tells that its name is free, and nothing tells of the calls. */
  imsdDies(): void {
    this.#ims = false;
    this.#imsCalls.clear();
    this.#signal("/org/freedesktop/DBus", "org.freedesktop.DBus", "NameOwnerChanged", "sss", [IMS_SERVICE, ":1.9", ""]);
  }

  /** The signal's strength changes, as it does every two seconds on a phone. */
  signalChanges(): void {
    const changed = { SignalQuality: v("(ub)", [71, true]) };
    this.#signal(MODEM_PATH, "org.freedesktop.DBus.Properties", "PropertiesChanged", "sa{sv}as", [MODEM, changed, []]);
  }

  /** The far end hangs up `path`. */
  farHangup(path: string): void {
    this.#set(path, CallState.Terminated, CallStateReason.Terminated);
  }

  /** The far end hangs up the IMS call `uni`. */
  farHangupOverIms(uni: string): void {
    this.#setIms(uni, "terminated", "remote-hangup");
  }

  async call(call: DbusCall): Promise<Result<DbusBody, SystemError>> {
    if (this.locked && !READOUTS.has(call.member)) {
      return Err({ kind: SystemErrorKind.Locked, message: "locked" });
    }
    this.log.push(call);
    const answer = this.#answer(call);
    return answer instanceof Error
      ? Err({ kind: SystemErrorKind.Dbus, message: answer.message })
      : Ok({ signature: "", body: answer });
  }

  async match(wanted: Partial<DbusMatch> = {}): Promise<Result<Listening<Listened<DbusSignal>>, SystemError>> {
    let controller: ReadableStreamDefaultController<Listened<DbusSignal>> | undefined;
    const items = new ReadableStream<Listened<DbusSignal>>({
      start: (c) => {
        controller = c;
        this.#listeners.set(c, wanted);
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
    for (const [listener, wanted] of this.#listeners) {
      if (
        (wanted.path ?? path) === path &&
        (wanted.interface ?? iface) === iface &&
        (wanted.member ?? member) === member
      ) {
        listener.enqueue(Listened.Heard(signal));
      }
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

  #imsCall(uni: string, { state, reason, direction, number, muted, recording }: ImsVoice) {
    return {
      uni: v("s", uni),
      number: v("s", number),
      state: v("s", state),
      reason: v("s", reason),
      direction: v("s", direction),
      ...(muted !== undefined && { muted: v("b", muted) }),
      ...(recording !== undefined && { recording: v("b", recording) }),
    };
  }

  /** As imsd does, a call that ends is deleted at once. */
  #setIms(uni: string, state: string, reason: string): void {
    const voice = this.#imsCalls.get(uni);
    if (voice === undefined) {
      return;
    }
    voice.state = state;
    voice.reason = reason;
    this.#signal(IMS_PATH, IMS, "CallStateChanged", "sss", [uni, state, reason]);
    if (state === "terminated") {
      this.#imsCalls.delete(uni);
      this.#signal(IMS_PATH, IMS, "CallDeleted", "s", [uni]);
      const left = [...this.#imsCalls];
      const [only] = left;
      if (left.length === 1 && only !== undefined && only[1].state === "waiting") {
        this.#setIms(only[0], "incoming", "incoming");
      }
    }
  }

  #switchIms(uni: string, what: keyof ImsSwitches, on: boolean): unknown[] | Error {
    const voice = this.#imsCalls.get(uni);
    if (voice?.[what] === undefined) {
      return new Error(`net.catcrafts.IMS1.Error.NoSuchCall: ${uni}`);
    }
    if (voice[what] !== on) {
      voice[what] = on;
      this.#signal(IMS_PATH, IMS, what === "muted" ? "CallMutedChanged" : "CallRecordingChanged", "sb", [uni, on]);
    }
    return [];
  }

  #answerIms(member: string, [first, second]: readonly unknown[]): unknown[] | Error {
    const uni = String(first);
    switch (member) {
      case "GetStatus":
        return [{ registered: v("b", this.registered) }];
      case "GetCalls":
        return [[...this.#imsCalls].map(([each, voice]) => this.#imsCall(each, voice))];
      case "Dial": {
        if (!this.registered) {
          return new Error("net.catcrafts.IMS1.Error.Failed: not registered");
        }
        const created = `ims-call-${this.#next++}`;
        const voice: ImsVoice = {
          state: "dialing",
          reason: "outgoing",
          direction: "outgoing",
          number: uni,
          ...this.#imsSwitches,
        };
        this.#imsCalls.set(created, voice);
        this.#signal(IMS_PATH, IMS, "CallAdded", "sa{sv}", [created, this.#imsCall(created, voice)]);
        after(this.#step, () => this.#setIms(created, "alerting", "outgoing"));
        after(this.#step * 3, () => this.#setIms(created, "active", "accepted"));
        return [created];
      }
      case "Accept":
        if (this.#imsCalls.get(uni)?.state !== "waiting") {
          this.#setIms(uni, "active", "accepted");
        }
        return [];
      case "HangupAndAccept": {
        const waiting = [...this.#imsCalls].find(([, { state }]) => state === "waiting")?.[0];
        if (waiting !== undefined) {
          for (const [each] of [...this.#imsCalls].filter(([, { state }]) => state !== "waiting")) {
            this.#setIms(each, "terminated", "local-hangup");
          }
          this.#setIms(waiting, "active", "accepted");
        }
        return [];
      }
      case "HoldAndAccept": {
        // imsd's: hold the call that is on, then answer the waiting call or
        // resume the held one; with one held call alone, resume it
        const inState = (state: string) => [...this.#imsCalls].find(([, voice]) => voice.state === state)?.[0];
        const next = inState("waiting") ?? inState("held");
        const on = inState("active");
        if (next !== undefined && on !== undefined) this.#setIms(on, "held", "held");
        if (next !== undefined)
          this.#setIms(next, "active", this.#imsCalls.get(next)?.state === "waiting" ? "accepted" : "resumed");
        return [];
      }
      case "HangUp":
        this.#setIms(uni, "terminated", "local-hangup");
        return [];
      case "SetMuted":
        return this.#switchIms(uni, "muted", second === true);
      case "SetRecording":
        return this.#switchIms(uni, "recording", second === true);
      case "SendDtmf":
        return typeof second === "string" ? [] : new Error("org.freedesktop.DBus.Error.InvalidArgs");
      default:
        return new Error(`org.freedesktop.DBus.Error.UnknownMethod: ${IMS}.${member}`);
    }
  }

  /** callaudiod opens the microphone and leaves the loudspeaker as a call ends. */
  #answerCallAudio(member: string, wanted: unknown): unknown[] {
    const state = this.callAudio;
    if (member === "GetAll") {
      return [Object.fromEntries(Object.entries(state).map(([name, value]) => [name, v("u", value)]))];
    }
    const changed =
      member === "SelectMode"
        ? { AudioMode: Number(wanted), ...(wanted === 0 && { SpeakerState: 0, MicState: 1 }) }
        : member === "EnableSpeaker"
          ? { SpeakerState: Number(wanted) }
          : { MicState: Number(wanted !== true) };
    Object.assign(state, changed);
    const told = Object.fromEntries(Object.entries(changed).map(([name, value]) => [name, v("u", value)]));
    const properties = "org.freedesktop.DBus.Properties";
    this.#signal(CALL_AUDIO_PATH, properties, "PropertiesChanged", "sa{sv}as", [CALL_AUDIO, told, []]);
    return [true];
  }

  #answer({ destination, path, interface: iface, member, body = [] }: DbusCall): unknown[] | Error {
    if (destination === CALL_AUDIO) {
      return this.#answerCallAudio(member, body[0]);
    }
    if (destination === IMS_SERVICE && this.#ims) {
      return path === IMS_PATH && iface === IMS
        ? this.#answerIms(member, body)
        : new Error(`org.freedesktop.DBus.Error.UnknownObject: ${path}`);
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
      case `${VOICE}.HoldAndAccept`: {
        const inState = (state: CallState) => [...this.#calls].find(([, voice]) => voice.state === state)?.[0];
        const next = inState(CallState.Waiting) ?? inState(CallState.Held);
        const on = inState(CallState.Active);
        if (on !== undefined) this.#set(on, CallState.Held, CallStateReason.Unknown);
        if (next !== undefined) this.#set(next, CallState.Active, CallStateReason.Accepted);
        return [];
      }
      case `${CALL}.Accept`:
        if (this.#calls.get(path)?.state !== CallState.RingingIn) {
          return new Error("org.freedesktop.ModemManager1.Error.Core.Failed: This call was not ringing, cannot accept");
        }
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
