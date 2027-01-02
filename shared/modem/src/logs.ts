/**
 * The message and call logs. ModemManager holds a sent text only until it
 * restarts, and the modem's own store holds few, so the apps keep their own
 * history as JSON in the home. Everything here is pure; store.ts reads and
 * writes the files.
 */
import { type Call, CallDirection, CallState, CallStateReason, type Sms } from "./mm";
import { numberKey } from "./numbers";

/** Written by the Messages app alone. */
export const MESSAGES = ".local/share/domicile/messages.json";
/** Texts that came in and that {@link MESSAGES} does not have yet: written by the phone's shell alone. */
export const RECEIVED = ".local/share/domicile/received.json";
export const CALLS = ".local/share/domicile/calls.json";

export enum MessageState {
  Received = "received",
  Sending = "sending",
  Sent = "sent",
  Failed = "failed",
}

export type Message = {
  /** Unique in the log. */
  id: string;
  number: string;
  text: string;
  /** When it came in or went out, as an ISO 8601 time. */
  at: string;
  state: MessageState;
  /** For one that came in: whether it was shown. */
  read: boolean;
};

export type Conversation = {
  key: string;
  /** As the newest message spelled it. */
  number: string;
  messages: readonly Message[];
  unread: number;
};

/**
 * `at` as JavaScript reads it: ModemManager gives the network's zone in
 * hours alone, `+01`, which `Date.parse` rejects.
 */
export const isoTime = (at: string): string => at.replace(/([+-]\d{2})$/, "$1:00");

const byTime = (a: { at: string }, b: { at: string }) => Date.parse(a.at) - Date.parse(b.at);

/** The log's messages by number, the newest conversation first, each oldest message first. */
export const conversations = (log: readonly Message[]): Conversation[] => {
  const grouped = new Map<string, Message[]>();
  for (const message of log) {
    const key = numberKey(message.number);
    grouped.set(key, [...(grouped.get(key) ?? []), { ...message, at: isoTime(message.at) }]);
  }
  return [...grouped.entries()]
    .map(([key, messages]) => {
      const sorted = [...messages].sort(byTime);
      const newest = sorted.at(-1);
      return {
        key,
        number: newest?.number ?? key,
        messages: sorted,
        unread: unreadIn(sorted),
      };
    })
    .sort((a, b) => byTime(b.messages.at(-1) ?? { at: "" }, a.messages.at(-1) ?? { at: "" }));
};

/**
 * The id a received text gets: the same text from the modem twice is one
 * message. The whole text is in it: a text the log takes for a known one is
 * deleted from the modem, and two can come from one number in one second.
 */
const receivedId = (at: string, number: string, text: string): string =>
  `in:${isoTime(at)}:${numberKey(number)}:${text}`;

/** Those of `messages` that `log` does not have, once each. */
export const missingFrom = (log: readonly Message[], messages: readonly Message[]): Message[] => {
  // By content too: a log can hold ids of another form.
  const known = new Set(log.flatMap(({ id, at, number, text }) => [id, receivedId(at, number, text)]));
  return messages.filter(({ id }) => !known.has(id) && known.add(id));
};

/** `received` as unread messages. One with no time of its own came `now`. */
export const messagesOf = (received: readonly Sms[], now: Date): Message[] =>
  received.map(({ timestamp, number, text }) => ({
    id: receivedId(timestamp, number, text),
    number,
    text,
    at: timestamp === "" ? now.toISOString() : isoTime(timestamp),
    state: MessageState.Received,
    read: false,
  }));

/** `log` with the texts that came in added once each, unread. */
export const withReceived = (log: readonly Message[], received: readonly Sms[], now: Date): Message[] => [
  ...log,
  ...missingFrom(log, messagesOf(received, now)),
];

/** How many texts in `log` came in and were not shown. */
export const unreadIn = (log: readonly Message[]): number =>
  log.filter(({ state, read }) => state === MessageState.Received && !read).length;

/** `log` with message `id` changed by `change`. */
export const updated = (log: readonly Message[], id: string, change: Partial<Message>): Message[] =>
  log.map((message) => (message.id === id ? { ...message, ...change } : message));

