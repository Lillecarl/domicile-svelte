/**
 * What an app is opened at: the fragment of its page's address, as
 * `messages.js#sms:<number>`. The shell sends an open window another by the
 * same way, which adds an entry to the page's history.
 */

import { on } from "svelte/events";

const EVENT = "popstate";

/**
 * Calls `take` with what the page was opened at, now, and with each request
 * after. The address loses it once read: a page loaded again is not opened at
 * it again. `added`: the request added a history entry, whose state is null,
 * for `take` to use or to go back from. Returns the removal.
 */
export const followRequests = (take: (request: string, added: boolean) => void): (() => void) => {
  const read = (added: boolean) => {
    const request = decodeURIComponent(location.hash.slice(1));
    if (request !== "") {
      history.replaceState(history.state, "", location.pathname);
      take(request, added);
    }
  };
  read(false);
  // Not `hashchange`: the same request twice changes no hash.
  return on(window, EVENT, () => {
    if (history.state === null) {
      read(true);
    }
  });
};
