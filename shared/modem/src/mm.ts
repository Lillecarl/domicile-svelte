/**
 * ModemManager's objects as values: its numbers named, and its D-Bus
 * properties read into records. Everything here is pure; client.ts talks.
 */

import { type Modes, modesOf, supportedModesOf } from "./modes";
import { type SimAsk, simAskOf, type SimLock, simLockOf } from "./sim";

export const SERVICE = "org.freedesktop.ModemManager1";
export const ROOT = "/org/freedesktop/ModemManager1";
export const MODEM = `${SERVICE}.Modem`;
export const MODEM_3GPP = `${SERVICE}.Modem.Modem3gpp`;
export const MESSAGING = `${SERVICE}.Modem.Messaging`;
export const VOICE = `${SERVICE}.Modem.Voice`;
export const SMS = `${SERVICE}.Sms`;
export const CALL = `${SERVICE}.Call`;
export const SIM = `${SERVICE}.Sim`;

/** MMModemState. */
export enum ModemState {
  Failed = -1,
  Unknown = 0,
  Initializing = 1,
  Locked = 2,
  Disabled = 3,
  Disabling = 4,
  Enabling = 5,
  Enabled = 6,
  Searching = 7,
  Registered = 8,
  Disconnecting = 9,
  Connecting = 10,
  Connected = 11,
}

/** MMSmsState. */
export enum SmsState {
  Unknown = 0,
  Stored = 1,
  Receiving = 2,
  Received = 3,
  Sending = 4,
  Sent = 5,
}

/** MMSmsPduType: Deliver is a text that came in, Submit one that goes out. */
export enum SmsPduType {
  Unknown = 0,
  Deliver = 1,
  Submit = 2,
  StatusReport = 3,
}

/** MMCallState. */
export enum CallState {
  Unknown = 0,
  Dialing = 1,
  RingingOut = 2,
  RingingIn = 3,
  Active = 4,
  Held = 5,
  Waiting = 6,
  Terminated = 7,
}

/** MMCallStateReason. */
export enum CallStateReason {
  Unknown = 0,
  OutgoingStarted = 1,
  IncomingNew = 2,
  Accepted = 3,
  Terminated = 4,
  RefusedOrBusy = 5,
  Error = 6,
  AudioSetupFailed = 7,
  Transferred = 8,
  Deflected = 9,
}

/** MMCallDirection. */
export enum CallDirection {
  Unknown = 0,
  Incoming = 1,
  Outgoing = 2,
}

/** D-Bus properties as `domicile_host::dbus_json` writes them: each a `{ signature, value }`. */
export type Properties = Readonly<Record<string, unknown>>;
/** GetManagedObjects: path → interface → properties. */
export type Objects = Readonly<Record<string, Readonly<Record<string, Properties>>>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A property's value, with its variant unwrapped. */
export const valueOf = (properties: Properties | undefined, name: string): unknown => {
  const held = properties?.[name];
  return isRecord(held) && "value" in held ? held["value"] : held;
};
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const number = (value: unknown, otherwise = 0): number => (typeof value === "number" ? value : otherwise);

/** The first body item, if it is a dictionary of properties. */
export const propertiesOf = (body: readonly unknown[]): Properties | undefined => {
  const [properties] = body;
  return isRecord(properties) ? properties : undefined;
};

/** The first body item, if it has the shape GetManagedObjects returns. */
export const objectsOf = (body: readonly unknown[]): Objects | undefined => {
  const [objects] = body;
  return isRecord(objects) && Object.values(objects).every(isRecord) ? (objects as Objects) : undefined;
};

export type Modem = {
  path: string;
  state: ModemState;
  /** 0 to 100. */
  signal: number;
  /** The network's name, empty while it has none. */
  operator: string;
  /** Whether that is another operator's network than the SIM's. */
  roaming: boolean;
  /** MMModemAccessTechnology flags of the current link; 0 while unknown. */
  access: number;
  ownNumbers: readonly string[];
  messaging: boolean;
  voice: boolean;
  /** Only emergency calls go through, as while not registered. */
  emergencyOnly: boolean;
  /** The radio modes it may use and prefers now; undefined while ModemManager says none. */
  modes: Modes | undefined;
  /** Every mix of modes it can be set to. */
  supportedModes: readonly Modes[];
  /** The code its SIM waits for; it carries only emergency calls until then. */
  simAsk: SimAsk | undefined;
  /** Its SIM's PIN, on or off; undefined while the SIM waits for a code, or the modem does not tell. */
  simLock: SimLock | undefined;
};

/** MMModem3gppRegistrationState's Roaming, RoamingSmsOnly and RoamingCsfbNotPreferred. */
const ROAMING: ReadonlySet<number> = new Set([5, 7, 10]);

