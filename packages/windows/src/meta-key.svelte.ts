import { WEBVIEW_GUEST_KEYDOWN_EVENT, WEBVIEW_GUEST_KEYUP_EVENT } from "@domicile-desktop/sdk/webview-element";

/**
 * Whether Meta is held. The page sees every key, whichever window has the
 * keyboard; a browser page's come as guest events. A move without Meta sets
 * it right after a release the page did not see. Construct while a component
 * starts: it listens with an effect.
 */
export class MetaKey {
  held = $state(false);

  constructor() {
    $effect(() => {
      const follow = (event: Event) => {
        if (event instanceof KeyboardEvent || event instanceof PointerEvent) {
          this.held = event.metaKey;
        }
      };
      const letGo = () => (this.held = false);
      const kinds = ["keydown", "keyup", WEBVIEW_GUEST_KEYDOWN_EVENT, WEBVIEW_GUEST_KEYUP_EVENT, "pointermove"];
      for (const kind of kinds) {
        document.addEventListener(kind, follow, true);
      }
      window.addEventListener("blur", letGo);
      return () => {
        for (const kind of kinds) {
          document.removeEventListener(kind, follow, true);
        }
        window.removeEventListener("blur", letGo);
      };
    });
  }
}
