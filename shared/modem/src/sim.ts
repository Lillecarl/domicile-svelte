/**
 * A SIM that asks for its PIN, or for its PUK after three wrong ones, and an
 * open one whose PIN a person changes: what ModemManager's modem says of it,
 * and the steps in which a person answers. Everything here is pure; client.ts
 * talks.
 */
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

export enum SimCode {
  Pin = "pin",
  Puk = "puk",
}

/** What a person does with the PIN of an open SIM. */
export enum SimChange {
  TurnOn = "turn-on",
  TurnOff = "turn-off",
  /** Another PIN for the one in use. */
  Another = "another",
}

/** The code that the SIM at D-Bus path `sim` needs now. */
export type SimAsk = {
  sim: string;
  code: SimCode;
  /** What the code is for; undefined while the SIM asks by itself and stays shut without it. */
  change?: SimChange;
  /** Tries before it blocks; undefined while the modem does not tell. */
  left: number | undefined;
};

/** MMModemLock's two that a person answers. PIN2 locks nothing that a phone needs, and the others are an operator's. */
const LOCKS: Readonly<Record<number, SimCode>> = { 2: SimCode.Pin, 4: SimCode.Puk };

const leftOf = (retries: unknown, lock: number): number | undefined => {
  const left: unknown =
    typeof retries === "object" && retries !== null ? Reflect.get(retries, String(lock)) : undefined;
  return typeof left === "number" ? left : undefined;
};

/**
 * What the modem's `UnlockRequired`, `UnlockRetries` and `Sim` ask for. Not its
 * State: that says Locked for some time after a right PIN.
 */
export const simAskOf = (lock: unknown, retries: unknown, sim: unknown): SimAsk | undefined => {
  const code = typeof lock === "number" ? LOCKS[lock] : undefined;
  return code === undefined || typeof lock !== "number" || typeof sim !== "string" || sim === "/"
    ? undefined
    : { sim, code, left: leftOf(retries, lock) };
};

/** An open SIM: whether it asks for its PIN when the phone starts. */
export type SimLock = {
  sim: string;
  on: boolean;
  /** Tries before it blocks; undefined while the modem does not tell. */
  left: number | undefined;
};

// MMModemLock of a SIM that is open: none, or PIN2's own two.
const OPEN: readonly unknown[] = [1, 3, 5];
/** MMModemLock's SimPin, the key of the PIN's tries. */
const PIN_LOCK = 2;
/** MM_MODEM_3GPP_FACILITY_SIM. */
const PIN_ON = 1;

/** The modem's `UnlockRequired`, `UnlockRetries` and `Sim`, with its `EnabledFacilityLocks`; undefined unless open. */
export const simLockOf = (lock: unknown, retries: unknown, sim: unknown, facilities: unknown): SimLock | undefined =>
  !OPEN.includes(lock) || typeof sim !== "string" || sim === "/" || typeof facilities !== "number"
    ? undefined
    : { sim, on: (facilities & PIN_ON) !== 0, left: leftOf(retries, PIN_LOCK) };

/** The PIN, asked for to make `change`. */
export const simChangeAsk = ({ sim, left }: SimLock, change: SimChange): SimAsk => ({
  sim,
  code: SimCode.Pin,
  change,
  left,
});

/** What the field takes now. */
export enum SimStep {
  Pin = "pin",
  Puk = "puk",
  /** After a code that sets another PIN. */
  NewPin = "new-pin",
  RepeatPin = "repeat-pin",
}

/** What was typed so far, and what was wrong with the last of it. */
export type SimEntry = { code?: string; fresh?: string; problem?: string };

/** What goes to the SIM: the code it asked for, and the PIN to set if that comes with it. */
export type SimAnswer = { code: string; fresh?: string };

/** Whether another PIN is set after the code. */
const setsPin = ({ code, change }: SimAsk): boolean => code === SimCode.Puk || change === SimChange.Another;

export const simStepOf = (ask: SimAsk, { code, fresh }: SimEntry): SimStep => {
  if (code === undefined) {
    return ask.code === SimCode.Pin ? SimStep.Pin : SimStep.Puk;
  }
  return fresh === undefined ? SimStep.NewPin : SimStep.RepeatPin;
};

// Lengths of 3GPP TS 31.101; a try on another length would be lost.
const PIN = /^\d{4,8}$/;
const PUK = /^\d{8}$/;
const PIN_LENGTH = "A PIN has 4 to 8 digits";

/** `entry` once `digits` were entered, and the answer for the SIM once it is whole. */
export const simEntered = (ask: SimAsk, entry: SimEntry, digits: string): { entry: SimEntry; answer?: SimAnswer } => {
  const { code, fresh } = entry;
  if (code === undefined) {
    if (!(ask.code === SimCode.Pin ? PIN : PUK).test(digits)) {
      return { entry: { problem: ask.code === SimCode.Pin ? PIN_LENGTH : "A PUK has 8 digits" } };
    }
    return setsPin(ask) ? { entry: { code: digits } } : { entry: {}, answer: { code: digits } };
  }
  if (fresh === undefined) {
    return { entry: { code, ...(PIN.test(digits) ? { fresh: digits } : { problem: PIN_LENGTH }) } };
  }
  return digits === fresh
    ? { entry: {}, answer: { code, fresh } }
    : { entry: { code, problem: "The PINs are not the same" } };
};

const ERROR = "org.freedesktop.ModemManager1.Error.MobileEquipment";

const REFUSED: Record<SimChange, string> = {
  [SimChange.TurnOn]: "Couldn't turn the SIM's PIN on",
  [SimChange.TurnOff]: "Couldn't turn the SIM's PIN off",
  [SimChange.Another]: "Couldn't change the SIM's PIN",
};

/** Why the SIM did not take it. The PIN that blocks it is wrong too, and comes back as a call for the PUK. */
export const simProblemOf = ({ code, change }: SimAsk, error: SystemError): string => {
  const wrong =
    error.kind === SystemErrorKind.Dbus &&
    (error.message.startsWith(`${ERROR}.IncorrectPassword`) ||
      (code === SimCode.Pin && error.message.startsWith(`${ERROR}.SimPuk`)));
  if (!wrong) {
    return change === undefined ? "Couldn't unlock the SIM" : REFUSED[change];
  }
  return code === SimCode.Pin ? "Wrong PIN" : "Wrong PUK";
};

/** The tries that are left, in words; empty while the modem does not tell. */
export const simTriesOf = ({ code, left }: SimAsk): string => {
  if (left === undefined) {
    return "";
  }
  if (left > 1) {
    return `${left} tries left`;
  }
  return code === SimCode.Pin
    ? "Last try. After that the SIM asks for its PUK."
    : "Last try. After that the SIM never works again.";
};
