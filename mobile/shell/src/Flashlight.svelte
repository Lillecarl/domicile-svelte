<!-- The flashlight: the camera's flash LEDs, on or off, from quick settings.
     Hidden on a device without them. -->
<script lang="ts">
  import { mdFlashlight, mdFlashlightOff } from "@domicile-svelte/theme/glyphs";

  import type { Flashlight } from "./flashlight.svelte";

  const { torch }: { torch: Flashlight } = $props();

  // The tile reads the LEDs each time it shows, for a change made outside the shell.
  $effect(() => torch.read());
</script>

{#if torch.present}
  <button
    class={["flashlight", { on: torch.on }]}
    type="button"
    aria-pressed={torch.on}
    aria-label="Flashlight"
    onclick={torch.toggle}
  >
    {torch.on ? mdFlashlight : mdFlashlightOff}
  </button>
{/if}

<style>
  .flashlight {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }

  .on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
