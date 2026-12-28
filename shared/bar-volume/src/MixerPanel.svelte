<!-- The sound mixer on its own, for a page that shows it inline. -->
<script lang="ts">
  import { soundServer } from "@domicile-desktop/system-audio/sound-server";
  import { listen, useDomicile } from "@domicile-svelte/svelte";

  import Mixer from "./Mixer.svelte";

  const sound = soundServer(useDomicile());
  const audio = listen(sound.watch);
</script>

{#if audio.current !== undefined}
  <Mixer audio={audio.current} {sound} />
{/if}
