<!--
  A panel that drops down from a bar item, under its right edge. Mount it
  while open: it takes the keyboard from the windows, and asks to close on
  Escape, on a press outside it and its item, and on a page taking focus.
-->
<script lang="ts">
  import { areaOf, useDomicile } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";

  const {
    item,
    label,
    width = "440px",
    atEdge = false,
    onclose,
    children,
  }: {
    /** The bar item it drops from: a press on it is not outside. */
    item: HTMLElement | undefined;
    label: string;
    /** A CSS width, at most the screen's less a margin each side. */
    width?: string;
    /** Against the screen's right edge, not under the item: for a panel wider than the room left of it. */
    atEdge?: boolean;
    onclose: () => void;
    children: Snippet;
  } = $props();

  const { windows } = useDomicile();
  let panel = $state<HTMLElement>();

  // Read once, when it opens: the bar does not move under an open panel.
  // svelte-ignore state_referenced_locally
  const box = item?.getBoundingClientRect();
  // svelte-ignore state_referenced_locally
  const area = areaOf(item);
  // svelte-ignore state_referenced_locally
  const right = atEdge || box === undefined ? 8 : Math.max(8, area.left + area.width - box.right);
  const top = box === undefined ? 0 : box.bottom - area.top + 8;

  $effect(() => {
    const own = panel;
    if (own === undefined) {
      return;
    }
    windows.focusShell();
    own.focus();
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && !own.contains(target) && item?.contains(target) !== true) {
        onclose();
      }
    };
    // A press in a webview reaches this page only as its focus.
    const focused = (event: Event) => {
      if (event.target instanceof Element && event.target.localName === "webview") {
        onclose();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", focused);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", focused);
    };
  });
</script>

<div
  class="panel"
  role="dialog"
  aria-label={label}
  tabindex="-1"
  style:--right="{right}px"
  style:--top="{top}px"
  style:--width={width}
  bind:this={panel}
  onkeydown={(event) => event.key === "Escape" && onclose()}
>
  {@render children()}
</div>

<style>
  .panel {
    position: fixed;
    --fitted: min(var(--width), calc(100cqw - 16px));
    /* Under the item: in the phone's shade it sits lower than any bar. */
    top: max(calc(var(--bar-height, 32px) + 8px), var(--top));
    /* Under the item's right edge, but slid right rather than narrowed where
       it would pass the screen's left edge: the phone's quick settings sit
       on the left, and a sliver of panel is all that fits left of them. */
    right: min(var(--right), calc(100cqw - var(--fitted) - 8px));
    z-index: 20;
    width: var(--fitted);
    max-height: calc(100cqh - max(calc(var(--bar-height, 32px) + 8px), var(--top)) - 8px);
    padding: 12px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 10px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    /* A phone sets --panel-font to its own face; the bar's is monospace. */
    font: 13px var(--panel-font, "Hack Nerd Font", monospace);
    white-space: normal;
    box-sizing: border-box;
    overflow-y: auto;
    outline: none;
    filter: drop-shadow(0 4px 12px #0008);
  }
</style>
