/**
 * One ID document read: find the CAN on a photo of the card's front, then
 * open the chip with it while the card lies on the reader.
 */
import { type Document, type Emrtd, Refusal } from "./emrtd";

export type IdOutcome =
  | { kind: "read"; document: Document }
  /** The photo shows no CAN: take another. */
  | { kind: "no-can" }
  | { kind: "failed"; problem: string }
  | { kind: "stopped" };

export type IdHooks = {
  /** Whether the read should end now: checked after every call. */
  stopped: () => boolean;
  /** The photo gave these candidates; the plugin now waits for the card. */
  found: (cans: readonly string[]) => void;
};

export const identify = async (emrtd: Emrtd, photo: Uint8Array, hooks: IdHooks): Promise<IdOutcome> => {
  const found = await emrtd.findCan(photo);
  if (hooks.stopped()) return { kind: "stopped" };
  if (found.isErr()) {
    return {
      kind: "failed",
      problem: found.match({ Ok: () => "", Err: (error) => `The photo can't be read: ${error}` }),
    };
  }
  const cans = found.unwrapOr([]);
  if (cans.length === 0) return { kind: "no-can" };
  hooks.found(cans);
  return readWith(emrtd, cans, hooks);
};

/** A CAN as typed: six digits, spaces ignored; undefined for anything else. */
export const canOf = (typed: string): string | undefined => {
  const can = typed.replaceAll(/\s/g, "");
  return /^\d{6}$/.test(can) ? can : undefined;
};

/** Wait for the card and open its chip with `cans`, found on a photo or typed. */
export const readWith = async (
  emrtd: Emrtd,
  cans: readonly string[],
  hooks: Pick<IdHooks, "stopped">,
): Promise<IdOutcome> => {
  const read = await emrtd.readDocument(cans);
  if (hooks.stopped()) return { kind: "stopped" };
  return read.match<IdOutcome>({
    Ok: (document) => ({ kind: "read", document }),
    Err: ({ refusal, message }) => {
      switch (refusal) {
        case Refusal.WrongCan:
          return {
            kind: "failed",
            problem: `The chip refused ${cans.join(", ")}. Check the CAN on the card's front and try again.`,
          };
        case Refusal.NoCard:
          return {
            kind: "failed",
            problem: "No card came to the reader. Try again, and hold the card still on the back of the phone.",
          };
        case Refusal.Failed:
          return { kind: "failed", problem: `The chip can't be read: ${message}` };
      }
    },
  });
};
