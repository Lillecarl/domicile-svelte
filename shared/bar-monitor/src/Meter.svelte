<!-- A labelled bar, as htop's. -->
<script lang="ts">
  const { label, value, of, text }: { label: string; value: number; of: number; text: string } = $props();

  const share = $derived(of > 0 ? Math.min(100, (value / of) * 100) : 0);
</script>

<div class="meter" title="{label}: {text}">
  <span class="label">{label}</span>
  <span
    class="bar"
    role="meter"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={of}
    aria-valuenow={value}
    aria-valuetext={text}
  >
    <span class={["fill", { warm: share >= 75, hot: share >= 90 }]} style:width="{share}%"></span>
  </span>
  <span class="text">{text}</span>
</div>

<style>
  .meter {
    display: grid;
    grid-template-columns: minmax(2ch, auto) minmax(40px, 1fr) auto;
    gap: 8px;
    align-items: center;
    font-size: var(--ui-text-small);
    font-variant-numeric: tabular-nums;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--ui-accent-normal);
  }

  .bar {
    height: 8px;
    border-radius: 4px;
    background: var(--ui-global-light-background);
    overflow: hidden;
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--ui-status-success);
  }

  .warm {
    background: var(--ui-status-warning);
  }

  .hot {
    background: var(--ui-status-error);
  }

  .text {
    color: var(--ui-global-dark-foreground);
  }
</style>
