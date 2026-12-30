<!-- The flashlight: the camera's flash LEDs, on or off, from quick settings.
     Hidden on a device without them. -->
<script lang="ts">
  import { mdFlashlight, mdFlashlightOff } from "@domicile-svelte/theme/glyphs";

  import type { Flashlight } from "./flashlight.svelte";
  import QuickToggle from "./QuickToggle.svelte";

  const { torch }: { torch: Flashlight } = $props();

  // The tile reads the LEDs each time it shows, for a change made outside the shell.
  $effect(() => torch.read());
</script>

{#if torch.present}
  <QuickToggle
    on={torch.on}
    label="Flashlight"
    icon={torch.on ? mdFlashlight : mdFlashlightOff}
    ontoggle={torch.toggle}
  />
{/if}
