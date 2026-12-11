<!--
  What plays now, on the lock screen: the track, with previous, play or pause
  and next. The lock's field keeps the keyboard, so no button takes it.
-->
<script lang="ts">
  import { type Player, trackText } from "./mpris";

  const {
    player,
    onplaypause,
    onnext,
    onprevious,
  }: {
    player: Player | undefined;
    onplaypause: () => void;
    onnext: () => void;
    onprevious: () => void;
  } = $props();

  // A press that would focus the button would take the keyboard from the field.
  const keep = (event: PointerEvent) => event.preventDefault();
</script>

{#if player !== undefined}
  <div class="media" role="group" aria-label="Media" data-solid>
    <span class="track">{trackText(player)}</span>
    <div class="controls">
      <button
        type="button"
        tabindex="-1"
        title="Previous"
        disabled={!player.canGoPrevious}
        onpointerdown={keep}
        onclick={onprevious}
      >
        {"\u{f04ae}"}
      </button>
      <button
        type="button"
        tabindex="-1"
        title={player.status === "Playing" ? "Pause" : "Play"}
        onpointerdown={keep}
        onclick={onplaypause}
      >
        {player.status === "Playing" ? "\u{f03e4}" : "\u{f040a}"}
      </button>
      <button
        type="button"
        tabindex="-1"
        title="Next"
        disabled={!player.canGoNext}
        onpointerdown={keep}
        onclick={onnext}
      >
        {"\u{f04ad}"}
      </button>
    </div>
  </div>
{/if}

<style>
  .media {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: center;
    margin-top: 16px;
  }

  .track {
    max-width: 420px;
    overflow: hidden;
    color: var(--ui-global-dark-foreground);
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .controls {
    display: flex;
    gap: 12px;
  }

  button {
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-size: 18px;
  }

  button:hover:not(:disabled) {
    background: var(--ui-global-normal-background);
  }

  button:disabled {
    opacity: 0.4;
  }
</style>
