/**
 * A SIM that asks for its PIN, or for its PUK after three wrong ones: what
 * ModemManager's modem says of it, and the steps in which a person answers.
 * Everything here is pure; client.ts talks.
 */
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

export enum SimCode {
  Pin = "pin",
  Puk = "puk",
}

/** What the SIM at D-Bus path `sim` asks for. */
export type SimAsk = {
  sim: string;
  code: SimCode;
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

/** What the field takes now. */
export enum SimStep {
  Pin = "pin",
  Puk = "puk",
  /** After the PUK, which sets another PIN. */
  NewPin = "new-pin",
  RepeatPin = "repeat-pin",
}

/** What was typed so far, and what was wrong with the last of it. */
export type SimEntry = { puk?: string; fresh?: string; problem?: string };

/** What goes to the SIM: its PIN, or the PUK with the PIN to set. */
export type SimAnswer = { puk?: string; pin: string };

export const simStepOf = ({ code }: SimAsk, { puk, fresh }: SimEntry): SimStep => {
  if (code === SimCode.Pin) {
    return SimStep.Pin;
  }
  if (puk === undefined) {
    return SimStep.Puk;
  }
  return fresh === undefined ? SimStep.NewPin : SimStep.RepeatPin;
};

// Lengths of 3GPP TS 31.101; a try on another length would be lost.
const PIN = /^\d{4,8}$/;
const PUK = /^\d{8}$/;
const PIN_LENGTH = "A PIN has 4 to 8 digits";

/** `entry` once `digits` were entered, and the answer for the SIM once it is whole. */
export const simEntered = (ask: SimAsk, entry: SimEntry, digits: string): { entry: SimEntry; answer?: SimAnswer } => {
  const { puk, fresh } = entry;
  switch (simStepOf(ask, entry)) {
    case SimStep.Pin:
      return PIN.test(digits) ? { entry: {}, answer: { pin: digits } } : { entry: { problem: PIN_LENGTH } };
    case SimStep.Puk:
      return { entry: PUK.test(digits) ? { puk: digits } : { problem: "A PUK has 8 digits" } };
    case SimStep.NewPin:
      return {
        entry: {
          ...(puk !== undefined && { puk }),
          ...(PIN.test(digits) ? { fresh: digits } : { problem: PIN_LENGTH }),
        },
      };
    case SimStep.RepeatPin:
      return puk !== undefined && digits === fresh
        ? { entry: {}, answer: { puk, pin: digits } }
        : { entry: { ...(puk !== undefined && { puk }), problem: "The PINs are not the same" } };
  }
};

const ERROR = "org.freedesktop.ModemManager1.Error.MobileEquipment";

/** Why the SIM did not open. The PIN that blocks it is wrong too, and comes back as a call for the PUK. */
export const simProblemOf = ({ code }: SimAsk, error: SystemError): string => {
  const wrong =
    error.kind === SystemErrorKind.Dbus &&
    (error.message.startsWith(`${ERROR}.IncorrectPassword`) ||
      (code === SimCode.Pin && error.message.startsWith(`${ERROR}.SimPuk`)));
  if (!wrong) {
    return "Couldn't unlock the SIM";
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
