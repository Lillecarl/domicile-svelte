<!-- Quick settings' display size slider: small text at the left, large at the
     right. The screen rescales on release, not while the finger moves, as a
     rescale lays every window out again. -->
<script lang="ts">
  import { LARGEST, SMALLEST, STEP } from "./display-size";

  const { scale, onchange }: { scale: number | undefined; onchange: (scale: number) => void } = $props();
</script>

<label class="size">
  <span class="small" aria-hidden="true">A</span>
  <input
    type="range"
    aria-label="Display size"
    min={SMALLEST}
    max={LARGEST}
    step={STEP}
    value={scale ?? SMALLEST}
    disabled={scale === undefined}
    onchange={(event) => onchange(Number(event.currentTarget.value))}
  />
  <span class="large" aria-hidden="true">A</span>
</label>

<style>
  .size {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-basis: 100%;
    height: 44px;
    padding: 0 14px;
    border-radius: 22px;
    background: var(--ui-global-light-background);
  }
  input {
    flex: 1;
    accent-color: var(--ui-global-active-foreground, currentColor);
  }
  .small {
    font-size: 13px;
  }
  .large {
    font-size: 22px;
  }
</style>
