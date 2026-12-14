<!-- Each application that records the screen or controls input. A click stops it. Agents are bar-agents'. -->
<script lang="ts">
  import { BarItem } from "@domicile-svelte/bar";
  import { useDomicile, watch } from "@domicile-svelte/svelte";

  import { appCaptures, captureName } from "./capturing";

  const { portals } = useDomicile();
  const sessions = watch(portals, "change", () => appCaptures(portals));
</script>

{#each sessions.current as session (session.id)}
  <BarItem title={`${captureName(session)}. Click to stop.`} onclick={() => portals.stopCapturing(session.id)}>
    <span class="live"><span aria-hidden="true">●</span> {session.appId || "sharing"}</span>
  </BarItem>
{/each}

<style>
  .live {
    color: var(--ui-status-error);
  }
</style>
