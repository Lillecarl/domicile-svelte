<!-- Show touches, as Android's developer option: a circle under each finger,
     over everything. Every touch reaches the shell page first, as pointer
     events, before an <app> hands it to its window, so a capture listener on
     the page sees fingers on windows too. It takes nothing: the events go on. -->
<script lang="ts">
  let points = $state<ReadonlyMap<number, { x: number; y: number }>>(new Map());

  $effect(() => {
    const set = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        points = new Map(points).set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
    };
    const lift = (event: PointerEvent) => {
      if (points.has(event.pointerId)) {
        const next = new Map(points);
        next.delete(event.pointerId);
        points = next;
      }
    };
    const move = (event: PointerEvent) => {
      if (points.has(event.pointerId)) {
        set(event);
      }
    };
    const options = { capture: true, passive: true };
    window.addEventListener("pointerdown", set, options);
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", lift, options);
    window.addEventListener("pointercancel", lift, options);
    return () => {
      window.removeEventListener("pointerdown", set, options);
      window.removeEventListener("pointermove", move, options);
      window.removeEventListener("pointerup", lift, options);
      window.removeEventListener("pointercancel", lift, options);
    };
  });
</script>

<div class="touches" aria-hidden="true">
  {#each points as [id, { x, y }] (id)}
    <span class="touch" style:translate="{x}px {y}px"></span>
  {/each}
</div>

<style>
  .touches {
    position: absolute;
    inset: 0;
    z-index: 200000;
    pointer-events: none;
  }

  .touch {
    position: absolute;
    top: -18px;
    left: -18px;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: rgb(255 255 255 / 35%);
    border: 2px solid rgb(255 255 255 / 70%);
  }
</style>
