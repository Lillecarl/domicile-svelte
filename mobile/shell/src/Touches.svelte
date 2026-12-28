<!-- Show touches, as Android's developer option: a circle under each finger,
     over everything. Every touch reaches the shell page first, before an <app>
     hands it to its window, so a capture listener on the page sees fingers on
     windows too. It takes nothing: the events go on.
     Touch events, not pointer events: the page cancels a finger's pointer once
     a drag pans what is under it, and its circle went while the finger moved
     on. Touch events go on through the pan. -->
<script lang="ts">
  import { type Point, rectOf } from "@domicile-svelte/svelte";
  import { fingers, untilLifted } from "./touches";

  let layer = $state<HTMLElement>();
  /** Each finger, from the layer's corner. */
  let points = $state.raw<ReadonlyMap<number, Point>>(new Map());

  const follow = (event: { readonly touches: Parameters<typeof fingers>[0] }) => {
    if (layer !== undefined) {
      points = fingers(event.touches, rectOf(layer));
    }
  };
  const start = (event: TouchEvent) => {
    follow(event);
    if (event.target !== null) {
      untilLifted(
        event.target,
        Array.from(event.changedTouches, (touch) => touch.identifier),
        follow,
      );
    }
  };
</script>

<svelte:window
  ontouchstartcapture={start}
  ontouchmovecapture={follow}
  ontouchendcapture={follow}
  ontouchcancelcapture={follow}
/>

<div class="touches" aria-hidden="true" bind:this={layer}>
  {#each points as [id, { x, y }] (id)}
    <span class="touch" style:translate="{x}px {y}px"></span>
  {/each}
</div>

<style>
  .touches {
    position: absolute;
    inset: 0;
    z-index: var(--layer-touches);
    pointer-events: none;
  }

  .touch {
    position: absolute;
    top: -18px;
    left: -18px;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--palette-white) 35%, transparent);
    border: 2px solid color-mix(in srgb, var(--palette-white) 70%, transparent);
  }
</style>
