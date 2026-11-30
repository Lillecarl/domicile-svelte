<!--
  The battery on the lock screen, in its top right corner as a phone shows
  it. The lock lets UPower's reads through, so it stays current while locked.
  Nothing on a machine with no battery.
-->
<script lang="ts">
  import { watchBattery } from "@domicile-desktop/system-battery/battery";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import { iconOf, isLow, labelOf, percentOf } from "./battery";

  const domicile = useDomicile();
  const reading = listen(fromListening(() => watchBattery(domicile), "the battery"));
  const battery = $derived(reading.current?.match({ Some: (read) => read, None: () => undefined }));
</script>

{#if battery !== undefined}
  <p class="battery" data-solid class:low={isLow(battery)} title={labelOf(battery)}>
    <span class="icon">{iconOf(battery)}</span>
    {percentOf(battery)}%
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
    color: #a6adc8;
    font-size: 16px;
  }

  .icon {
    font-size: 20px;
  }

  .low {
    color: #f38ba8;
  }
</style>
