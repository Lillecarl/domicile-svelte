// The texts that come in while Messages is closed. The modem holds few and
// forgets them, so they move into a file of the shell's own, which Messages
// reads into its log. Each file has one writer, so neither loses what the
// other wrote. A locked desk reads no text and writes no file: what comes then
// stays on the modem until the unlock.

import type { Domicile } from "@domicile-desktop/sdk/shell";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import {
  deleteText,
  isReceived,
  loadMessages,
  loadReceived,
  missingFrom,
  type ModemSnapshot,
  saveReceived,
  unreadIn,
  watchMessages,
  withReceived,
} from "@domicile-svelte/modem";
import { failed, InOrder, whileUnlocked } from "@domicile-svelte/svelte";

export type TextStore = {
  /** Takes the texts as the modem has them now. */
  read: (snapshot: ModemSnapshot) => void;
  /** How many texts came in and were not shown in Messages. */
  readonly unread: number;
};

/** Keeps the texts that come in for Messages, and counts the unread. */
export const textStore = (domicile: Pick<Domicile, "dbus" | "files" | "session">): TextStore => {
  let unread = $state(0);
  const turns = new InOrder();
  const fail = failed("[phone] the texts");

  // What the modem had last, until it is in the file.
  let waiting: ModemSnapshot | undefined;

  const keep = async (): Promise<void> => {
    const snapshot = waiting;
    const [log, kept] = await Promise.all([loadMessages(domicile.files), loadReceived(domicile.files)]);
    const refused = [log, kept].find((each) => each.isErr());
    if (refused !== undefined) {
      // Nothing is written or deleted on a guess: the texts are where they
      // were, and the next change to the log or the modem reads again.
      refused.match({
        Ok: () => undefined,
        Err: (error) => {
          if (error.kind !== SystemErrorKind.Locked) fail(error);
        },
      });
      return;
    }
    const shown = log.unwrapOr([]);
    const before = kept.unwrapOr([]);
    const received = (snapshot?.texts ?? []).filter(isReceived);
    const now = missingFrom(shown, withReceived(before, received, new Date()));
    unread = unreadIn(shown) + unreadIn(now);
    if (now.length !== before.length || now.some(({ id }, index) => id !== before[index]?.id)) {
      const saved = await saveReceived(domicile.files, now);
      if (saved.isErr()) {
        saved.match({ Ok: () => undefined, Err: fail });
        return;
      }
    }
    if (waiting === snapshot) {
      waiting = undefined;
    }
    const modem = snapshot?.modem;
    if (modem !== undefined) {
      // Messages deletes the same ones while it is open, so a refusal is no news.
      await Promise.all(received.map(({ path }) => deleteText(domicile.dbus, modem.path, path)));
    }
  };
  const turn = () => void turns.run(keep).catch(fail);

  const watchLog = whileUnlocked<undefined>(domicile.session, (on) =>
    watchMessages(domicile.files, () => on(undefined)),
  );
  $effect(() => watchLog(turn));

  return {
    read: (snapshot) => {
      waiting = snapshot;
      turn();
    },
    get unread() {
      return unread;
    },
  };
};
