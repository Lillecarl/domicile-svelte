<!--
  An extension's popup in a panel below the bar, right-aligned to `right`.
  Withheld until its page has sized itself and loaded, as Chrome shows it. It
  takes the keyboard while open, and gives it back to what had it when it
  closes itself, with Escape or from its trigger. After a press or a focus
  elsewhere the keyboard stays where the person put it. A window that takes
  the keyboard from it closes it.
-->
<script lang="ts">
  import {
    WEBVIEW_CLOSE_EVENT,
    WEBVIEW_CONTENT_SIZE_CHANGE_EVENT,
    WEBVIEW_LOADING_CHANGE_EVENT,
  } from "@domicile-desktop/sdk/webview-element";
  import { useDomicile } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";
  import { type CloseWhy, givesFocusBack, keyboardLeaves } from "./close";

  const {
    url,
    profile,
    right,
    trigger,
    onclose,
  }: {
    url: string;
    /** The browser profile the extension is in, with its storage and sign-ins. */
    profile: string;
    right: number;
    /** The button that opened the panel. */
    trigger: HTMLElement | undefined;
    /** Called to close the panel; the caller unmounts it. */
    onclose: () => void;
  } = $props();

  const { windows } = useDomicile();
  // `domicile set-log-level debug shell` shows these.
  const log = (...words: unknown[]) => console.debug("[bar-extensions]", ...words);

  type PopupView = HTMLElement & { contentWidth: number; contentHeight: number; loading: boolean };

  let panel = $state<HTMLElement>();
  let shown = $state(false);

  const mountView = (panel: HTMLElement, url: string) => {
    // The engine reads `extensionpopup` once, when the view connects: Svelte
    // markup cannot promise it is set first.
    const view = document.createElement("webview") as PopupView;
    view.setAttribute("extensionpopup", "");
    view.setAttribute("profile", profile);
    view.setAttribute("src", url);
    // Until the page reports a size the view keeps its intrinsic 300x150: a
    // 0x0 view never lays its page out, so the page never sizes itself.
    const read = () => {
      const { contentWidth: width, contentHeight: height, loading } = view;
      log("page", `${width}x${height}`, loading ? "loading" : "loaded");
      if (width > 0 || height > 0) {
        view.style.width = `${width}px`;
        view.style.height = `${height}px`;
        shown ||= !loading;
      }
    };
    // What had the keyboard: a native window, or an element of this page such
    // as a browser window's <webview>.
    const hadWindow = windows.focused;
    const hadElement = document.activeElement;
    // The caller unmounting with no reason given is the trigger toggling it.
    let closedBy: CloseWhy = { kind: "trigger" };
    const close = (why: CloseWhy) => {
      log("close:", why);
      closedBy = why;
      onclose();
    };
    const giveFocusBack = () => {
      if (!givesFocusBack(closedBy)) {
        return;
      }
      if (hadWindow !== undefined) {
        windows.focus(hadWindow);
      } else if (hadElement instanceof HTMLElement && hadElement.isConnected && !panel.contains(hadElement)) {
        hadElement.focus();
      }
    };
    view.addEventListener(WEBVIEW_CONTENT_SIZE_CHANGE_EVENT, read);
    view.addEventListener(WEBVIEW_LOADING_CHANGE_EVENT, read);
    view.addEventListener(WEBVIEW_CLOSE_EVENT, () => close({ kind: "closed itself" }));
    log("open", url);
    panel.append(view);
    read();

    // A window that takes the keyboard on its own, such as one that opened,
    // leaves this popup deaf to Escape: it closes, as a Wayland popup does
    // when its grab breaks.
    const leaves = keyboardLeaves();
    const offFocus = windows.on("focuschange", () => {
      if (leaves(windows.focused)) {
        close({ kind: "focus elsewhere" });
      }
    });
    windows.focusShell();
    view.focus();
    leaves(windows.focused);

    // A press on an `<app>` is a press in this page too. The trigger's own
    // click toggles the panel. An on-screen keyboard types into the popup, so
    // a press on anything marked `data-keeps-popups` keeps it open.
    const pressed = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-keeps-popups]") !== null) {
        return;
      }
      if (target instanceof Node && !panel.contains(target) && !trigger?.contains(target)) {
        close({ kind: "press", on: target.nodeName });
      }
    };
    // A press in another `<webview>` never reaches this page, but its focus
    // does. Only a webview's: taking the keyboard back refocuses the page's
    // last focused element, often an `<app>`, and that is no press.
    const focused = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.localName === "webview" && !panel.contains(target)) {
        close({ kind: "focus elsewhere" });
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close({ kind: "escape" });
      }
    };
    document.addEventListener("pointerdown", pressed, true);
    document.addEventListener("focusin", focused);
    document.addEventListener("keydown", escape);

    return () => {
      document.removeEventListener("pointerdown", pressed, true);
      document.removeEventListener("focusin", focused);
      document.removeEventListener("keydown", escape);
      offFocus();
      log("closed");
      view.remove();
      giveFocusBack();
    };
  };

  // One view per panel and url. The view's events write state, so the rest
  // runs untracked; tracked, each write would remake the view.
  $effect(() => {
    if (panel !== undefined) {
      const target = panel;
      return untrack(() => mountView(target, url));
    }
  });
</script>

<div class="panel" bind:this={panel} style:right="{right}px" class:withheld={!shown}></div>

<style>
  .panel {
    position: fixed;
    top: calc(var(--bar-height, 32px) + 4px);
    z-index: 10;
    border-radius: 8px;
    overflow: hidden;
    box-shadow: 0 4px 16px #0008;
  }

  /* Opacity, not visibility: a page under `visibility: hidden` stops drawing,
     so it never sizes itself and never shows. */
  .withheld {
    opacity: 0;
    pointer-events: none;
  }

  .panel :global(webview) {
    display: block;
    border: 0;
  }
</style>
