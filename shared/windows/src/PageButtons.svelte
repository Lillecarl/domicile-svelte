<!-- Back, Forward, and Reload or Stop. -->
<script lang="ts">
  import { WEBVIEW_HISTORY_CHANGE_EVENT } from "@domicile-desktop/sdk/webview-element";
  import type { Entry } from "@domicile-svelte/menu";
  import { type DeskPoint, bottomLeftOf, rectOf } from "@domicile-svelte/svelte";
  import { mdArrowLeft, mdArrowRight, mdClose, mdRefresh } from "@domicile-svelte/theme/glyphs";

  import { historyMenu } from "./history";

  const {
    view,
    loading,
    onmenu,
  }: {
    view: HTMLWebViewElement;
    loading: boolean;
    onmenu: (entries: Entry[], at: DeskPoint) => void;
  } = $props();

  type Side = "back" | "forward";

  const LONG_PRESS_MS = 500;

  let can = $state.raw({ back: false, forward: false });
  let pressing: ReturnType<typeof setTimeout> | undefined;
  // A long press ends in a click too.
  let pressed = false;

  $effect(() => {
    const page = view;
    const read = () => {
      can = { back: page.canGoBack, forward: page.canGoForward };
    };
    read();
    page.addEventListener(WEBVIEW_HISTORY_CHANGE_EVENT, read);
    return () => {
      page.removeEventListener(WEBVIEW_HISTORY_CHANGE_EVENT, read);
      clearTimeout(pressing);
    };
  });

  const list = (side: Side, button: HTMLElement) => {
    const page = view;
    page
      .history()
      .then((history) => {
        const entries = historyMenu(history[side], (id) => page.goToHistoryEntry(id));
        if (entries.length > 0 && button.isConnected) {
          onmenu(entries, bottomLeftOf(rectOf(button)));
        }
      })
      .catch((error: unknown) => console.error("[windows] history", error));
  };

  const down = (side: Side, event: PointerEvent & { currentTarget: HTMLElement }) => {
    const button = event.currentTarget;
    clearTimeout(pressing);
    pressed = false;
    if (event.button === 0) {
      pressing = setTimeout(() => {
        pressed = true;
        list(side, button);
      }, LONG_PRESS_MS);
    }
  };

  const step = (side: Side, inNewWindow: boolean) => {
    clearTimeout(pressing);
    if (side === "back" && inNewWindow) {
      view.goBackInNewWindow();
    } else if (side === "back") {
      view.goBack();
    } else if (inNewWindow) {
      view.goForwardInNewWindow();
    } else {
      view.goForward();
    }
  };
</script>

{#snippet way(side: Side, label: string, glyph: string)}
  <button
    type="button"
    title={label}
    aria-label={label}
    aria-disabled={!can[side]}
    onmousedown={(event) => event.preventDefault()}
    onpointerdown={(event) => {
      if (can[side]) {
        down(side, event);
      }
    }}
    onpointerup={() => clearTimeout(pressing)}
    onpointerleave={() => clearTimeout(pressing)}
    onclick={(event) => {
      if (can[side] && !pressed) {
        step(side, event.ctrlKey);
      }
    }}
    onauxclick={(event) => {
      if (can[side] && event.button === 1) {
        step(side, true);
      }
    }}
    oncontextmenu={(event) => {
      event.preventDefault();
      if (can[side]) {
        list(side, event.currentTarget);
      }
    }}
  >
    {glyph}
  </button>
{/snippet}

{@render way("back", "Back", mdArrowLeft)}
{@render way("forward", "Forward", mdArrowRight)}
<button
  type="button"
  title={loading ? "Stop" : "Reload"}
  aria-label={loading ? "Stop" : "Reload"}
  onmousedown={(event) => event.preventDefault()}
  onclick={() => (loading ? view.stop() : view.reload())}
>
  {loading ? mdClose : mdRefresh}
</button>

<style>
  button {
    padding: 0 6px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ui-global-dark-foreground);
    font: 15px var(--ui-font);
  }

  button:not([aria-disabled="true"]):hover {
    background: var(--ui-global-light-background);
  }

  /* Not `disabled`: a disabled button gets no mousedown, so it cannot keep the
     focus where it is, and a press on it would take the focus from the page. */
  button[aria-disabled="true"] {
    opacity: 0.4;
  }
</style>
