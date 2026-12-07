<!--
  The battery on the bar: an icon that fills with the charge, and the percent.
  The tooltip says how long it lasts. Hidden on a machine with no battery.
-->
<script lang="ts">
  import { watchBattery } from "@domicile-desktop/system-battery/battery";
  import { BarItem } from "@domicile-svelte/bar";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import { iconOf, isLow, labelOf, percentOf } from "./battery";

  const domicile = useDomicile();
  const reading = listen(fromListening(() => watchBattery(domicile), "the battery"));
  const battery = $derived(reading.current?.match({ Some: (read) => read, None: () => undefined }));
</script>

{#if battery !== undefined}
  <span class="battery">
    <BarItem title={labelOf(battery)}>
      <span class:low={isLow(battery)}>{iconOf(battery)} {percentOf(battery)}%</span>
    </BarItem>
  </span>
{/if}

<style>
  /* A long window title squeezes the bar's right side; the percent must stay. */
  .battery {
    display: inline-flex;
    flex-shrink: 0;
  }

  .low {
    color: var(--palette-red);
  }
</style>
