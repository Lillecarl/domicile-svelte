import type { Watch } from "./listen.svelte";

/**
 * One `watch` for everybody who listens: it starts with the first listener and
 * stops with the last. A later listener gets the last value at once.
 */
export const sharedWatch = <Value>(watch: Watch<Value>): Watch<Value> => {
  const listeners = new Set<{ readonly on: (value: Value) => void }>();
  let last: { readonly value: Value } | undefined;
  let stop: (() => void) | undefined;
  return (on) => {
    const listener = { on };
    listeners.add(listener);
    if (stop !== undefined) {
      if (last !== undefined) on(last.value);
    } else {
      stop = watch((value) => {
        last = { value };
        for (const each of [...listeners]) each.on(value);
      });
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stop?.();
        stop = undefined;
        last = undefined;
      }
    };
  };
};
