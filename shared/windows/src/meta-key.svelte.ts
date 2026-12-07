import type { Keyboard } from "@domicile-desktop/sdk/desktop/keyboard";
import { WEBVIEW_GUEST_KEYDOWN_EVENT, WEBVIEW_GUEST_KEYUP_EVENT } from "@domicile-desktop/sdk/webview-element";

/** Where the shell hears whether Meta is held. */
export type MetaSources = {
  document: EventTarget;
  window: EventTarget;
  keyboard: Pick<Keyboard, "modifiers"> & {
    on: (type: "modifierschange", listener: () => void) => () => void;
  };
};

const KINDS = ["keydown", "keyup", WEBVIEW_GUEST_KEYDOWN_EVENT, WEBVIEW_GUEST_KEYUP_EVENT, "pointermove"];

/**
 * Calls `set` each time Meta is pressed or let go, until the returned stop
 * runs. The page hears its own keys, and a browser page's as guest events. A
 * native window's keys never reach the page: the seat's modifiers say those.
 * A move without Meta sets it right after a release neither said.
 */
export const followMeta = (sources: MetaSources, set: (held: boolean) => void): (() => void) => {
  const follow = (event: Event) => {
    if ("metaKey" in event && typeof event.metaKey === "boolean") {
      set(event.metaKey);
    }
  };
  const letGo = () => set(false);
  for (const kind of KINDS) {
    sources.document.addEventListener(kind, follow, true);
  }
  sources.window.addEventListener("blur", letGo);
  const stopSeat = sources.keyboard.on("modifierschange", () => set(sources.keyboard.modifiers?.meta ?? false));
  return () => {
    for (const kind of KINDS) {
      sources.document.removeEventListener(kind, follow, true);
    }
    sources.window.removeEventListener("blur", letGo);
    stopSeat();
  };
};

/** Whether Meta is held; see `followMeta`. Construct while a component starts: it listens with an effect. */
export class MetaKey {
  held = $state(false);

  constructor(keyboard: MetaSources["keyboard"]) {
    $effect(() => followMeta({ document, window, keyboard }, (held) => (this.held = held)));
  }
}
