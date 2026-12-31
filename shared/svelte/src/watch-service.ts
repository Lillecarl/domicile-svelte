import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type DbusMatch, type DbusSignal, ListenedKind, type SystemError } from "@domicile-desktop/sdk/system";

import { Timers } from "./timers";
import { failed } from "./failure";

/**
 * `run` behind a call that never overlaps it: a call while it runs asks for
 * one more run after it, however many calls came meanwhile. A run that
 * throws goes to `failed` and does not stop later runs.
 */
export const rerun = (run: () => Promise<void>, failed: (error: unknown) => void): (() => void) => {
  let running = false;
  let again = false;
  const go = async () => {
    running = true;
    try {
      do {
        again = false;
        try {
          await run();
        } catch (error) {
          failed(error);
        }
      } while (again);
    } finally {
      running = false;
    }
  };
  return () => {
    if (running) {
      again = true;
    } else {
      void go();
    }
  };
};

/** Signals of one more service that can change a watched value. */
export type AlsoWatched = Readonly<Pick<DbusMatch, "path" | "interface" | "member">> & { readonly sender: string };

export interface ServiceWatch<V> {
  readonly dbus: Pick<Dbus, "match">;
  /** The well-known name whose every signal can change the value. */
  readonly sender: string;
  /** Only this interface's signals, for a service whose others are many. */
  readonly interface?: string;
  /**
   * More signals that can change the value, each listened to apart. A
   * refusal of one goes to no `onRefused`: the value can still be read, and
   * the match is asked again in `retryMs`.
   */
  readonly also?: readonly AlsoWatched[];
  readonly bus?: Bus;
  /** Whether `signal` can change the value, which was `last`. Without it every signal can. */
  readonly relevant?: (signal: DbusSignal, last: V | undefined) => boolean;
  /**
   * Calls back when the value may have changed with no signal, as when the
   * page is shown again. It is read only where `again` waits to.
   */
  readonly nudged?: (nudge: () => void) => () => void;
  /** Reads the whole value. Signals come in bursts; reads never overlap. */
  readonly read: () => Promise<V>;
  readonly onValue: (value: V) => void;
  /** The match was refused, as on a locked desk, or the service is gone. */
  readonly onRefused?: (error: SystemError) => void;
  /**
   * Whether to read again in `retryMs` with no signal: after a failed read, or
   * while the value can change with nothing to say so. A number is how many
   * ms to wait in place of `retryMs`.
   */
  readonly again?: (value: V) => boolean | number;
  /** Owner tag for logs. */
  readonly tag: string;
  readonly retryMs?: number;
}

export const RETRY_MS = 3000;

/**
 * Reads a D-Bus service's value now and after each of its signals, and
 * returns a function that stops. A refused or ended watch listens again
 * after `retryMs`: a watcher that gave up would show nothing until the
 * shell restarts.
 */
export const watchService = <V>({
  dbus,
  sender,
  interface: only,
  also = [],
  bus = Bus.System,
  relevant,
  nudged,
  read,
  onValue,
  onRefused,
  again,
  tag,
  retryMs = RETRY_MS,
}: ServiceWatch<V>): (() => void) => {
  let stopped = false;
  const stops = new Set<() => void>();
  const timers = new Timers();
  const retry = timers.slot();
  let last: V | undefined;
  const report = failed(`[${tag}]`);
  const reread: () => void = rerun(async () => {
    if (stopped) {
      return;
    }
    const value = await read();
    if (stopped) {
      return;
    }
    last = value;
    onValue(value);
    const wait = again?.(value) ?? false;
    if (wait !== false && !retry.pending) {
      retry.start(wait === true ? retryMs : wait, reread);
    }
  }, report);
  const listen = async (match: AlsoWatched, refused: ((error: SystemError) => void) | undefined): Promise<void> => {
    const matched = await dbus.match({ bus, ...match });
    await matched.match({
      Err: async (error) => {
        if (!stopped) {
          refused?.(error);
        }
      },
      Ok: async (listening) => {
        stops.add(listening.stop);
        if (stopped) {
          listening.stop();
          return;
        }
        const reader = listening.items.getReader();
        reread();
        for (let next = await reader.read(); !next.done && !stopped; next = await reader.read()) {
          const { value: heard } = next;
          if (
            heard.kind === ListenedKind.Missed ||
            (heard.kind === ListenedKind.Heard && (relevant === undefined || relevant(heard.item, last)))
          ) {
            reread();
          }
        }
        stops.delete(listening.stop);
      },
    });
  };
  const keepListening = async (match: AlsoWatched, refused?: (error: SystemError) => void) => {
    while (!stopped) {
      await listen(match, refused).catch(report);
      if (!stopped) {
        await timers.sleep(retryMs);
      }
    }
  };
  void keepListening(only === undefined ? { sender } : { sender, interface: only }, onRefused);
  for (const match of also) {
    void keepListening(match);
  }
  const stopNudges = nudged?.(() => {
    if (last !== undefined && (again?.(last) ?? false) !== false) reread();
  });
  return () => {
    stopped = true;
    stopNudges?.();
    timers.end();
    for (const stop of stops) {
      stop();
    }
  };
};
