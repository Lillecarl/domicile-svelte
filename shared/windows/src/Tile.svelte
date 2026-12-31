<!--
  One window's tile on the strip: placed by `translate`, sized by `box`,
  cut at its screen's room by the Room around it. While a resize settles, `still`
  covers it with a picture of it at its old size.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import type { Box } from "./columns";

  let {
    element = $bindable(),
    stillImage = $bindable(),
    box,
    translate,
    still,
    hidden,
    leaving = false,
    active,
    dragged = false,
    floating = false,
    covering = false,
    native = false,
    own = false,
    menu = false,
    children,
  }: {
    element?: HTMLElement | null;
    stillImage?: HTMLImageElement | null;
    box: Box | undefined;
    translate: string;
    /** The picture of it at its old size, while a resize settles. */
    still?: string | undefined;
    hidden: boolean;
    /** Another window took its place, and its still is being taken: it draws under that one. */
    leaving?: boolean;
    active: boolean;
    dragged?: boolean;
    floating?: boolean;
    /** It fills its screen, fullscreen. */
    covering?: boolean;
    /** A client's window: its popups may reach past it. */
    native?: boolean;
    own?: boolean;
    /** It has a popup that grabs the pointer, so it goes over its neighbors. */
    menu?: boolean;
    children: Snippet;
  } = $props();
</script>

<div
  class={["tile", { native, own, floating, hidden, leaving, covering, menu, active, dragged }]}
  data-solid
  bind:this={element}
  style:translate
  style:width="{box?.width ?? 0}px"
  style:height="{box?.height ?? 0}px"
>
  {@render children()}
  {#if still !== undefined}
    <img class="still" src={still} alt="" bind:this={stillImage} />
  {/if}
</div>

<style>
  .tile {
    position: absolute;
    /* From the strip's corner, out of its room: see Room.svelte. */
    top: calc(-1 * var(--room-y, 0px));
    left: calc(-1 * var(--room-x, 0px));
    border-radius: var(--tile-radius, 8px);
    overflow: hidden;
    pointer-events: auto;
    /* The settle's transform scales and moves from the tile's corner. */
    transform-origin: 0 0;
  }

  /* Only its contents are clipped: a menu may reach past its window. */
  .native {
    overflow: visible;
  }

  /* Over its neighbors, and over floating windows. */
  .menu {
    z-index: 2;
  }

  /* Not placed yet. A page under display: none stays mounted, as a
     background tab. */
  .hidden {
    display: none;
  }

  .leaving {
    z-index: -1;
    pointer-events: none;
  }

  .floating {
    z-index: 1;
    box-shadow: var(--ui-shadow-lg);
  }

  .dragged {
    z-index: 3;
    opacity: 0.8;
  }

  /* Its whole screen, over the bar, under what opens over windows. The view
     sets the variables. */
  .tile.covering {
    z-index: 5;
    width: var(--cover-width) !important;
    height: var(--cover-height) !important;
    translate: var(--cover-x) var(--cover-y) !important;
    border-radius: 0;
  }

  .covering::after {
    display: none;
  }

  /* Over the window: a native window is a layer that would cover an inset
     outline, and the view clips one drawn outside. */
  .active::after {
    display: var(--tile-ring, block);
    content: "";
    position: absolute;
    inset: 0;
    z-index: 1;
    border: calc(2px / var(--zoom, 1)) solid var(--ui-accent-normal);
    border-radius: inherit;
    pointer-events: none;
  }

  /* Stretched to the tile's new box; the settle's scale takes it back to its
     own size. Under the active outline, which comes after it. */
  .still {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    pointer-events: none;
  }
</style>
