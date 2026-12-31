// The calls that the Phone app cannot log: those that end on the locked
// phone, and those that end with no Phone window. A locked desk starts no app
// and writes no file, so their entries wait here for the unlock.

import type { Domicile } from "@domicile-desktop/sdk/shell";
import {
  appendCalls,
  type Call,
  type CallRecord,
  follow,
  type Following,
  hungUp,
  parseCalls,
  readLine,
  forgetEnded,
} from "@domicile-svelte/modem";
import { failed, InOrder } from "@domicile-svelte/svelte";

/** Where entries wait: across a restart of the shell too. */
export const UNLOGGED = "phone.unloggedCalls";

export type CallLog = {
  /** Takes the calls as the modem has them now. */
  read: (calls: readonly Call[]) => void;
  /** The lock screen hangs up on `call`: one that still rings is declined, not missed. */
  hungUp: (call: Call) => void;
};

/** Keeps the call log for the Phone app where it cannot. */
export const callLog = (
  domicile: Pick<Domicile, "dbus" | "files" | "session">,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  phoneOpen: () => boolean,
): CallLog => {
  let following: Following = new Map();
  const writes = new InOrder();
  const fail = failed("[phone] the call log");
  const waiting = (): CallRecord[] => parseCalls(storage.getItem(UNLOGGED) ?? "[]") ?? [];
  const keep = (records: readonly CallRecord[]) =>
    records.length === 0 ? storage.removeItem(UNLOGGED) : storage.setItem(UNLOGGED, JSON.stringify(records));

  const write = async (): Promise<void> => {
    const records = waiting();
    if (domicile.session.locked !== false || records.length === 0) {
      return;
    }
    const written = new Set(records.map(({ id }) => id));
    (await appendCalls(domicile.files, records)).match({
      // A call may have ended meanwhile.
      Ok: () => keep(waiting().filter(({ id }) => !written.has(id))),
      Err: fail,
    });
    await (
      await readLine(domicile.dbus)
    ).match({
      Ok: async ({ modem, calls }) => {
        if (modem !== undefined) await forgetEnded(domicile.dbus, modem.path, calls);
      },
      Err: async (error) => fail(error),
    });
  };
  const flush = () => void writes.run(write).catch(fail);

  $effect(() => {
    flush();
    return domicile.session.on("lockchange", flush);
  });

  return {
    read: (calls) => {
      const step = follow(following, calls, new Date());
      following = step.following;
      if (step.ended.length > 0 && (domicile.session.locked !== false || !phoneOpen())) {
        keep([...waiting(), ...step.ended.map(({ record }) => record)]);
        flush();
      }
    },
    hungUp: (call) => {
      following = hungUp(following, call);
    },
  };
};
