/**
 * One scan: take the reader from Android, wait for a card, read it, give
 * the reader back. The reader is held only while a scan runs.
 */
import { None } from "@cprussin/option-result";
import { failed } from "@domicile-svelte/svelte";

import { type Card, readCard } from "./card";
import type { Reader, Tag } from "./reader";

/** One Poll's wait: a stop takes effect within it. */
export const POLL_SECONDS = 2;
/** A scan with no card gives up after this. */
export const SCAN_SECONDS = 30;

export type Outcome =
  { kind: "done"; tag: Tag; card: Card } | { kind: "failed"; problem: string } | { kind: "stopped" };

export type ScanHooks = {
  /** Whether the scan should end now: checked after every wait. */
  stopped: () => boolean;
  /** A card came; reading it starts. */
  found: (tag: Tag) => void;
};

const scanHeld = async (reader: Reader, hooks: ScanHooks): Promise<Outcome> => {
  for (let waited = 0; waited < SCAN_SECONDS; waited += POLL_SECONDS) {
    const polled = await reader.poll(POLL_SECONDS);
    if (hooks.stopped()) return { kind: "stopped" };
    if (polled.isErr()) {
      return {
        kind: "failed",
        problem: polled.match({ Ok: () => "", Err: (error) => `The reader stopped: ${error}` }),
      };
    }
    const tag = polled.unwrapOr(None<Tag>()).match<Tag | undefined>({ Some: (each) => each, None: () => undefined });
    if (tag === undefined) continue;
    hooks.found(tag);
    const card = await readCard(reader.transceive);
    if (hooks.stopped()) return { kind: "stopped" };
    return card.match<Outcome>({
      Ok: (read) => ({ kind: "done", tag, card: read }),
      Err: (error) => ({
        kind: "failed",
        problem: `The card left before it was read (${error}). Hold it still and scan again.`,
      }),
    });
  }
  return { kind: "failed", problem: `No card in ${SCAN_SECONDS} seconds.` };
};

export const scan = async (reader: Reader, hooks: ScanHooks): Promise<Outcome> => {
  const acquired = await reader.acquire();
  if (acquired.isErr()) {
    return {
      kind: "failed",
      problem: acquired.match({ Ok: () => "", Err: (error) => `The reader can't be opened: ${error}` }),
    };
  }
  try {
    return await scanHeld(reader, hooks);
  } finally {
    // Android gets the reader back whatever ended the scan.
    (await reader.release()).match({ Ok: () => undefined, Err: failed("[nfc] the reader was not released") });
  }
};
