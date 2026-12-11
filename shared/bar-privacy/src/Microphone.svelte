<!-- A microphone while any app records from an input, as a phone's privacy
     dot; the apps are in its tooltip. Nothing shows while none does. -->
<script lang="ts">
  import { soundServer } from "@domicile-desktop/system-audio/sound-server";
  import { listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdMicrophone } from "@domicile-svelte/theme/glyphs";

  import { recordingApps } from "./recording";

  const sound = soundServer(useDomicile());
  const audio = listen(sound.watch);
  const apps = $derived(audio.current === undefined ? [] : recordingApps(audio.current));
</script>

{#if apps.length > 0}
  <span class="microphone" role="status" title="Using the microphone: {apps.join(', ')}">
    <span role="img" aria-label="Microphone in use">{mdMicrophone}</span>
  </span>
{/if}

<style>
  .microphone {
    color: var(--palette-green);
  }
</style>
