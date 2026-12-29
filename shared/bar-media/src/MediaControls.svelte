<!--
  Previous, play or pause, and next, for one player. `--media-control-size`
  sizes the buttons: larger on a touch screen.
-->
<script lang="ts">
  import { mdPause, mdPlay, mdSkipNext, mdSkipPrevious } from "@domicile-svelte/theme/glyphs";

  import type { Player } from "./mpris";

  const {
    player,
    onprevious,
    onplaypause,
    onnext,
    keepFocus = false,
  }: {
    player: Player;
    onprevious: () => void;
    onplaypause: () => void;
    onnext: () => void;
    /** No button takes the focus, as on the lock screen, whose field keeps the keyboard. */
    keepFocus?: boolean;
  } = $props();

  const playing = $derived(player.status === "Playing");
  const keep = (event: PointerEvent) => {
    if (keepFocus) event.preventDefault();
  };
</script>

<div class="controls">
  <button
    type="button"
    title="Previous"
    aria-label="Previous"
    tabindex={keepFocus ? -1 : undefined}
    disabled={!player.canGoPrevious}
    onpointerdown={keep}
    onclick={onprevious}
  >
    {mdSkipPrevious}
  </button>
  <button
    type="button"
    class="play"
    title={playing ? "Pause" : "Play"}
    aria-label={playing ? "Pause" : "Play"}
    tabindex={keepFocus ? -1 : undefined}
    disabled={playing ? !player.canPause : !player.canPlay}
    onpointerdown={keep}
    onclick={onplaypause}
  >
    {playing ? mdPause : mdPlay}
  </button>
  <button
    type="button"
    title="Next"
    aria-label="Next"
    tabindex={keepFocus ? -1 : undefined}
    disabled={!player.canGoNext}
    onpointerdown={keep}
    onclick={onnext}
  >
    {mdSkipNext}
  </button>
</div>

<style>
  .controls {
    display: flex;
    gap: 16px;
    justify-content: center;
  }

  button {
    width: var(--media-control-size, 40px);
    height: var(--media-control-size, 40px);
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    font-size: var(--ui-text-heading);
  }

  button:hover:not(:disabled) {
    background: var(--ui-global-light-background);
  }

  .play {
    background: var(--ui-global-light-background);
  }

  button:disabled {
    opacity: 0.4;
  }
</style>
