<!--
  The battery on the lock screen, in its top right corner as a phone shows
  it, from whatever source reads it. Nothing without a battery.
-->
<script lang="ts">
  import type { Battery } from "@domicile-desktop/system-battery/battery";
  import { Readout } from "@domicile-svelte/bar";

  import { type Flow, iconOf, isLow, labelOf, percentOf } from "./battery";

  const { battery, flow }: { battery: Battery | undefined; flow?: Flow } = $props();
</script>

{#if battery !== undefined}
  <p class={["battery", { low: isLow(battery) }]} data-solid title={labelOf(battery, undefined, flow)}>
    <span class="icon" aria-hidden="true">{iconOf(battery, flow)}</span>
    <Readout text={`${percentOf(battery)}%`} />
  </p>
{/if}

<style>
  .battery {
    position: absolute;
    top: 16px;
    right: 24px;
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-title);
  }

  /* The PIN field of a phone on its side is in that corner. */
  @media (orientation: landscape) and (max-height: 500px) {
    .battery {
      right: auto;
      left: 24px;
    }
  }

  .icon {
    font-size: var(--ui-text-heading);
  }

  .low {
    color: var(--ui-status-error);
  }
</style>
