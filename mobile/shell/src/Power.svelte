<!-- The power button in quick settings: it opens the power sheet. -->
<script lang="ts">
  import { mdPower } from "@domicile-svelte/theme/glyphs";

  const { open, ontoggle }: { open: boolean; ontoggle: () => void } = $props();
</script>

<button class="power" type="button" aria-label="Power" aria-expanded={open} onclick={ontoggle}>
  {mdPower}
</button>

<style>
  .power {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }
</style>
