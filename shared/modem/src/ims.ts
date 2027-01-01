/**
 * imsd's calls as values: imsd (net.catcrafts.IMS1 on the system bus) makes
 * VoLTE calls over IMS in userspace, in place of the modem's IMS client.
 * Everything here is pure; client.ts talks.
 */
import { type Call, CallDirection, CallLine, CallState, CallStateReason, type Properties, valueOf } from "./mm";

export const IMS_SERVICE = "net.catcrafts.IMS1";
export const IMS_PATH = "/net/catcrafts/IMS1";
export const IMS = "net.catcrafts.IMS1";

/** imsd's states, numbered as ModemManager numbers them; imsd's own dialerd maps them the same way. */
const STATES: Readonly<Record<string, CallState>> = {
  dialing: CallState.Dialing,
  ringing: CallState.RingingOut,
  alerting: CallState.RingingOut,
  incoming: CallState.RingingIn,
  waiting: CallState.Waiting,
  active: CallState.Active,
  held: CallState.Held,
  terminated: CallState.Terminated,
};

const REASONS: Readonly<Record<string, CallStateReason>> = {
  outgoing: CallStateReason.OutgoingStarted,
  incoming: CallStateReason.IncomingNew,
  accepted: CallStateReason.Accepted,
  "local-hangup": CallStateReason.Terminated,
  "remote-hangup": CallStateReason.Terminated,
  "refused-or-busy": CallStateReason.RefusedOrBusy,
  error: CallStateReason.Error,
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** `name` if the call has it: an older imsd does not, and offers no such switch. */
const flag = <Name extends string>(properties: Properties, name: Name): { [name in Name]?: boolean } => {
  const value = valueOf(properties, name);
  return typeof value === "boolean" ? ({ [name]: value } as { [name in Name]: boolean }) : {};
};

const isRecord = (value: unknown): value is Properties =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A call as GetCalls and CallAdded describe it; undefined without its name. */
export const imsCallOf = (properties: Properties): Call | undefined => {
  const uni = text(valueOf(properties, "uni"));
  if (uni === "") {
    return undefined;
  }
  return {
    path: uni,
    line: CallLine.Ims,
    state: STATES[text(valueOf(properties, "state"))] ?? CallState.Unknown,
    reason: REASONS[text(valueOf(properties, "reason"))] ?? CallStateReason.Unknown,
    direction: text(valueOf(properties, "direction")) === "incoming" ? CallDirection.Incoming : CallDirection.Outgoing,
    number: text(valueOf(properties, "number")),
    ...flag(properties, "muted"),
    ...flag(properties, "recording"),
  };
};

/** GetCalls' answer, an `aa{sv}`, as calls. */
export const imsCallsOf = (body: readonly unknown[]): Call[] => {
  const [list] = body;
  return Array.isArray(list)
    ? list.filter(isRecord).flatMap((each) => {
        const call = imsCallOf(each);
        return call === undefined ? [] : [call];
      })
    : [];
};

/** Whether GetStatus' answer says imsd is registered with the network's IMS. */
export const imsRegisteredOf = (body: readonly unknown[]): boolean => {
  const [status] = body;
  return isRecord(status) && valueOf(status, "registered") === true;
};

/**
 * Numbers every network takes as emergency calls (3GPP TS 22.101 10.1.1).
 * They go to ModemManager, never to imsd: the modem places them without a
 * SIM or a registration. Nobody has tried either path on fp4.
 */
const EMERGENCY = new Set(["112", "911"]);

export const isEmergency = (number: string): boolean => EMERGENCY.has(number.replace(/[\s\-()]/g, ""));
