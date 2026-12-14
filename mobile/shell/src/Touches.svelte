<!-- Show touches, as Android's developer option: a circle under each finger,
     over everything. Every touch reaches the shell page first, before an <app>
     hands it to its window, so a capture listener on the page sees fingers on
     windows too. It takes nothing: the events go on.
     Touch events, not pointer events: the page cancels a finger's pointer once
     a drag pans what is under it, and its circle went while the finger moved
     on. Touch events go on through the pan. -->
<script lang="ts">
  import { type Point, offsetIn, pointerAt, rectOf } from "@domicile-svelte/svelte";

  let layer = $state<HTMLElement>();
  /** Each finger, from the layer's corner. */
  let points = $state<ReadonlyMap<number, Point>>(new Map());

  const follow = (event: TouchEvent) => {
    if (layer === undefined) {
      return;
    }
    const box = rectOf(layer);
    const next = new Map(points);
    for (const touch of event.changedTouches) {
      next.set(touch.identifier, offsetIn(box, pointerAt(touch)));
    }
    points = next;
  };
  const lift = (event: TouchEvent) => {
    const next = new Map(points);
    for (const touch of event.changedTouches) {
      next.delete(touch.identifier);
    }
    points = next;
  };
</script>

<svelte:window
  ontouchstartcapture={follow}
  ontouchmovecapture={follow}
  ontouchendcapture={lift}
  ontouchcancelcapture={lift}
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