/** The first modem among `objects`, as the phone has one. */
export const modemOf = (objects: Objects): Modem | undefined => {
  const path = Object.keys(objects)
    .filter((each) => objects[each]?.[MODEM] !== undefined)
    .sort()[0];
  if (path === undefined) {
    return undefined;
  }
  const ifaces = objects[path] ?? {};
  const modem = ifaces[MODEM];
  const quality = valueOf(modem, "SignalQuality");
  const ownNumbers = valueOf(modem, "OwnNumbers");
  const [lock, retries, sim] = ["UnlockRequired", "UnlockRetries", "Sim"].map((name) => valueOf(modem, name));
  return {
    path,
    state: number(valueOf(modem, "State"), ModemState.Unknown),
    signal: Array.isArray(quality) ? number(quality[0]) : 0,
    operator: text(valueOf(ifaces[MODEM_3GPP], "OperatorName")),
    roaming: ROAMING.has(number(valueOf(ifaces[MODEM_3GPP], "RegistrationState"))),
    access: number(valueOf(modem, "AccessTechnologies")),
    ownNumbers: Array.isArray(ownNumbers) ? ownNumbers.filter((each) => typeof each === "string") : [],
    messaging: ifaces[MESSAGING] !== undefined,
    voice: ifaces[VOICE] !== undefined,
    emergencyOnly: valueOf(ifaces[VOICE], "EmergencyOnly") === true,
    modes: modesOf(valueOf(modem, "CurrentModes")),
    supportedModes: supportedModesOf(valueOf(modem, "SupportedModes")),
    simAsk: simAskOf(lock, retries, sim),
    simLock: simLockOf(lock, retries, sim, valueOf(ifaces[MODEM_3GPP], "EnabledFacilityLocks")),
  };
};

// MMModemAccessTechnology bits, newest first, with the name a phone shows.
const ACCESS: readonly (readonly [number, string])[] = [
  [1 << 15, "5G"],
  [(1 << 14) | (1 << 16) | (1 << 17), "4G"],
  [1 << 9, "H+"],
  [(1 << 6) | (1 << 7) | (1 << 8), "H"],
  [(1 << 5) | (1 << 10) | (1 << 11) | (1 << 12) | (1 << 13), "3G"],
  [1 << 4, "E"],
  [1 << 3, "G"],
  [(1 << 1) | (1 << 2), "2G"],
];

/** The newest technology among MMModemAccessTechnology `flags`, as "4G"; empty when none is known. */
export const accessOf = (flags: number): string => ACCESS.find(([bits]) => (flags & bits) !== 0)?.[1] ?? "";

/** Whether the modem is on a network, so texts and calls can go out. */
export const isRegistered = (modem: Modem): boolean => modem.state >= ModemState.Registered;

export type Sms = {
  path: string;
  state: SmsState;
  pduType: SmsPduType;
  number: string;
  text: string;
  /** When the network took it in, as an ISO 8601 time; empty for one not sent yet. */
  timestamp: string;
};

export const smsOf = (path: string, properties: Properties): Sms => ({
  path,
  state: number(valueOf(properties, "State")),
  pduType: number(valueOf(properties, "PduType")),
  number: text(valueOf(properties, "Number")),
  text: text(valueOf(properties, "Text")),
  timestamp: text(valueOf(properties, "Timestamp")),
});

/** A text that has come in whole. */
export const isReceived = (sms: Sms): boolean =>
  sms.state === SmsState.Received && (sms.pduType === SmsPduType.Deliver || sms.pduType === SmsPduType.Unknown);

/** Who carries a call, and so takes what is asked of it. */
export enum CallLine {
  /** ModemManager, and the modem's own IMS client or circuit-switched calls. */
  Modem = "modem",
  /** imsd, VoLTE over IMS in userspace (ims.ts). */
  Ims = "ims",
}

export type Call = {
  /** ModemManager's object path, or imsd's call name; unique only with `line`. */
  path: string;
  line: CallLine;
  state: CallState;
  reason: CallStateReason;
  direction: CallDirection;
  number: string;
  /** Whether imsd sends the far end silence; undefined where the line has no mute of its own. */
  muted?: boolean;
  /** Whether imsd writes the call to a file; undefined where the line can't. */
  recording?: boolean;
};

export const callOf = (path: string, properties: Properties): Call => ({
  path,
  line: CallLine.Modem,
  state: number(valueOf(properties, "State")),
  reason: number(valueOf(properties, "StateReason")),
  direction: number(valueOf(properties, "Direction")),
  number: text(valueOf(properties, "Number")),
});

/** A call that is not over. */
export const isLive = (call: Call): boolean => call.state !== CallState.Terminated && call.state !== CallState.Unknown;

/** Whether `call` waits for this phone to answer: it rings in, or comes behind one that is on. */
export const comesIn = ({ state, direction }: Pick<Call, "state" | "direction">): boolean =>
  state === CallState.RingingIn || (state === CallState.Waiting && direction !== CallDirection.Outgoing);

/** The call to show: one that comes in first, then the one that is on, then one on hold. */
export const foremost = (calls: readonly Call[]): Call | undefined => {
  const live = calls.filter(isLive);
  return live.find(comesIn) ?? live.find(({ state }) => state !== CallState.Held) ?? live[0];
};
