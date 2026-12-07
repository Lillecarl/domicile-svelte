/**
 * ModemManager's objects as values: its numbers named, and its D-Bus
 * properties read into records. Everything here is pure; client.ts talks.
 */

export const SERVICE = "org.freedesktop.ModemManager1";
export const ROOT = "/org/freedesktop/ModemManager1";
export const MODEM = `${SERVICE}.Modem`;
export const MODEM_3GPP = `${SERVICE}.Modem.Modem3gpp`;
export const MESSAGING = `${SERVICE}.Modem.Messaging`;
export const VOICE = `${SERVICE}.Modem.Voice`;
export const SMS = `${SERVICE}.Sms`;
export const CALL = `${SERVICE}.Call`;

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
  ownNumbers: readonly string[];
  messaging: boolean;
  voice: boolean;
  /** Only emergency calls go through, as while not registered. */
  emergencyOnly: boolean;
};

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
  return {
    path,
    state: number(valueOf(modem, "State"), ModemState.Unknown),
    signal: Array.isArray(quality) ? number(quality[0]) : 0,
    operator: text(valueOf(ifaces[MODEM_3GPP], "OperatorName")),
    ownNumbers: Array.isArray(ownNumbers) ? ownNumbers.filter((each) => typeof each === "string") : [],
    messaging: ifaces[MESSAGING] !== undefined,
    voice: ifaces[VOICE] !== undefined,
    emergencyOnly: valueOf(ifaces[VOICE], "EmergencyOnly") === true,
  };
};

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

export type Call = {
  path: string;
  state: CallState;
  reason: CallStateReason;
  direction: CallDirection;
  number: string;
};

export const callOf = (path: string, properties: Properties): Call => ({
  path,
  state: number(valueOf(properties, "State")),
  reason: number(valueOf(properties, "StateReason")),
  direction: number(valueOf(properties, "Direction")),
  number: text(valueOf(properties, "Number")),
});

/** A call that is not over. */
export const isLive = (call: Call): boolean => call.state !== CallState.Terminated && call.state !== CallState.Unknown;
