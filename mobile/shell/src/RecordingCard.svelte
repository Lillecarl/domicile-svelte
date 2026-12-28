<!-- A running screen recording in the notification center: how long it has
     run, and Stop, Pause or Resume, and Discard, each a finger-sized button. -->
<script lang="ts">
  import { now, useDomicile } from "@domicile-svelte/svelte";
  import { mdDelete, mdPause, mdPlay, mdRecordRec, mdStop } from "@domicile-svelte/theme/glyphs";

  import { clockOf, type Recording, recordedAt } from "./recording";

  const { recording }: { recording: Recording } = $props();

  const { portals } = useDomicile();
  const clock = now();
  const paused = $derived(recording.runningSinceMs === undefined);
  const recorded = $derived(clockOf(recordedAt(recording, clock.current.getTime())));
</script>

<section class="recording" aria-label="Screen recording">
  <span class={["state", { paused }]}>
    <span aria-hidden="true">{mdRecordRec}</span>
    {paused ? "Paused" : "Recording"} · {recorded}
  </span>
  <div class="actions">
    <button type="button" class="stop" onclick={() => portals.stopCapturing(recording.id)}>
      <span aria-hidden="true">{mdStop}</span> Stop
    </button>
    {#if paused}
      <button type="button" onclick={() => portals.resumeRecording(recording.id)}>
        <span aria-hidden="true">{mdPlay}</span> Resume
      </button>
    {:else}
      <button type="button" onclick={() => portals.pauseRecording(recording.id)}>
        <span aria-hidden="true">{mdPause}</span> Pause
      </button>
    {/if}
    <button type="button" onclick={() => portals.discardRecording(recording.id)}>
      <span aria-hidden="true">{mdDelete}</span> Discard
    </button>
  </div>
</section>

<style>
  .recording {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
  }

  .state {
    color: var(--ui-status-error);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .paused {
    color: var(--ui-global-dark-foreground);
  }

  .actions {
    display: flex;
    gap: 8px;
  }

  .actions button {
    flex: 1;
    min-height: 44px;
    border: none;
    border-radius: 22px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
  }

  .actions .stop {
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }

  .actions button:focus-visible {
    outline: 2px solid var(--ui-accent-normal);
    outline-offset: 2px;
  }
</style>
