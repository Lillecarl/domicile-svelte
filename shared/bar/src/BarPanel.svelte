<!--
  A panel that drops down from a bar item, under its right edge. Mount it
  while open: it holds the keyboard while mounted, and asks to close on
  Escape, on a press outside it and its item, and on a page taking focus.
  A phone's Back closes it first.
  A `quiet` panel is one the desk opened, not the person: it leaves the
  keyboard where it is, and a page taking focus leaves it up.
-->
<script lang="ts">
  import {
    bottomOf,
    onPressOutside,
    rectOf,
    rightOf,
    screenOf,
    toScreen,
    useBack,
    useKeyboard,
  } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";
  import { on } from "svelte/events";

  const {
    item,
    label,
    width = "440px",
    atEdge = false,
    quiet = false,
    onclose,
    children,
  }: {
    /** The bar item it drops from: a press on it is not outside. */
    item: HTMLElement | undefined;
    label: string;
    /** A CSS width at the text's own size: it grows with the text, to at most the screen's less a margin each side. */
    width?: string;
    /** Against the screen's right edge, not under the item: for a panel wider than the room left of it. */
    atEdge?: boolean;
    quiet?: boolean;
    onclose: () => void;
    children: Snippet;
  } = $props();

  const keyboard = useKeyboard();
  const back = useBack();
  let panel = $state<HTMLElement>();

  // Read once, when it opens: the bar does not move under an open panel.
  // svelte-ignore state_referenced_locally
  const screen = screenOf(item);
  // svelte-ignore state_referenced_locally
  const box = item === undefined ? undefined : toScreen(screen, rectOf(item));
  // svelte-ignore state_referenced_locally
  const right = atEdge || box === undefined ? 8 : Math.max(8, screen.area.width - rightOf(box));
  const top = box === undefined ? 0 : bottomOf(box) + 8;

  $effect(() => {
    const own = panel;
    const stays = quiet;
    if (own === undefined) {
      return;
    }
    const offPress = onPressOutside(() => [own, item], onclose);
    // A press in a webview reaches this page only as its focus.
    const focused = (event: Event) => {
      if (!stays && event.target instanceof Element && event.target.localName === "webview") {
        onclose();
      }
    };
    const stopFocused = on(document, "focusin", focused);
    return () => {
      offPress();
      stopFocused();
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
  {@attach !quiet && keyboard.take}
  {@attach back?.covering(() => onclose())}
  onkeydown={(event) => event.key === "Escape" && onclose()}
>
  {@render children()}
</div>

<style>
  .panel {
    position: fixed;
    --fitted: min(calc(var(--width) * var(--ui-text-scale)), calc(100cqw - 16px));
    /* Under the item: in the phone's shade it sits lower than any bar. */
    top: max(calc(var(--bar-height) + 8px), var(--top));
    /* Under the item's right edge, but slid right rather than narrowed where
       it would pass the screen's left edge: the phone's quick settings sit
       on the left, and a sliver of panel is all that fits left of them. */
    right: min(var(--right), calc(100cqw - var(--fitted) - 8px));
    z-index: var(--layer-panel);
    width: var(--fitted);
    max-height: calc(100cqh - max(calc(var(--bar-height) + 8px), var(--top)) - 8px);
    padding: 12px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 10px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text) var(--ui-font);
    white-space: normal;
    box-sizing: border-box;
    overflow-y: auto;
    outline: none;
    filter: drop-shadow(var(--ui-shadow-drop));
  }

  .panel:focus-visible {
    outline: 2px solid var(--ui-accent-normal);
    outline-offset: -2px;
  }
</style>
