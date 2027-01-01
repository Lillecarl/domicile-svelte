<!-- A camera while any app films, beside the microphone of one that records;
     the apps are in its tooltip. Nothing shows while none does. -->
<script lang="ts">
  import { watchObjects } from "@domicile-svelte/patchbay/watch";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdCamera } from "@domicile-svelte/theme/glyphs";

  import { filmingApps } from "./filming";

  const { processes, session } = useDomicile();
  const apps = listen<string[]>(
    acrossLocks(session, (tell) =>
      watchObjects(processes, (seen) => tell("objects" in seen ? filmingApps(seen.objects) : [])),
    ),
  );
  const filming = $derived(apps.current ?? []);
</script>

{#if filming.length > 0}
  <span class="camera" role="status" title="Using the camera: {filming.join(', ')}">
    <span role="img" aria-label="Camera in use">{mdCamera}</span>
  </span>
{/if}

<style>
  .camera {
    color: var(--palette-green);
  }
</style>