/** `log` with every text from `key`'s conversation read. */
export const readAll = (log: readonly Message[], key: string): Message[] =>
  log.map((message) =>
    message.state === MessageState.Received && !message.read && numberKey(message.number) === key
      ? { ...message, read: true }
      : message,
  );

/** Messages still "sending" from a run that ended: nothing will finish them. */
export const settled = (log: readonly Message[]): Message[] =>
  log.map((message) => (message.state === MessageState.Sending ? { ...message, state: MessageState.Failed } : message));

export enum CallOutcome {
  Answered = "answered",
  Missed = "missed",
  Declined = "declined",
  /** One that went out and was not answered. */
  Unanswered = "unanswered",
  Failed = "failed",
}

export type CallRecord = {
  id: string;
  number: string;
  incoming: boolean;
  /** When it started ringing or dialling. */
  at: string;
  outcome: CallOutcome;
  /** Seconds talked. */
  seconds: number;
};

/**
 * How a finished call ended. `answeredAt` is when it went active, if it did;
 * `declined` whether this phone hung up on it while it rang.
 */
export const outcomeOf = (call: Call, answeredAt: Date | undefined, declined: boolean): CallOutcome => {
  if (answeredAt !== undefined) {
    return CallOutcome.Answered;
  }
  if (call.reason === CallStateReason.Error || call.reason === CallStateReason.AudioSetupFailed) {
    return CallOutcome.Failed;
  }
  if (call.direction === CallDirection.Incoming) {
    return declined ? CallOutcome.Declined : CallOutcome.Missed;
  }
  return CallOutcome.Unanswered;
};

/** The log entry for a call that went from `startedAt` to `endedAt`. */
export const recordOf = (
  call: Call,
  startedAt: Date,
  answeredAt: Date | undefined,
  endedAt: Date,
  declined: boolean,
): CallRecord => ({
  id: `${call.path}@${startedAt.toISOString()}`,
  number: call.number,
  incoming: call.direction === CallDirection.Incoming,
  at: startedAt.toISOString(),
  outcome: outcomeOf({ ...call, state: CallState.Terminated }, answeredAt, declined),
  seconds: answeredAt === undefined ? 0 : Math.max(0, Math.round((endedAt.getTime() - answeredAt.getTime()) / 1000)),
});

/** A call's length as a clock shows it: "0:07", "12:34", "1:02:03". */
export const duration = (seconds: number): string => {
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
};

/** When something happened, as a list shows it: the time today, the day this week, else the date. */
export const when = (at: string, now: Date): string => {
  const then = new Date(at);
  if (Number.isNaN(then.getTime())) {
    return "";
  }
  const sameDay = then.toDateString() === now.toDateString();
  if (sameDay) {
    return then.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }
  const days = (now.getTime() - then.getTime()) / 86_400_000;
  if (days < 6) {
    return then.toLocaleDateString([], { weekday: "short" });
  }
  return then.toLocaleDateString([], { day: "numeric", month: "short" });
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isMessage = (value: unknown): value is Message =>
  isRecord(value) &&
  typeof value["id"] === "string" &&
  typeof value["number"] === "string" &&
  typeof value["text"] === "string" &&
  typeof value["at"] === "string" &&
  Object.values<unknown>(MessageState).includes(value["state"]) &&
  typeof value["read"] === "boolean";

const isCallRecord = (value: unknown): value is CallRecord =>
  isRecord(value) &&
  typeof value["id"] === "string" &&
  typeof value["number"] === "string" &&
  typeof value["incoming"] === "boolean" &&
  typeof value["at"] === "string" &&
  Object.values<unknown>(CallOutcome).includes(value["outcome"]) &&
  typeof value["seconds"] === "number";

/**
 * A log file's entries that have the right shape; the rest are dropped.
 * Undefined for a file that is no JSON list: writing over it would lose it.
 */
const entries = <T>(json: string, is: (value: unknown) => value is T): T[] | undefined => {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter(is) : undefined;
  } catch {
    return undefined;
  }
};

export const parseMessages = (json: string): Message[] | undefined => entries(json, isMessage);
export const parseCalls = (json: string): CallRecord[] | undefined => entries(json, isCallRecord);
