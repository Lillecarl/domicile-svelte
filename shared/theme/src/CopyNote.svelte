<!-- What a copy came to, over the end of what is above it. Always mounted, so a screen reader hears it change. -->
<script lang="ts">
  const { note }: { note: string | undefined } = $props();
</script>

<div class="copied" role="status">
  {#if note !== undefined}<span>{note}</span>{/if}
</div>

<style>
  .copied {
    position: relative;
    height: 0;
  }
  span {
    position: absolute;
    inset-block-end: 0.5rem;
    inset-inline-start: 50%;
    translate: -50% 0;
    padding: 0.5rem 1rem;
    border-radius: 1rem;
    background: var(--ui-global-light-background);
    box-shadow: var(--ui-shadow-md);
    font-size: var(--ui-text-small);
  }
</style>
