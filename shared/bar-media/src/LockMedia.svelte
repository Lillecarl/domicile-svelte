<!--
  What plays now, on the lock screen: the track, with previous, play or pause
  and next. domicile's lock screen readouts let a locked desk read MPRIS
  players and ask them to play, pause or skip, and nothing else of them.
-->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";

  import MediaControls from "./MediaControls.svelte";
  import { trackText } from "./mpris";
  import { nowPlaying } from "./now-playing.svelte";

  const playing = nowPlaying(useDomicile());
</script>

{#if playing.player !== undefined}
  <section class="media" aria-label="Media" data-solid>
    <span class="track">{trackText(playing.player)}</span>
    <MediaControls
      player={playing.player}
      keepFocus
      onprevious={playing.previous}
      onplaypause={playing.playPause}
      onnext={playing.next}
    />
  </section>
{/if}

<style>
  .media {
    --media-control-size: 56px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    max-width: min(420px, 90vw);
  }

  .track {
    max-width: 100%;
    overflow: hidden;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
