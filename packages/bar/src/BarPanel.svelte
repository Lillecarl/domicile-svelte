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
    /** A CSS width; it never passes the screen's left edge. */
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
  style:--width={width}
  bind:this={panel}
  onkeydown={(event) => event.key === "Escape" && onclose()}
>
  {@render children()}
</div>

<style>
  .panel {
    position: fixed;
    top: calc(var(--bar-height, 32px) + 8px);
    right: var(--right);
    z-index: 20;
    width: min(var(--width), calc(100cqw - var(--right) - 8px));
    max-height: calc(100cqh - var(--bar-height, 32px) - 16px);
    padding: 12px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 10px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font:
      13px "Hack Nerd Font",
      monospace;
    white-space: normal;
    box-sizing: border-box;
    overflow-y: auto;
    outline: none;
    filter: drop-shadow(0 4px 12px #0008);
  }
</style>
