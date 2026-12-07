<!-- One item on the bar. A button when it handles any input, plain text otherwise. -->
<script lang="ts">
  import { areaOf } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";

  /** How long the pointer rests on the item before its tip shows, as a browser's tooltip. */
  const TIP_DELAY_MS = 600;
  /** Between the item and its tip, and between the tip and the screen's edge. */
  const TIP_GAP = 4;

  const {
    children,
    title,
    tip,
    onclick,
    onauxclick,
    oncontextmenu,
    onwheel,
  }: {
    children: Snippet;
    title?: string;
    /**
     * A tooltip the shell draws, for text that changes while it shows: a
     * browser closes and reopens its own tooltip each time `title` changes.
     */
    tip?: string;
    onclick?: (event: MouseEvent) => void;
    onauxclick?: (event: MouseEvent) => void;
    oncontextmenu?: (event: MouseEvent) => void;
    onwheel?: (event: WheelEvent) => void;
  } = $props();

  let item = $state<HTMLElement>();
  let tipShown = $state(false);
  let wait: ReturnType<typeof setTimeout> | undefined;

  const enter = () => {
    clearTimeout(wait);
    wait = setTimeout(() => (tipShown = true), TIP_DELAY_MS);
  };
  const leave = () => {
    clearTimeout(wait);
    tipShown = false;
  };
  $effect(() => () => clearTimeout(wait));

  // Under the item, inside its screen. Placed again as the text changes size.
  const place = (box: HTMLElement) => {
    void tip;
    if (item === undefined) {
      return;
    }
    const area = areaOf(item);
    const at = item.getBoundingClientRect();
    const left = Math.max(TIP_GAP, Math.min(at.left - area.left, area.width - box.offsetWidth - TIP_GAP));
    box.style.left = `${left}px`;
    box.style.top = `${at.bottom - area.top + TIP_GAP}px`;
  };
</script>

{#if onclick === undefined && oncontextmenu === undefined && onwheel === undefined}
  <span
    class="item"
    role="presentation"
    {title}
    bind:this={item}
    onpointerenter={enter}
    onpointerleave={leave}
    onpointerdown={leave}
  >
    {@render children()}
  </span>
{:else}
  <button
    class="item"
    type="button"
    {title}
    bind:this={item}
    {onclick}
    {onauxclick}
    {oncontextmenu}
    {onwheel}
    onpointerenter={enter}
    onpointerleave={leave}
    onpointerdown={leave}
  >
    {@render children()}
  </button>
{/if}
{#if tip !== undefined && tip !== "" && tipShown}
  <div class="tip" role="tooltip" {@attach place}>{tip}</div>
{/if}

<style>
  .item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: calc(var(--bar-height, 32px) - 8px);
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  button.item:hover {
    background: var(--bar-theme-hover, var(--ui-global-light-background));
  }

  /* As the shell draws a page's tooltip. */
  .tip {
    position: fixed;
    z-index: 40;
    box-sizing: border-box;
    width: max-content;
    max-width: 352px;
    padding: 5px 9px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
    font:
      12px "Hack Nerd Font",
      monospace;
    white-space: pre-line;
    box-shadow: 0 4px 16px #0008;
    pointer-events: none;
  }
</style>
