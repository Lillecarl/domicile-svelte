<!--
  A screen's room around one tile, cutting it at the room's edge. The room
  stays still while the tile moves in it, so the compositor cuts every frame of
  a settle at the edge, as niri crops each output's elements to that output.
  With no room nothing is cut. The tile is placed from the strip's corner:
  `--room-x` and `--room-y` take it back there.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import type { Box } from "./columns";

  const { room, children }: { room: Box | undefined; children: Snippet } = $props();
</script>

<div
  class="room"
  class:cuts={room !== undefined}
  data-cuts={room === undefined ? undefined : ""}
  style:left="{room?.x ?? 0}px"
  style:top="{room?.y ?? 0}px"
  style:width="{room?.width ?? 0}px"
  style:height="{room?.height ?? 0}px"
  style:--room-x="{room?.x ?? 0}px"
  style:--room-y="{room?.y ?? 0}px"
>
  {@render children()}
</div>

<style>
  /* No z-index, so no stacking context: tiles in rooms still stack together. */
  .room {
    position: absolute;
    pointer-events: none;
  }

  .cuts {
    overflow: hidden;
  }
</style>
