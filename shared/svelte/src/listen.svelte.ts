import type { Result } from "@cprussin/option-result";
import type { Listening } from "@domicile-desktop/sdk/system";
import { createSubscriber } from "svelte/reactivity";
import { failed } from "./failure";

/** Calls `onValue` now and on each change, and returns a function that stops. */
export type Watch<Value> = (onValue: (value: Value) => void) => () => void;

/**
 * The latest value `watch` gave, `undefined` before the first.
 *
 * The domicile system libraries (`soundServer(domicile).watch`, ...) all have
 * this shape. The watch runs while an effect reads `current`.
 */
export const listen = <Value>(watch: Watch<Value>): { readonly current: Value | undefined } => {
  let latest = $state<Value | undefined>();
  const subscribe = createSubscriber(() =>
    watch((value) => {
      latest = value;
    }),
  );
  return {
    get current() {
      subscribe();
      return latest;
    },
  };
};

/**
 * A {@link Watch} over a desktop call that answers with a stream, such as
 * `keyboard.keymaps`. A failure to start or a broken stream is logged, and the
 * value stays at the last one heard. After the stop it tells nothing, not even
 * what a call that was still starting then answers.
 */
export const fromListening =
  <Value, Failure extends NonNullable<unknown>>(
    start: () => Promise<Result<Listening<Value>, Failure>>,
    what: string,
  ): Watch<Value> =>
  (onValue) => {
    const fail = failed(`could not watch ${what}`);
    let stopped = false;
    const started = start().then((result) =>
      result.match<Listening<Value> | undefined>({
        Err: (error) => {
          fail(error);
          return undefined;
        },
        Ok: (listening) => {
          eachOf(listening.items, (item) => {
            if (!stopped) {
              onValue(item);
            }
          }).catch(fail);
          return listening;
        },
      }),
    );
    return () => {
      stopped = true;
      started.then((listening) => listening?.stop()).catch(fail);
    };
  };

const eachOf = async <T>(items: ReadableStream<T>, each: (item: T) => void): Promise<void> => {
  for await (const item of items) {
    each(item);
  }
};
