<!--
  The titles of a stack's windows, over the stack: a click shows one, a
  middle click or its button closes it, and the wheel steps through them.
-->
<script lang="ts">
  import { mdClose } from "@domicile-svelte/theme/glyphs";

  import type { Box, Stack } from "./columns";

  let {
    element = $bindable(),
    stack,
    box,
    translate,
    hidden,
    active,
    least,
    gap,
    tabOf,
    isPrivate,
    onfocus,
    onclose,
  }: {
    element?: HTMLElement | null;
    stack: Stack;
    box: Box;
    translate: string;
    hidden: boolean;
    /** The window with the keyboard. */
    active: string | undefined;
    /** The narrowest a tab gets, in pixels. */
    least: number;
    /** Between tabs, in pixels. */
    gap: number;
    tabOf: (key: string) => { title: string; icon: string | undefined };
    isPrivate: (key: string) => boolean;
    onfocus: (key: string) => void;
    onclose: (key: string) => void;
  } = $props();

  // One tab per notch.
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    const at = stack.tabs.indexOf(stack.front);
    const next = stack.tabs[(at + Math.sign(event.deltaY || event.deltaX) + stack.tabs.length) % stack.tabs.length];
    if (next !== undefined && next !== stack.front) {
      onfocus(next);
    }
  };
</script>

<div
  class={["tabs", { hidden }]}
  role="tablist"
  tabindex="-1"
  bind:this={element}
  style:translate
  style:width="{box.width}px"
  style:height="{box.height}px"
  style:--least="{least}px"
  style:--tab-gap="{gap}px"
  onwheel={wheel}
>
  {#each stack.tabs as tab (tab)}
    {const { title, icon } = $derived(tabOf(tab))}
    <!-- A middle click closes the tab's window, as in a browser. -->
    <div
      role="tab"
      tabindex="-1"
      class={["tab", { front: tab === stack.front, focused: tab === active }]}
      data-domicile-private={isPrivate(tab) ? "" : undefined}
      aria-selected={tab === stack.front}
      {title}
      onmousedown={(event) => event.preventDefault()}
      onauxclick={(event) => {
        if (event.button === 1) {
          onclose(tab);
        }
      }}
    >
      <button type="button" class="label" tabindex="-1" onclick={() => onfocus(tab)}>
        {#if icon !== undefined && icon !== ""}<img src={icon} alt="" />{/if}<span>{title}</span>
      </button>
      <button type="button" class="shut" tabindex="-1" aria-label="Close {title}" onclick={() => onclose(tab)}>
        {mdClose}
      </button>
    </div>
  {/each}
</div>

<style>
  .tabs {
    position: absolute;
    /* From the strip's corner, out of its room: see Room.svelte. */
    top: calc(-1 * var(--room-y, 0px));
    left: calc(-1 * var(--room-x, 0px));
    display: flex;
    flex-wrap: wrap;
    gap: var(--tab-gap);
    padding-bottom: var(--tab-gap);
    box-sizing: border-box;
    transform-origin: 0 0;
    pointer-events: auto;
  }

  .hidden {
    display: none;
  }

  .tab {
    display: flex;
    flex: 1 1 0;
    /* A strip narrower than one tab holds one per row. */
    min-width: min(var(--least), 100%);
    box-sizing: border-box;
    align-items: center;
    gap: 2px;
    padding: 0 4px 0 10px;
    border-radius: 6px 6px 0 0;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-dark-foreground);
    font: var(--ui-text-small) var(--ui-font);
  }

  .tab button {
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .label {
    display: flex;
    flex: 1;
    min-width: 0;
    height: 100%;
    align-items: center;
    gap: 6px;
    padding: 0;
  }

  .shut {
    flex: none;
    width: 18px;
    height: 18px;
    padding: 0;
    border-radius: 4px;
    line-height: 18px;
    opacity: 0;
  }

  .tab:hover .shut,
  .tab.front .shut {
    opacity: 0.7;
  }

  /* As specific as the rules above, and after them. */
  .tab .shut:hover {
    background: var(--ui-border-normal);
    opacity: 1;
  }

  .tab:hover {
    background: var(--ui-global-light-background);
  }

  .tab.front {
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
  }

  .tab.front.focused {
    box-shadow: inset 0 2px 0 var(--ui-accent-normal);
  }

  .tab img {
    width: 16px;
    height: 16px;
    flex: none;
  }

  .tab span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
</style>
