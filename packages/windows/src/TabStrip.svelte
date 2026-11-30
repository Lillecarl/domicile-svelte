<!--
  The titles of a stack's windows, over the stack: a click shows one, a
  middle click or its button closes it, and the wheel steps through them.
-->
<script lang="ts">
  import type { Box, Stack } from "./columns";

  let {
    element = $bindable(),
    stack,
    box,
    translate,
    clip,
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
    clip: string | undefined;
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
  class="tabs"
  class:hidden
  role="tablist"
  tabindex="-1"
  bind:this={element}
  style:translate
  style:clip-path={clip}
  style:width="{box.width}px"
  style:height="{box.height}px"
  style:--least="{least}px"
  style:--tab-gap="{gap}px"
  onwheel={wheel}
>
  {#each stack.tabs as tab (tab)}
    {@const { title, icon } = tabOf(tab)}
    <!-- A middle click closes the tab's window, as in a browser. -->
    <div
      role="tab"
      tabindex="-1"
      class="tab"
      data-domicile-private={isPrivate(tab) ? "" : undefined}
      class:front={tab === stack.front}
      class:focused={tab === active}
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
        {"\u{f0156}"}
      </button>
    </div>
  {/each}
</div>

<style>
  .tabs {
    position: absolute;
    top: 0;
    left: 0;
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
    background: #181825;
    color: #a6adc8;
    font:
      12px "Hack Nerd Font",
      monospace;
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

  .shut:hover {
    background: #45475a;
    opacity: 1 !important;
  }

  .tab:hover {
    background: #313244;
  }

  .tab.front {
    background: #313244;
    color: #cdd6f4;
  }

  .tab.front.focused {
    box-shadow: inset 0 2px 0 #74c7ec;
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
