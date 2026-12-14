import { untrack } from "svelte";

import { type Owing, paid } from "./owing";

/**
 * Pays what `read()` owes once the DOM shows the state that owes it: drops
 * the effects from the state first, so a fold during `pay` owes anew, then
 * runs them. Call while a component starts.
 */
export const payOwed = <S extends Owing<unknown>>(
  read: () => S,
  write: (state: S) => void,
  pay: (owed: S["owed"]) => void,
): void => {
  $effect(() => {
    const { owed } = read();
    if (owed.length === 0) {
      return;
    }
    untrack(() => {
      write(paid(read(), owed.length));
      pay(owed);
    });
  });
};
