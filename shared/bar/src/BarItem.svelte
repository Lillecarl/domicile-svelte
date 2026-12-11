<!-- One item on the bar. A button when it handles any input, plain text otherwise. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  import { tip } from "./tip.svelte";

  const {
    children,
    title,
    expanded,
    pressed,
    onclick,
    onauxclick,
    oncontextmenu,
    onwheel,
  }: {
    children: Snippet;
    /**
     * Shown in a tooltip the shell draws, which follows a changing text in
     * place. A description, not a name: `children` name the item, so an icon
     * there is `role="img"` with an `aria-label`.
     */
    title?: string;
    /** Set on an item that opens a panel: whether the panel is open. */
    expanded?: boolean;
    /** Set on an item that toggles: whether it is on. */
    pressed?: boolean;
    onclick?: (event: MouseEvent) => void;
    onauxclick?: (event: MouseEvent) => void;
    oncontextmenu?: (event: MouseEvent) => void;
    onwheel?: (event: WheelEvent) => void;
  } = $props();
</script>

{#if onclick === undefined && oncontextmenu === undefined && onwheel === undefined}
  <span class="item" {@attach tip(() => title)}>{@render children()}</span>
{:else}
  <button
    class="item"
    type="button"
    aria-expanded={expanded}
    aria-pressed={pressed}
    {onclick}
    {onauxclick}
    {oncontextmenu}
    {onwheel}
    {@attach tip(() => title)}
  >
    {@render children()}
  </button>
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
</style>
